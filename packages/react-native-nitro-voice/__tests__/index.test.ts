import { NitroSTT, NitroTTS, NitroVAD } from '../src'

// The native objects, by name. Each test sets what it needs.
const mockNative: Record<string, Record<string, jest.Mock>> = {}

jest.mock('react-native-nitro-modules', () => ({
  NitroModules: { createHybridObject: (name: string) => mockNative[name] },
}))

const ok = () => jest.fn(() => Promise.resolve())

beforeEach(() => {
  mockNative.Files = { list: jest.fn(() => ['model.onnx', 'tokens.txt']) }
  mockNative.STT = {
    initialize: ok(),
    startStreaming: ok(),
    startMic: ok(),
    stopMic: jest.fn(),
    stop: ok(),
  }
  mockNative.TTS = { initialize: ok(), speak: ok() }
  mockNative.VAD = { initialize: ok() }
})

it.each([
  [undefined, 1],
  [NaN, 1],
  [0, 1],
  [2.9, 2],
  [64, 8],
])('asks for a sane number of threads (%s → %s)', async (asked, used) => {
  await NitroVAD.create({ modelPath: '/vad.onnx', numThreads: asked })
  expect(mockNative.VAD!.initialize!.mock.calls[0][0].numThreads).toBe(used)
})

it('explains a model that will not load', async () => {
  mockNative.STT!.initialize = jest.fn(() => Promise.reject(new Error('nope')))
  const created = NitroSTT.create({ modelDir: '/models/m', type: 'whisper' })
  await expect(created).rejects.toThrow(
    /^nope\n\nModel directory: \/models\/m\n.*\nCould not find a file for: encoder, decoder/
  )
})

it('only touches the microphone when it is in use', async () => {
  const stt = await NitroSTT.create({ modelDir: '/m', type: 'nemo_ctc' })
  const callbacks = { onPartial: () => {}, onFinal: () => {} }

  await stt.startStreaming(callbacks, { mic: false })
  await stt.stop()
  expect(mockNative.STT!.startMic).not.toHaveBeenCalled()
  expect(mockNative.STT!.stopMic).not.toHaveBeenCalled()

  await stt.startStreaming(callbacks)
  await stt.stop()
  expect(mockNative.STT!.startMic).toHaveBeenCalledTimes(1)
  expect(mockNative.STT!.stopMic).toHaveBeenCalledTimes(1)
})

it('speakUntilDone waits for playback, not just generation', async () => {
  const tts = await NitroTTS.create({ modelDir: '/m', type: 'vits' })
  const settled = jest.fn()
  const spoken = tts.speakUntilDone('Hello').then(settled)
  await new Promise(setImmediate)
  expect(settled).not.toHaveBeenCalled()

  const onDone = mockNative.TTS!.speak!.mock.calls[0][3]
  onDone()
  await spoken
  expect(settled).toHaveBeenCalled()
})
