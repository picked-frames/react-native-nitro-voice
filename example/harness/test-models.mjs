// Models for the on-device tests (__tests__/*.harness.ts).
//
// Downloaded once from sherpa-onnx's own releases into .test-models/ and served
// to the app over HTTP while the tests run, so they need neither the example's
// model bucket nor a .env. Smaller models than the catalog's where there is a
// choice: CI downloads all of this whenever its cache is cold.
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { definePlugin } from '@react-native-harness/plugins'

const UPSTREAM = 'https://github.com/k2-fsa/sherpa-onnx/releases/download'
const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '.test-models')

/** Also in __tests__/speech.harness.ts. */
const PORT = 8790

const LEXICON = {
  url: `${UPSTREAM}/tts-models/lexicon-en-us.txt`,
  sha256: '8b67ae549a465eee78f92ecb74644ad90c3c58ce65f19c68baf85878a10ef73a',
}

/** model id → upstream files. `keep` picks files out of an archive, under their upstream names. */
const MODELS = {
  'silero-vad': [
    {
      url: `${UPSTREAM}/asr-models/silero_vad.onnx`,
      sha256: '9e2449e1087496d8d4caba907f23e0bd3f78d91fa552479bb9c23ac09cbb1fd6',
    },
  ],
  'zipformer-streaming': [
    {
      url: `${UPSTREAM}/asr-models/sherpa-onnx-streaming-zipformer-en-20M-2023-02-17-mobile.tar.bz2`,
      sha256: '753a5362538539212442efbfb8dd5748db82e35e7deaec5330f49c56e81e40fd',
      keep: [
        'encoder-epoch-99-avg-1.int8.onnx',
        'decoder-epoch-99-avg-1.onnx',
        'joiner-epoch-99-avg-1.int8.onnx',
        'tokens.txt',
      ],
    },
  ],
  'whisper-tiny-en': [
    {
      url: `${UPSTREAM}/asr-models/sherpa-onnx-whisper-tiny.en.tar.bz2`,
      sha256: '2bd6cf965c8bb3e068ef9fa2191387ee63a9dfa2a4e37582a8109641c20005dd',
      keep: ['tiny.en-encoder.int8.onnx', 'tiny.en-decoder.onnx', 'tiny.en-tokens.txt'],
    },
  ],
  'kitten-nano-en': [
    {
      url: `${UPSTREAM}/tts-models/kitten-nano-en-v0_1-fp16.tar.bz2`,
      sha256: 'f35dac93754fe2ac97c66e1f468311d0d2130f7f0f5a89bfa1197e09a0cbdec5',
      keep: ['model.fp16.onnx', 'voices.bin', 'tokens.txt'],
    },
    LEXICON,
  ],
  'kokoro-multi-lang': [
    {
      url: `${UPSTREAM}/tts-models/kokoro-int8-multi-lang-v1_1.tar.bz2`,
      sha256: '259c9c8bc906d6078e4e0570421885dabb68b539c2f970fcbb890a58eeaf3e9c',
      keep: [
        'model.int8.onnx',
        'voices.bin',
        'tokens.txt',
        'lexicon-us-en.txt',
        'lexicon-zh.txt',
        'phone-zh.fst',
        'date-zh.fst',
        'number-zh.fst',
      ],
    },
  ],
}

/** GitHub's release downloads fail now and then, so each gets a few tries. */
async function fetchBody(url, tries = 4) {
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url)
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
      return Buffer.from(await res.arrayBuffer())
    } catch (error) {
      if (attempt === tries) throw error
      console.log(`${error.message}; trying again`)
      await new Promise((resolve) => setTimeout(resolve, attempt * 10_000))
    }
  }
}

async function download({ url, sha256 }, dest) {
  console.log(`Downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`)
  const body = Buffer.from(await res.arrayBuffer())
  const actual = createHash('sha256').update(body).digest('hex')
  if (actual !== sha256) throw new Error(`Checksum mismatch for ${url}: expected ${sha256}, got ${actual}`)
  fs.writeFileSync(dest, body)
}

/** Downloads whatever is missing. A model directory only appears once it is complete. */
export async function fetchTestModels() {
  for (const [id, sources] of Object.entries(MODELS)) {
    const dir = path.join(ROOT, id)
    if (fs.existsSync(dir)) continue
    const partial = `${dir}.partial`
    fs.rmSync(partial, { recursive: true, force: true })
    fs.mkdirSync(partial, { recursive: true })
    for (const source of sources) {
      const file = path.join(partial, path.basename(source.url))
      await download(source, file)
      if (!source.keep) continue
      const bundle = path.basename(source.url, '.tar.bz2')
      const members = source.keep.map((name) => `${bundle}/${name}`)
      execFileSync('tar', ['-xjf', file, '-C', partial, '--strip-components=1', ...members])
      fs.rmSync(file)
    }
    fs.renameSync(partial, dir)
  }
}

/** GET /<model id> lists a model's files with their sizes; GET /<model id>/<file> returns one. */
function serve() {
  const server = http.createServer((req, res) => {
    const [id, name] = decodeURIComponent(req.url.slice(1)).split('/')
    const files = MODELS[id] ? fs.readdirSync(path.join(ROOT, id)) : []
    if (!name && files.length > 0) {
      const listing = files.map((f) => ({ name: f, size: fs.statSync(path.join(ROOT, id, f)).size }))
      res.setHeader('content-type', 'application/json')
      res.end(JSON.stringify(listing))
    } else if (files.includes(name)) {
      const file = path.join(ROOT, id, name)
      res.setHeader('content-length', fs.statSync(file).size)
      fs.createReadStream(file).pipe(res)
    } else {
      res.statusCode = 404
      res.end()
    }
  })
  return new Promise((resolve, reject) => {
    server.once('error', reject)
    // Loopback only: the simulator shares it, and the emulator reaches it as 10.0.2.2.
    server.listen(PORT, '127.0.0.1', () => resolve(server))
  })
}

export function testModelsPlugin() {
  let server
  return definePlugin({
    name: 'test-models',
    hooks: {
      harness: {
        beforeCreation: async () => {
          await fetchTestModels()
          server = await serve()
        },
        beforeDispose: async () => {
          server?.closeAllConnections()
          server?.close()
        },
      },
    },
  })
}
