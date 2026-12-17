import {
  describeModelDir,
  resolveSTTFiles,
  resolveTTSFiles,
} from '../src/modelFiles'

// Directory listings by path, standing in for the native `Files` object.
const mockDirs: Record<string, string[]> = {}

jest.mock('react-native-nitro-modules', () => ({
  NitroModules: {
    createHybridObject: () => ({
      list: (dir: string) => {
        const names = mockDirs[dir]
        if (!names) throw new Error(`${dir} does not exist`)
        return names
      },
    }),
  },
}))

const DIR = '/models/m'
const given = (...names: string[]) => {
  mockDirs[DIR] = names
}

beforeEach(() => {
  delete mockDirs[DIR]
})

// The listings are those of upstream's own bundles.
describe('resolveSTTFiles', () => {
  it('pairs an int8 encoder and joiner with the fp32 decoder', () => {
    given(
      'README.md',
      'decoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
      'decoder-epoch-99-avg-1-chunk-16-left-128.onnx',
      'encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
      'encoder-epoch-99-avg-1-chunk-16-left-128.onnx',
      'joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
      'joiner-epoch-99-avg-1-chunk-16-left-128.onnx',
      'test_wavs',
      'tokens.txt'
    )
    expect(resolveSTTFiles(DIR, 'transducer')).toEqual({
      encoder: 'encoder-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
      decoder: 'decoder-epoch-99-avg-1-chunk-16-left-128.onnx',
      joiner: 'joiner-epoch-99-avg-1-chunk-16-left-128.int8.onnx',
      tokens: 'tokens.txt',
    })
  })

  it('takes whichever precision there is', () => {
    given(
      'decoder.int8.onnx',
      'encoder.int8.onnx',
      'joiner.int8.onnx',
      'tokens.txt'
    )
    expect(resolveSTTFiles(DIR, 'nemo_transducer')).toEqual({
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.int8.onnx',
      joiner: 'joiner.int8.onnx',
      tokens: 'tokens.txt',
    })
  })

  it('finds files with a model name in front', () => {
    given(
      'tiny.en-decoder.int8.onnx',
      'tiny.en-decoder.onnx',
      'tiny.en-encoder.int8.onnx',
      'tiny.en-encoder.onnx',
      'tiny.en-tokens.txt'
    )
    expect(resolveSTTFiles(DIR, 'whisper')).toEqual({
      encoder: 'tiny.en-encoder.int8.onnx',
      decoder: 'tiny.en-decoder.onnx',
      tokens: 'tiny.en-tokens.txt',
    })
  })

  it('tells a streaming paraformer from an offline one', () => {
    given('decoder.onnx', 'encoder.int8.onnx', 'tokens.txt')
    expect(resolveSTTFiles(DIR, 'paraformer')).toEqual({
      encoder: 'encoder.int8.onnx',
      decoder: 'decoder.onnx',
      tokens: 'tokens.txt',
    })

    given('am.mvn', 'model.int8.onnx', 'tokens.txt')
    expect(resolveSTTFiles(DIR, 'paraformer')).toEqual({
      model: 'model.int8.onnx',
      tokens: 'tokens.txt',
    })
  })

  it('does not mistake a VAD for the model', () => {
    given('silero_vad.onnx', 'model.onnx', 'tokens.txt')
    expect(resolveSTTFiles(DIR, 'sense_voice').model).toBe('model.onnx')
  })

  it('lets the caller override single files', () => {
    given('model.int8.onnx', 'model.onnx', 'tokens.txt')
    expect(
      resolveSTTFiles(DIR, 'sense_voice', {
        model: 'model.onnx',
        tokens: undefined,
      })
    ).toEqual({ model: 'model.onnx', tokens: 'tokens.txt' })
  })
})

describe('resolveTTSFiles', () => {
  it('finds the voices and the shared English lexicon', () => {
    given('lexicon-en-us.txt', 'model.fp16.onnx', 'tokens.txt', 'voices.bin')
    expect(resolveTTSFiles(DIR, 'kitten')).toEqual({
      model: 'model.fp16.onnx',
      voices: 'voices.bin',
      tokens: 'tokens.txt',
      lexicon: 'lexicon-en-us.txt',
    })
  })

  it('leaves the choice between several lexicons to the caller', () => {
    const names = ['model.onnx', 'tokens.txt', 'voices.bin']
    given(...names, 'lexicon-us-en.txt', 'lexicon-zh.txt')
    expect(resolveTTSFiles(DIR, 'kokoro').lexicon).toBeUndefined()
    expect(
      resolveTTSFiles(DIR, 'kokoro', {
        lexicon: 'lexicon-us-en.txt,lexicon-zh.txt',
      }).lexicon
    ).toBe('lexicon-us-en.txt,lexicon-zh.txt')

    given(...names, 'lexicon.txt', 'lexicon-zh.txt')
    expect(resolveTTSFiles(DIR, 'kokoro').lexicon).toBe('lexicon.txt')
  })

  it('passes rule files on, and reports none missing when there are none', () => {
    given('lexicon.txt', 'model.onnx', 'number-zh.fst', 'tokens.txt')
    const found = resolveTTSFiles(DIR, 'vits')
    expect(found.ruleFsts).toBeUndefined()
    expect(describeModelDir(DIR, { ...found })).not.toContain('Could not find')
    expect(
      resolveTTSFiles(DIR, 'vits', { ruleFsts: 'number-zh.fst' }).ruleFsts
    ).toBe('number-zh.fst')
  })

  it("tells Matcha's acoustic model from its vocoder", () => {
    given('lexicon.txt', 'model-steps-3.onnx', 'tokens.txt', 'vocos-22khz.onnx')
    expect(resolveTTSFiles(DIR, 'matcha')).toEqual({
      acousticModel: 'model-steps-3.onnx',
      vocoder: 'vocos-22khz.onnx',
      tokens: 'tokens.txt',
      lexicon: 'lexicon.txt',
    })
  })
})

describe('describeModelDir', () => {
  it('says what is there, what was matched and what is missing', () => {
    given('encoder.onnx', 'tokens.txt')
    const text = describeModelDir(DIR, {
      ...resolveSTTFiles(DIR, 'whisper'),
    })
    expect(text).toContain('Contains: encoder.onnx, tokens.txt')
    expect(text).toContain('Could not find a file for: decoder')
    expect(text).toContain('Resolved: tokens=tokens.txt, encoder=encoder.onnx')
  })

  it.each([
    ['empty', () => given()],
    ['missing', () => {}],
  ])('says so when the directory is %s', (_, arrange) => {
    arrange()
    expect(describeModelDir(DIR, {})).toContain(`No files found in ${DIR}`)
  })
})
