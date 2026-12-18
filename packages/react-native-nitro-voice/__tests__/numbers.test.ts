import { spellOutNumbers as say } from '../src/numbers'

describe('spellOutNumbers', () => {
  it('writes out whole numbers', () => {
    expect(say('I have 17 apples')).toBe('I have seventeen apples')
    expect(say('0 left')).toBe('zero left')
    expect(say('about 105 of them')).toBe('about one hundred and five of them')
    expect(say('1,500 people')).toBe('one thousand five hundred people')
    expect(say('3,000,021 stars')).toBe('three million and twenty one stars')
    expect(say('room 1205')).toBe('room twelve oh five')
  })

  it('reads four-digit years as years', () => {
    expect(say('In 1990, it rained.')).toBe('In nineteen ninety, it rained.')
    expect(say('since 1905')).toBe('since nineteen oh five')
    expect(say('in 1900')).toBe('in nineteen hundred')
    expect(say('in 2026')).toBe('in twenty twenty six')
    expect(say('in 2005')).toBe('in two thousand and five')
  })

  it('writes out decimals', () => {
    expect(say('3.5 miles')).toBe('three point five miles')
    expect(say('0.25 of it')).toBe('zero point two five of it')
    expect(say('1,234.5')).toBe(
      'one thousand two hundred and thirty four point five'
    )
  })

  it('reads money with its currency', () => {
    expect(say('It costs $12.')).toBe('It costs twelve dollars.')
    expect(say('$1')).toBe('one dollar')
    expect(say('$12.50 each')).toBe('twelve dollars and fifty cents each')
    expect(say('$3.5')).toBe('three dollars and fifty cents')
    expect(say('$0.99')).toBe('ninety nine cents')
    expect(say('$1.01')).toBe('one dollar and one cent')
    expect(say('$2.00')).toBe('two dollars')
    expect(say('£1,500.25')).toBe(
      'one thousand five hundred pounds and twenty five pence'
    )
    expect(say('€1')).toBe('one euro')
    expect(say('¥500')).toBe('five hundred yen')
    expect(say('-$5')).toBe('minus five dollars')
  })

  it('reads large amounts of money', () => {
    expect(say('$5 million')).toBe('five million dollars')
    expect(say('$2.5 billion')).toBe('two point five billion dollars')
    expect(say('$5k')).toBe('five thousand dollars')
    expect(say('$3M')).toBe('three million dollars')
    expect(say('$5 more')).toBe('five dollars more')
  })

  it('reads times', () => {
    expect(say('at 7:45')).toBe('at seven forty five')
    expect(say('at 7:05')).toBe('at seven oh five')
    expect(say('at 12:00')).toBe("at twelve o'clock")
    expect(say('at 19:30')).toBe('at nineteen thirty')
    expect(say('at 07:45')).toBe('at seven forty five')
    expect(say('7:45:30')).toBe('seven forty five and thirty seconds')
    expect(say('at 7:45am')).toBe('at seven forty five a m')
    expect(say('at 7 p.m. tomorrow')).toBe('at seven p m tomorrow')
    expect(say('at 7:00 PM')).toBe('at seven p m')
  })

  it('keeps the full stop when a.m. or p.m. ends a sentence', () => {
    expect(say('Come at 9 a.m. We start then.')).toBe(
      'Come at nine a m. We start then.'
    )
    expect(say('Come at 9 a.m.')).toBe('Come at nine a m.')
    expect(say('Come at 9 am.')).toBe('Come at nine a m.')
  })

  it('leaves impossible times as numbers', () => {
    expect(say('25:30')).toBe('twenty five: thirty')
    expect(say('13 pm')).toBe('thirteen pm')
  })

  it('reads percentages, ordinals and ranges', () => {
    expect(say('10%')).toBe('ten percent')
    expect(say('2.5 % more')).toBe('two point five percent more')
    expect(say('the 1st, 2nd, 3rd and 21st')).toBe(
      'the first, second, third and twenty first'
    )
    expect(say('the 12th and 100th')).toBe('the twelfth and one hundredth')
    expect(say('3-5 minutes')).toBe('three to five minutes')
    expect(say('from 1990–2000')).toBe('from nineteen ninety to two thousand')
  })

  it('reads minus signs but not hyphens', () => {
    expect(say('It is -5 outside')).toBe('It is minus five outside')
    expect(say('COVID-19')).toBe('COVID nineteen')
  })

  it('leaves text without digits alone', () => {
    const text = "Hello there! It's a fine day, isn't it?"
    expect(say(text)).toBe(text)
  })
})
