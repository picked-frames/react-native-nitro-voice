import { straightenApostrophes } from '../src/apostrophes'

describe('straightenApostrophes', () => {
  it('straightens the apostrophes in contractions', () => {
    expect(straightenApostrophes('You’ll see. I’ll go, and it’s fine.')).toBe(
      "You'll see. I'll go, and it's fine."
    )
    expect(straightenApostrophes('don’t, won’t, Emma’s, ʼtis itʼs')).toBe(
      "don't, won't, Emma's, ʼtis it's"
    )
  })

  it('leaves quotation marks alone', () => {
    expect(straightenApostrophes('She said ‘hello’ to me.')).toBe(
      'She said ‘hello’ to me.'
    )
  })

  it('leaves straight apostrophes alone', () => {
    expect(straightenApostrophes("It's already straight.")).toBe(
      "It's already straight."
    )
  })
})
