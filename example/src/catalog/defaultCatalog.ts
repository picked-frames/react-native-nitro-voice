import type { Catalog } from './types'

const R2 = process.env.EXPO_PUBLIC_R2_BASE_URL ?? ''

/**
 * Shipped fallback so the app is usable with no network and no manifest.
 * The remote `catalog.json` overrides this when reachable, which means new
 * models can be added without an app release.
 */
export const defaultCatalog: Catalog = {
  version: 1,
  updated: '2026-08-09',
  models: [
    // ── STT: streaming ──────────────────────────────────────────────────────
    {
      id: 'zipformer-en-streaming',
      kind: 'stt',
      type: 'transducer',
      label: 'Zipformer streaming (en)',
      languages: ['en'],
      streaming: true,
      sizeBytes: 340_000_000,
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
      sizeBytes: 660_000_000,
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
      sizeBytes: 105_000_000,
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
      sizeBytes: 250_000_000,
      license: 'Apache-2.0',
      download: { form: 'archive', url: `${R2}/models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.zip`, stripRoot: true },
      upstream:
        'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/sherpa-onnx-sense-voice-zh-en-ja-ko-yue-int8-2025-09-09.tar.bz2',
    },
    // ── TTS ─────────────────────────────────────────────────────────────────
    {
      id: 'kokoro-en-int8',
      kind: 'tts',
      type: 'kokoro',
      label: 'Kokoro (en, int8)',
      languages: ['en'],
      sizeBytes: 320_000_000,
      license: 'Apache-2.0 (model) · espeak-ng data is GPL-3.0',
      download: { form: 'archive', url: `${R2}/models/kokoro-en-v0_19.zip`, stripRoot: true },
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/kokoro-en-v0_19.tar.bz2',
      notes: 'Ships espeak-ng-data. See the licensing note in the library README.',
    },
    {
      id: 'vits-piper-en-amy-low',
      kind: 'tts',
      type: 'vits',
      label: 'Piper / VITS — Amy (en_US, low)',
      languages: ['en'],
      sizeBytes: 65_000_000,
      license: 'MIT (model) · espeak-ng data is GPL-3.0',
      download: { form: 'archive', url: `${R2}/models/vits-piper-en_US-amy-low.zip`, stripRoot: true },
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/vits-piper-en_US-amy-low.tar.bz2',
      notes: 'Small and fast — the one to use when checking time-to-first-audio.',
    },
    // ── VAD ─────────────────────────────────────────────────────────────────
    {
      id: 'silero-vad',
      kind: 'vad',
      type: 'silero',
      label: 'Silero VAD',
      sizeBytes: 2_200_000,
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
      sizeBytes: 310_000,
      license: 'Apache-2.0 + Agora non-compete — read before shipping',
      download: { form: 'file', url: `${R2}/models/ten-vad.onnx`, as: 'ten-vad.onnx' },
      upstream: 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models/ten-vad.onnx',
      notes: '256-sample window — twice the endpoint resolution of Silero.',
    },
  ],
}
