import type { Catalog } from './types'

const R2 = process.env.EXPO_PUBLIC_R2_BASE_URL ?? ''

/**
 * Upstream's shared word-to-phoneme lexicon for English voices. Its header
 * says it was built from CMUDict and `en_list`, which is espeak-ng's
 * (GPL-3.0-or-later) English dictionary: the multi-word entries copy it word
 * for word, and the pronunciations are espeak-ng's. Upstream publishes no
 * licence for it.
 */
const LEXICON_EN_US = {
  url: `${R2}/models/lexicon-en-us.txt`,
  as: 'lexicon-en-us.txt',
  sizeBytes: 6_305_773,
  upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/lexicon-en-us.txt',
}


/**
 * Shipped fallback so the app is usable with no network and no manifest.
 * The remote `catalog.json` overrides this when reachable, which means new
 * models can be added without an app release.
 */
export const defaultCatalog: Catalog = {
  version: 1,
  updated: '2026-11-14',
  models: [
    // ── STT: streaming ──────────────────────────────────────────────────────
    {
      id: 'zipformer-en-streaming',
      kind: 'stt',
      type: 'transducer',
      label: 'Zipformer streaming (en)',
      languages: ['en'],
      streaming: true,
      sizeBytes: 301_194_025,
      license: 'Apache-2.0',
      download: { form: 'archive', url: `${R2}/models/sherpa-onnx-streaming-zipformer-en-2023-06-26.zip`, stripRoot: true },
      upstream:
        'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-streaming-zipformer-en-2023-06-26.tar.bz2',
      notes: 'Filenames include epoch/avg suffixes — a good test of file resolution.',
    },
    {
      id: 'parakeet-tdt-0.6b-v2-int8',
      kind: 'stt',
      type: 'nemo_transducer',
      label: 'NVIDIA Parakeet TDT 0.6B v2 (int8)',
      languages: ['en'],
      streaming: false,
      sizeBytes: 472_833_960,
      license: 'CC-BY-4.0',
      download: { form: 'archive', url: `${R2}/models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.zip`, stripRoot: true },
      upstream:
        'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-nemo-parakeet-tdt-0.6b-v2-int8.tar.bz2',
      notes: 'Only reachable because we now set modelType=nemo_transducer. Large — flagship devices only.',
    },
    // ── STT: offline ────────────────────────────────────────────────────────
    {
      id: 'whisper-tiny-en-int8',
      kind: 'stt',
      type: 'whisper',
      label: 'Whisper tiny.en (int8)',
      languages: ['en'],
      streaming: false,
      sizeBytes: 152_602_275,
      license: 'MIT',
      download: { form: 'archive', url: `${R2}/models/sherpa-onnx-whisper-tiny.en.zip`, stripRoot: true },
      upstream:
        'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2',
      notes: 'Hallucinates during silence — exactly what VAD-gated input triggers. Compare against SenseVoice.',
    },
    {
      id: 'sense-voice-int8',
      kind: 'stt',
      type: 'sense_voice',
      label: 'SenseVoice (multilingual, int8)',
      languages: ['zh', 'en', 'ja', 'ko', 'yue'],
      streaming: false,
      sizeBytes: 164_537_528,
      // A fine-tune of SenseVoiceSmall (FunASR model licence, which covers
      // fine-tunes) on WenetSpeech-Yue, which is CC BY-NC 4.0.
      license: 'FunASR Model License; trained on CC BY-NC data',
      download: { form: 'archive', url: `${R2}/models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.zip`, stripRoot: true },
      upstream:
        'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2',
    },
    // ── TTS ─────────────────────────────────────────────────────────────────
    // sherpa-onnx 2.x turns text into phonemes with a lexicon. None of these
    // bundles ships one, so each fetches upstream's shared English lexicon
    // alongside; the library finds it in the model directory.
    {
      id: 'kitten-nano-en',
      kind: 'tts',
      type: 'kitten',
      label: 'KittenTTS nano (en, fp16)',
      languages: ['en'],
      sizeBytes: 19_616_626 + LEXICON_EN_US.sizeBytes,
      license: 'Apache-2.0',
      download: { form: 'archive', url: `${R2}/models/kitten-nano-en-v0_1-fp16.zip`, stripRoot: true },
      extras: [LEXICON_EN_US],
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kitten-nano-en-v0_1-fp16.tar.bz2',
      notes: 'The smallest voice — the quickest way to check TTS works at all.',
    },
    {
      id: 'vits-piper-en-amy-low',
      kind: 'tts',
      type: 'vits',
      label: 'Piper / VITS — Amy (en_US, low)',
      languages: ['en'],
      sizeBytes: 58_263_543 + LEXICON_EN_US.sizeBytes,
      // Fine-tuned from Piper's Ryan voice, whose dataset is CC BY-NC-SA 4.0.
      license: 'CC BY-SA 4.0; base voice CC BY-NC-SA 4.0',
      download: { form: 'archive', url: `${R2}/models/vits-piper-en_US-amy-low.zip`, stripRoot: true },
      extras: [LEXICON_EN_US],
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-amy-low.tar.bz2',
      notes: 'Small and fast — the one to use when checking time-to-first-audio.',
    },
    {
      id: 'kokoro-en-v0_19',
      kind: 'tts',
      type: 'kokoro',
      label: 'Kokoro v0.19 (en, 11 voices)',
      languages: ['en'],
      sizeBytes: 304_616_995 + LEXICON_EN_US.sizeBytes,
      license: 'Apache-2.0',
      download: { form: 'archive', url: `${R2}/models/kokoro-en-v0_19.zip`, stripRoot: true },
      extras: [LEXICON_EN_US],
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2',
      notes: 'Highest quality here, and by far the largest.',
    },
    // ── VAD ─────────────────────────────────────────────────────────────────
    {
      id: 'silero-vad',
      kind: 'vad',
      type: 'silero',
      label: 'Silero VAD',
      sizeBytes: 643_854,
      license: 'MIT',
      download: { form: 'file', url: `${R2}/models/silero_vad.onnx`, as: 'silero_vad.onnx' },
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/silero_vad.onnx',
      notes: '512-sample window — one decision every 32 ms.',
    },
    {
      id: 'ten-vad',
      kind: 'vad',
      type: 'ten',
      label: 'TEN VAD',
      sizeBytes: 332_211,
      license: 'Apache-2.0 + Agora conditions — no redistribution to developers',
      download: { form: 'file', url: `${R2}/models/ten-vad.onnx`, as: 'ten-vad.onnx' },
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/ten-vad.onnx',
      notes: '256-sample window — twice the endpoint resolution of Silero.',
    },
  ],
}
