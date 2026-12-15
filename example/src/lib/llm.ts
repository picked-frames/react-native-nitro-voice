import { Platform } from 'react-native'
import { initLlama, type LlamaContext, type RNLlamaOAICompatibleMessage } from 'llama.rn'

/**
 * Whatever comes back is read aloud, so ask for short, plain sentences:
 * a voice reads markdown out symbol by symbol, and a long reply means a long
 * wait before the microphone reopens.
 */
const SYSTEM_PROMPT =
  'You are a voice assistant in a demo app that runs entirely offline on this phone. ' +
  'Your replies are spoken aloud, so answer in one or two short sentences of plain speech, ' +
  'with no markdown, lists, emoji or code.'

/** Earlier exchanges sent along as context. Each is two messages. */
const HISTORY_EXCHANGES = 4

/**
 * Android stays on the CPU. llama.rn's OpenCL backend only handles Q4_0 and
 * Q6_K models. It accepts our Q4_K_M anyway, but on a Galaxy S23 that ran at
 * 2.5 tokens/s (the CPU does over 50), garbled the reply and took 1 GB of
 * graphics memory.
 *
 * `no_gpu_devices` works on Android despite its iOS-only doc comment; with
 * just `n_gpu_layers: 0` the GPU is still opened, for another 400 MB.
 * `no_extra_bufts` skips a second, repacked copy of the weights. That costs
 * about half a second a reply but saves over 300 MB, and Android kills the app
 * when three models don't fit.
 */
const ANDROID_CPU = { n_gpu_layers: 0, no_gpu_devices: true, no_extra_bufts: true }

export interface Reply {
  text: string
  tokensPerSecond?: number
  /** Stopped by `stop()` rather than finishing on its own. */
  interrupted: boolean
}

/**
 * A chat with a local GGUF model through llama.rn, set up for Qwen3: thinking
 * is off, since a thinking model otherwise spends hundreds of tokens in a
 * <think> block before it says anything, and the sampling follows Qwen's
 * recommendation for non-thinking mode.
 */
export class LocalChat {
  private history: RNLlamaOAICompatibleMessage[] = []

  private constructor(
    private readonly context: LlamaContext,
    readonly loadMs: number
  ) {}

  static async load(modelPath: string): Promise<LocalChat> {
    const t = Date.now()
    const context = await initLlama({
      model: modelPath,
      n_ctx: 2048,
      ...(Platform.OS === 'ios' ? { n_gpu_layers: 99 } : ANDROID_CPU),
    })
    return new LocalChat(context, Date.now() - t)
  }

  /** Where the layers ended up, for diagnostics. */
  get backend(): string {
    if (this.context.gpu) return 'GPU'
    // On Android the CPU is our choice, so there's no reason to report.
    return Platform.OS === 'ios' ? `CPU (${this.context.reasonNoGPU || 'no GPU'})` : 'CPU'
  }

  /**
   * Answers one utterance. `onPartial` gets the whole reply so far, each time
   * a token arrives.
   */
  async reply(utterance: string, onPartial?: (text: string) => void): Promise<Reply> {
    const messages: RNLlamaOAICompatibleMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...this.history,
      { role: 'user', content: utterance },
    ]

    const result = await this.context.completion(
      {
        messages,
        jinja: true,
        enable_thinking: false,
        // Anything inside <think> still goes to reasoning_content, not content.
        reasoning_format: 'auto',
        n_predict: 128,
        temperature: 0.7,
        top_p: 0.8,
        top_k: 20,
        min_p: 0,
      },
      (data) => {
        if (onPartial && data.content) onPartial(clean(data.content))
      }
    )

    const text = clean(result.content || result.text)
    if (text) {
      this.history = [
        ...this.history,
        { role: 'user', content: utterance },
        { role: 'assistant', content: text },
      ].slice(-HISTORY_EXCHANGES * 2)
    }
    return {
      text,
      tokensPerSecond: result.timings?.predicted_per_second,
      interrupted: result.interrupted,
    }
  }

  /**
   * Ends a reply in progress; `reply()` resolves with what it had. Async on
   * purpose: llama.rn 0.13 types stopCompletion() as a Promise, but its JSI
   * binding returns undefined.
   */
  async stop(): Promise<void> {
    await this.context.stopCompletion()
  }

  async release(): Promise<void> {
    await this.context.release()
  }
}

/** Drops an empty think block if one slips through, and stray whitespace. */
function clean(text: string): string {
  return text.replace(/<think>[\s\S]*?<\/think>/g, '').trim()
}
