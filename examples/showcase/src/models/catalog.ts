export interface ModelFile {
  name: string
  url: string
  bytes: number
  md5: string
}

export interface Model {
  /** Also the name of its folder on disk. */
  id: string
  label: string
  /** What it does, as the setup screen puts it. */
  job: string
  licence: string
  files: ModelFile[]
}

/** Links name an exact revision, so a file can't change under the app. */
const huggingFace = (repo: string, revision: string, file: string) =>
  `https://huggingface.co/${repo}/resolve/${revision}/${file}`
const sherpaRelease = (path: string) => `https://github.com/k2-fsa/sherpa-onnx/releases/download/${path}`

const LFM = ['LiquidAI/LFM2.5-1.2B-Instruct-GGUF', '8ed288026e23958ad9dfa92d53ed773a8eee7125'] as const
// sherpa-onnx publishes this model as a .tar.bz2, which React Native can't
// unpack. This is the same bundle as single files.
const PARAKEET = [
  'punitd/sherpa-onnx-nemo-parakeet_tdt_transducer_110m-en-36000-int8',
  '66a4fa70643dc7ce25c9b38b2f87e1b35ddad33d',
] as const
// sherpa-onnx's Kokoro v1.0 bundle (int8), as single files from its author.
const KOKORO = ['csukuangfj/kokoro-int8-multi-lang-v1_0', '57adb37fc0e8d4bd430cfc1b8f8c2294945b9af2'] as const

/**
 * One model for each job, chosen to leave room on a phone with 4 GB of RAM.
 * To try another LLM, change its file here and the sampling in assistant/llm.ts.
 */
export const MODELS = {
  llm: {
    id: 'lfm2.5-1.2b-instruct-q4_0',
    label: 'LFM2.5 1.2B',
    job: 'Writes the replies',
    licence: 'LFM Open License 1.0',
    files: [
      {
        name: 'model.gguf',
        url: huggingFace(...LFM, 'LFM2.5-1.2B-Instruct-QAD-Q4_0.gguf'),
        bytes: 695755488,
        md5: 'a85c1e28683558b9c06e4c450ec02224',
      },
    ],
  },
  stt: {
    id: 'parakeet-tdt-110m-en-int8',
    label: 'Parakeet 110M',
    job: 'Turns speech into text',
    licence: 'CC BY 4.0, NVIDIA',
    files: [
      {
        name: 'encoder.int8.onnx',
        url: huggingFace(...PARAKEET, 'encoder.int8.onnx'),
        bytes: 131113202,
        md5: 'fc6c01a51d62220e5faf2c0f1a939e91',
      },
      {
        name: 'decoder.int8.onnx',
        url: huggingFace(...PARAKEET, 'decoder.int8.onnx'),
        bytes: 3955863,
        md5: 'e52c20e7ed60717e27a1e9e7e564257a',
      },
      {
        name: 'joiner.int8.onnx',
        url: huggingFace(...PARAKEET, 'joiner.int8.onnx'),
        bytes: 1411403,
        md5: '9c8eced57c1e0ffb16c80bfddfe15c1f',
      },
      {
        name: 'tokens.txt',
        url: huggingFace(...PARAKEET, 'tokens.txt'),
        bytes: 9953,
        md5: '70f6281bcdfad8e9a7a63737f72573f0',
      },
    ],
  },
  tts: {
    id: 'kokoro-int8-multi-lang-v1_0',
    label: 'Kokoro v1.0',
    job: 'Reads replies aloud',
    licence: 'Apache 2.0',
    files: [
      {
        name: 'model.int8.onnx',
        url: huggingFace(...KOKORO, 'model.int8.onnx'),
        bytes: 114202993,
        md5: '27deea4024bbbe13124aa55869bca863',
      },
      {
        name: 'voices.bin',
        url: huggingFace(...KOKORO, 'voices.bin'),
        bytes: 28200960,
        md5: '2e10724230d6b08507df86250a7e8e98',
      },
      {
        name: 'tokens.txt',
        url: huggingFace(...KOKORO, 'tokens.txt'),
        bytes: 687,
        md5: 'c34199a38cf489acb794aa0cff8d0e77',
      },
      {
        // How words are pronounced, in American and in British English.
        // Voices are silent without them.
        name: 'lexicon-us-en.txt',
        url: huggingFace(...KOKORO, 'lexicon-us-en.txt'),
        bytes: 5956885,
        md5: '2a81179a24887b3e69006c34aea7c2be',
      },
      {
        name: 'lexicon-gb-en.txt',
        url: huggingFace(...KOKORO, 'lexicon-gb-en.txt'),
        bytes: 6366635,
        md5: 'bbb55fa21681d2a54e6504eef9128bd8',
      },
    ],
  },
  vad: {
    id: 'silero-vad',
    label: 'Silero VAD',
    job: 'Notices when you stop talking',
    licence: 'MIT',
    files: [
      {
        name: 'silero_vad.onnx',
        url: sherpaRelease('asr-models/silero_vad.onnx'),
        bytes: 643854,
        md5: 'd486e9c504c9034316d53a9f4e0eee2e',
      },
    ],
  },
} satisfies Record<string, Model>

export const MODEL_LIST: Model[] = Object.values(MODELS)

export const modelBytes = (model: Model) => model.files.reduce((n, f) => n + f.bytes, 0)
export const TOTAL_BYTES = MODEL_LIST.reduce((n, m) => n + modelBytes(m), 0)

export const megabytes = (bytes: number) => (bytes < 1e6 ? '<1 MB' : `${Math.round(bytes / 1e6)} MB`)
