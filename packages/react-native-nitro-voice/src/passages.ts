import type { TTSModelType } from './specs/TTS.nitro'

/**
 * Longest text to hand KittenTTS at once, in characters. The model takes 512
 * tokens, about one per sound, and sherpa-onnx doesn't check: going over throws
 * a C++ exception that ends the app.
 */
const MAX_LENGTH = 200

/** Kitten says very short sentences badly, so they are joined to a neighbour. */
const MIN_WORDS = 5

/**
 * Splits text into the pieces the native side generates one after another.
 *
 * sherpa-onnx goes sentence by sentence by itself for every family but Kitten,
 * which it gives the whole text in one run. That would mean hearing nothing
 * until all of it is generated, and a crash when it is too long.
 */
export function splitIntoPassages(text: string, type: TTSModelType): string[] {
  if (type !== 'kitten') return [text]

  const passages: string[] = []
  for (const sentence of text.split(/(?<=[.!?…]["'”’)\]]*)\s+|\n+/)) {
    for (const piece of splitLong(sentence.trim())) {
      const last = passages.at(-1)
      const joined = `${last} ${piece}`
      if (
        last != null &&
        (isShort(last) || isShort(piece)) &&
        joined.length <= MAX_LENGTH
      ) {
        passages[passages.length - 1] = joined
      } else {
        passages.push(piece)
      }
    }
  }
  // Blank text still goes to the engine, which is what reports that it's silent.
  return passages.length > 0 ? passages : [text]
}

const isShort = (text: string) => text.split(/\s+/).length < MIN_WORDS

/** Breaks an overlong sentence after a comma if it can, else between words. */
function splitLong(sentence: string): string[] {
  const pieces: string[] = []
  let rest = sentence
  while (rest.length > MAX_LENGTH) {
    const head = rest.slice(0, MAX_LENGTH)
    const pause = Math.max(
      ...[', ', '; ', ': '].map((p) => head.lastIndexOf(p))
    )
    const space = head.lastIndexOf(' ')
    const end =
      pause > MAX_LENGTH / 2 ? pause + 1 : space > 0 ? space : MAX_LENGTH
    pieces.push(rest.slice(0, end).trim())
    rest = rest.slice(end).trim()
  }
  if (rest) pieces.push(rest)
  return pieces
}
