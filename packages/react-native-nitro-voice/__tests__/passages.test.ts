import { splitIntoPassages } from '../src/passages'

const words = (text: string) => text.split(/\s+/).filter(Boolean)

describe('splitIntoPassages', () => {
  it('leaves the text alone for families sherpa-onnx splits itself', () => {
    const text = 'One sentence here. Another sentence there.'
    for (const type of ['vits', 'kokoro', 'matcha'] as const) {
      expect(splitIntoPassages(text, type)).toEqual([text])
    }
  })

  it('gives Kitten one sentence at a time', () => {
    expect(
      splitIntoPassages(
        'The capital of Australia is Canberra. "Is it really that small?" she asked me.\nIt was chosen in the year 1908!',
        'kitten'
      )
    ).toEqual([
      'The capital of Australia is Canberra.',
      '"Is it really that small?" she asked me.',
      'It was chosen in the year 1908!',
    ])
  })

  it('joins short sentences to a neighbour', () => {
    expect(
      splitIntoPassages('Sure! Here is a story about a fox. The end.', 'kitten')
    ).toEqual(['Sure! Here is a story about a fox. The end.'])
  })

  it("doesn't split decimals", () => {
    expect(
      splitIntoPassages('It costs about 3.50 at the corner shop.', 'kitten')
    ).toEqual(['It costs about 3.50 at the corner shop.'])
  })

  it('never goes over the limit and never loses a word', () => {
    const long = [
      'sail '.repeat(300),
      'the fox, who had never sailed before, '.repeat(20),
      'Yes. '.repeat(200),
      `${'Once upon a time there was a clever fox named Felix. '.repeat(40)}`,
    ]
    for (const text of long) {
      const passages = splitIntoPassages(text, 'kitten')
      expect(Math.max(...passages.map((p) => p.length))).toBeLessThanOrEqual(
        200
      )
      expect(words(passages.join(' '))).toEqual(words(text))
    }
  })

  it('cuts a word that is longer than the limit', () => {
    const passages = splitIntoPassages('a'.repeat(450), 'kitten')
    expect(passages.map((p) => p.length)).toEqual([200, 200, 50])
  })

  it('passes blank text on, so the engine can report it', () => {
    expect(splitIntoPassages('  ', 'kitten')).toEqual(['  '])
  })
})
