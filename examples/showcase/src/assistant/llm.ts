import { Platform } from 'react-native'
import { initLlama, type LlamaContext, type RNLlamaOAICompatibleMessage, type ToolCall } from 'llama.rn'
import { runTool, schemas, toolsFor, type Tool, type ToolNote } from './tools'

export type ChatMessage = { role: 'user' | 'assistant'; text: string }

/**
 * Replies are read aloud as well as shown, so ask for speech first. Headings
 * and lists read well enough, as the voice pauses after each; tables don't.
 * Code is shown but not read, so the model has to say in words what it is.
 * The rest heads off what a small model gets wrong, like doing sums in its
 * head or agreeing to do something it has no tool for.
 *
 * Only the date is given, not the time, and what is said about the tools
 * comes last: the prompt is the start of every request, and llama.rn reuses
 * what it worked out for the part that stays the same.
 */
const systemPrompt = (tools: Tool[]) =>
  'You are a friendly voice assistant on this phone. ' +
  'Your replies are read aloud and shown on screen, so answer in plain spoken sentences: ' +
  'usually one to three, and more when asked for a story or a detailed explanation. ' +
  'For recipes, steps or comparisons you may use short headings, lists and bold text, but never tables or emoji. ' +
  'When asked for code, put it in a fenced code block that names its language, ' +
  'and say in a sentence what it does: the code is shown on screen but not read aloud. ' +
  'If you are not sure of a fact, say that you are not sure. ' +
  'If asked to send a message, open an app, change the calendar or look something up online, say that you cannot. ' +
  `Today is ${new Date().toLocaleDateString('en-US', { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })}.` +
  (tools.some((tool) => tool.name === 'calculate')
    ? ' Use the calculator for any calculation rather than working it out yourself.'
    : '')

/** One question can take a tool call, then another, then the answer. Past that, the model is going in circles. */
const ROUNDS = 3

/** A chat message as llama.cpp reads it, which can carry tool calls and their results. */
type LlmMessage = RNLlamaOAICompatibleMessage & { tool_calls?: ToolCall[]; tool_call_id?: string }

/**
 * Once the conversation is longer than the first number of characters, only
 * the latest part up to the second is sent. Dropping a lot at once, and rarely,
 * lets most replies reuse the previous one's context and start in under 0.1 s.
 */
const HISTORY_LIMIT = 8000
const HISTORY_KEPT = 4000

/**
 * Android runs on the CPU: llama.rn's GPU backend there covers few phones.
 * `no_extra_bufts` skips a second, repacked copy of the weights, trading some
 * speed for several hundred MB.
 */
const BACKEND =
  Platform.OS === 'ios' ? { n_gpu_layers: 99 } : { n_gpu_layers: 0, no_gpu_devices: true, no_extra_bufts: true }

export class Llm {
  private replying: Promise<unknown> = Promise.resolve()
  /** Counts replies, and stops: a reply that is no longer the latest runs no more tools. */
  private generation = 0
  /** Where the part of the conversation that is sent begins. */
  private from = 0

  private constructor(private readonly context: LlamaContext) {}

  static async load(path: string): Promise<Llm> {
    return new Llm(await initLlama({ model: path, n_ctx: 4096, ...BACKEND }))
  }

  /**
   * Answers the last message. `onText` gets the whole reply so far as each
   * token arrives, and `onTool` what each tool did.
   *
   * When the model asks for tools, they run and the model goes on with their
   * results. Text it wrote before asking stays at the start of the reply.
   */
  async reply(
    conversation: ChatMessage[],
    onText: (text: string) => void,
    onTool: (note: ToolNote) => void
  ): Promise<string> {
    const mine = ++this.generation
    const current = () => this.generation === mine
    const tools = toolsFor(conversation.filter((m) => m.role === 'user').map((m) => m.text))
    const messages: LlmMessage[] = [{ role: 'system', content: systemPrompt(tools) }, ...this.recent(conversation)]
    let written = ''
    const join = (more: string) => [written, more.trim()].filter(Boolean).join('\n\n')

    const run = async () => {
      for (let round = 1; ; round++) {
        const result = await this.context.completion(
          {
            messages: messages as RNLlamaOAICompatibleMessage[],
            jinja: true,
            ...(tools.length && { tools: schemas(tools), tool_choice: round < ROUNDS ? 'auto' : 'none' }),
            n_predict: 500,
            // Liquid AI's recommended settings for LFM2.5 Instruct.
            temperature: 0.1,
            top_k: 50,
            penalty_repeat: 1.05,
          },
          (data) => {
            if (data.content && current()) onText(join(data.content))
          }
        )
        // LFM2.5 gives its calls no ids, and llama.cpp needs one to match each result to its call.
        const calls = (result.tool_calls ?? []).map((call, i) => ({
          type: 'function' as const,
          id: call.id || `call_${round}_${i}`,
          function: { name: call.function.name, arguments: call.function.arguments || '{}' },
        }))
        const text = calls.length ? (result.content ?? '') : result.content || result.text
        written = join(text)
        if (!calls.length || !current() || round >= ROUNDS) return written
        messages.push({ role: 'assistant', content: text, tool_calls: calls })
        for (const call of calls) {
          const done = await runTool(call)
          if (!current()) return written
          onTool(done.note)
          messages.push({ role: 'tool', content: done.result, tool_call_id: call.id })
        }
      }
    }
    const reply = run()
    this.replying = reply
    return reply
  }

  private recent(conversation: ChatMessage[]): RNLlamaOAICompatibleMessage[] {
    const length = (from: number) => conversation.slice(from).reduce((n, m) => n + m.text.length, 0)
    if (this.from >= conversation.length) this.from = 0
    if (length(this.from) > HISTORY_LIMIT) {
      while (this.from < conversation.length - 1 && length(this.from) > HISTORY_KEPT) this.from++
      // Start on a question, never on a reply to one that was dropped.
      while (this.from < conversation.length - 1 && conversation[this.from].role !== 'user') this.from++
    }
    return conversation.slice(this.from).map((m) => ({ role: m.role, content: m.text }))
  }

  /** Cuts the current reply short. Resolves once the model is free for another. */
  async stop(): Promise<void> {
    this.generation++
    await this.context.stopCompletion()
    await this.replying.catch(() => {})
  }
}
