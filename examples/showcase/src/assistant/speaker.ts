import type { NitroTTS } from 'react-native-nitro-voice'
import { clearLevel, showPlaybackLevel } from './level'

/** Enough for several seconds of speech, so the LLM finishes before the first part has been heard. */
const FIRST_PART_SENTENCES = 2
const FIRST_PART_LENGTH = 80

/**
 * Reads a reply aloud while it is still being written.
 *
 * Within one `speak()` the library plays sentence after sentence without a
 * gap, but a second `speak()` interrupts the first. So this doesn't speak each
 * sentence as it arrives: it starts once there are two, then says everything
 * written in the meantime in one go.
 *
 * Code blocks are shown, not read: the first one in a reply is replaced by a
 * short sentence saying so, and later ones by nothing.
 */
export class Speaker {
  private text = ''
  private spoken = 0
  private complete = false
  private stopped = false
  private mentionedCode = false
  private talking?: Promise<void>

  constructor(
    private readonly tts: NitroTTS,
    private readonly onStart: () => void
  ) {}

  /** The whole reply so far. */
  write(text: string) {
    this.text = text
    if (this.talking || this.stopped) return
    const end = lastSentenceEnd(text)
    const ready = speakable(withoutCode(text.slice(0, end), () => ' '))
    if (ready.length >= FIRST_PART_LENGTH && countSentences(ready) >= FIRST_PART_SENTENCES) {
      this.talking = this.talk(end)
      // `finish` reports a failure; until then it has nobody listening.
      this.talking.catch(() => {})
    }
  }

  /** The reply is finished. Resolves when all of it has been heard, or on `stop()`. */
  async finish(text: string): Promise<void> {
    this.text = text
    this.complete = true
    this.talking ??= this.talk(text.length)
    await this.talking
  }

  async stop(): Promise<void> {
    this.stopped = true
    await this.tts.stop()
    clearLevel()
  }

  private async talk(firstEnd: number): Promise<void> {
    let end = firstEnd
    while (!this.stopped) {
      const part = this.speakable(this.text.slice(this.spoken, end))
      this.spoken = end
      if (part) {
        await this.tts.speakUntilDone(part, {
          onAudioChunk: (samples, rate) => {
            if (this.stopped) return
            this.onStart()
            showPlaybackLevel(new Float32Array(samples), rate)
          },
        })
      }
      if (this.complete && this.spoken >= this.text.length) return
      end = this.complete ? this.text.length : lastSentenceEnd(this.text)
      // Nothing new yet: the model is slower than the voice.
      if (end <= this.spoken) await new Promise((r) => setTimeout(r, 50))
    }
  }

  private speakable(text: string): string {
    return speakable(
      withoutCode(text, () => {
        if (this.mentionedCode) return ' '
        this.mentionedCode = true
        return ' The code is on screen. '
      })
    )
  }
}

/** The end of a sentence, or of a line: a heading or a list item may have no full stop. */
const SENTENCE_END = /[.!?]+["')\]]*(?=\s)|\n/g

/**
 * Where the last finished sentence or line ends, outside code. A full stop
 * needs a space after it, since "3." may become "3.5", and the one after a
 * list item's number doesn't count. So a code block is always spoken (or left
 * out) whole, and never before its closing fence has arrived.
 */
function lastSentenceEnd(text: string): number {
  const code = codeBlocks(text)
  let end = 0
  for (const m of text.matchAll(SENTENCE_END)) {
    if (code.some(([start, stop]) => m.index >= start && m.index < stop)) continue
    const lineStart = text.lastIndexOf('\n', m.index - 1) + 1
    if (/^\s*\d+$/.test(text.slice(lineStart, m.index))) continue
    end = m.index + m[0].length
  }
  return end
}

/** A line of three or more backticks or tildes, and what follows them on it. */
const FENCE = /^ {0,3}(`{3,}|~{3,})(.*)$/gm

/** Where each fenced code block starts and ends. One that is still being written runs to the end. */
function codeBlocks(text: string): [number, number][] {
  const blocks: [number, number][] = []
  let open: { start: number; fence: string } | undefined
  for (const m of text.matchAll(FENCE)) {
    const fence = m[1]
    if (!open) {
      open = { start: m.index, fence }
    } else if (fence[0] === open.fence[0] && fence.length >= open.fence.length && !m[2].trim()) {
      blocks.push([open.start, m.index + m[0].length])
      open = undefined
    }
  }
  if (open) blocks.push([open.start, text.length])
  return blocks
}

function withoutCode(text: string, replacement: () => string): string {
  let result = ''
  let from = 0
  for (const [start, stop] of codeBlocks(text)) {
    result += text.slice(from, start) + replacement()
    from = stop
  }
  return result + text.slice(from)
}

const countSentences = (text: string) => text.match(/[.!?]+["')\]]*(?=\s|$)/g)?.length ?? 0

/** A heading, or a list item with its bullet or number. */
const HEADING_OR_ITEM = /^[ \t]*(?:#{1,6}|>|[-*+]|\d+[.)])[ \t]+(.*?)[ \t]*$/gm

/**
 * Drops what a voice can't say: markdown, and emoji. A link is read as its
 * text. Headings and list items end in a full stop when they have no
 * punctuation of their own, so the voice pauses after each.
 */
const speakable = (text: string) =>
  text
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(HEADING_OR_ITEM, (_, line: string) => (/[.!?:;,]["')\]*_]*$/.test(line) ? line : `${line}.`))
    .replace(/[*_#`~|]+/g, '')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
