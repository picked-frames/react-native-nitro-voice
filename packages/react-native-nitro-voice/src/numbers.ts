/**
 * Writes numbers out as English words: amounts of money, times, percentages,
 * decimals, ordinals, years, ranges and plain numbers.
 *
 * In sherpa-onnx 2.x, voices that read from a lexicon (KittenTTS, Kokoro,
 * Piper, Matcha) only say the words in it and skip everything else, digits
 * included. `speak()` calls this for a voice whose lexicons are English; call
 * it yourself for one whose lexicon files don't say which language they are.
 *
 * @example
 * spellOutNumbers('It costs $12.50 and opens at 7:45 a.m.')
 * // 'It costs twelve dollars and fifty cents and opens at seven forty five a m'
 */
export function spellOutNumbers(text: string): string {
  return (
    text
      .replace(MONEY, money)
      .replace(TIME, time)
      .replace(PERCENT, (_, n: string) => `${decimal(n)} percent`)
      .replace(ORDINAL, (_, n: string) => ordinal(n))
      .replace(RANGE, '$1 to $2')
      .replace(NEGATIVE, '$1minus ')
      .replace(/([a-z])[-–](?=\d)/gi, '$1 ')
      .replace(NUMBER, (n: string) => ` ${plain(n)} `)
      // Undo the spaces put around numbers, where nothing needed them.
      .replace(/ {2,}/g, ' ')
      .replace(/ ([.,;:!?)\]}"”’'])/g, '$1')
      .replace(/([([{"“‘]) /g, '$1')
      .replace(/^ | $/g, '')
  )
}

const ONES = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const TENS = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]
const SCALES = ['', 'thousand', 'million', 'billion', 'trillion']

const CURRENCIES: Record<string, [string, string, string?, string?]> = {
  '$': ['dollar', 'dollars', 'cent', 'cents'],
  '£': ['pound', 'pounds', 'penny', 'pence'],
  '€': ['euro', 'euros', 'cent', 'cents'],
  '¥': ['yen', 'yen'],
}
const MULTIPLIERS: Record<string, string> = {
  k: 'thousand',
  thousand: 'thousand',
  m: 'million',
  million: 'million',
  bn: 'billion',
  b: 'billion',
  billion: 'billion',
  trillion: 'trillion',
}

// $12, £1,500.50, €3.5 million, $5k. A minus sign may come before the symbol.
const MONEY =
  /(-?)([$£€¥])\s?(\d{1,3}(?:,\d{3})+|\d+)(?:\.(\d+))?(?:\s?(thousand|million|billion|trillion|bn|[kmb])\b)?/gi
// 7:45, 19:05, 7:45:30, 7 p.m., 7:45am. Hours alone need a.m. or p.m.
const TIME =
  /\b(\d{1,2})(?::([0-5]\d)(?::([0-5]\d))?)?(?:\s?([ap])\.?m\b(\.)?)?/gi
const PERCENT = /(\d+(?:\.\d+)?)\s?%/g
const ORDINAL = /\b(\d+)(?:st|nd|rd|th)\b/gi
// 3-5 or 3–5, but not one piece of a date or phone number like 2026-12-17.
const RANGE =
  /(?<![\d.][-–])\b(\d+(?:\.\d+)?)\s?[-–]\s?(\d+(?:\.\d+)?)\b(?![-–]\d)/g
// A minus sign at the start of a number, not a hyphen in the middle of a word.
const NEGATIVE = /(^|[\s(=])-(?=\d)/g
const NUMBER = /\d{1,3}(?:,\d{3})+(?:\.\d+)?|\d+(?:\.\d+)?/g

/** Below a thousand, with "and" before the tens as most English speakers say it. */
function belowThousand(n: number): string[] {
  const words: string[] = []
  if (n >= 100) {
    words.push(ONES[Math.floor(n / 100)]!, 'hundred')
    n %= 100
    if (n > 0) words.push('and')
  }
  if (n >= 20) {
    words.push(TENS[Math.floor(n / 10)]!)
    n %= 10
    if (n > 0) words.push(ONES[n]!)
  } else if (n > 0) {
    words.push(ONES[n]!)
  }
  return words
}

const digitByDigit = (digits: string) =>
  [...digits].map((d) => ONES[Number(d)]).join(' ')

/** A whole number written as digits, without commas. */
function cardinal(digits: string): string {
  // Too long to be a quantity, or with a leading zero: more likely a code.
  if (digits.length > 15 || (digits.length > 1 && digits.startsWith('0'))) {
    return digitByDigit(digits)
  }
  const groups: number[] = []
  for (let end = digits.length; end > 0; end -= 3) {
    groups.unshift(Number(digits.slice(Math.max(0, end - 3), end)))
  }
  if (groups.every((g) => g === 0)) return 'zero'
  const words: string[] = []
  groups.forEach((group, i) => {
    if (group === 0) return
    const scale = SCALES[groups.length - 1 - i]!
    const last = i === groups.length - 1
    // "one thousand and five"
    if (last && group < 100 && words.length > 0) words.push('and')
    words.push(...belowThousand(group))
    if (scale) words.push(scale)
  })
  return words.join(' ')
}

/** 1990 as "nineteen ninety", 1905 as "nineteen oh five", 2026 as "twenty twenty six". */
function year(digits: string): string {
  const high = Number(digits.slice(0, 2))
  const low = Number(digits.slice(2))
  const tail =
    low === 0
      ? 'hundred'
      : low < 10
        ? `oh ${ONES[low]}`
        : belowThousand(low).join(' ')
  return `${belowThousand(high).join(' ')} ${tail}`
}

const looksLikeYear = (digits: string) => {
  const n = Number(digits)
  return (
    digits.length === 4 && ((n >= 1100 && n < 2000) || (n >= 2010 && n < 2100))
  )
}

/** A number as it appears in text: commas, decimals and all. */
function plain(written: string): string {
  if (/^\d{4}$/.test(written) && looksLikeYear(written)) return year(written)
  return decimal(written)
}

function decimal(written: string): string {
  const [whole, fraction] = written.replace(/,/g, '').split('.')
  const words = cardinal(whole!)
  return fraction ? `${words} point ${digitByDigit(fraction)}` : words
}

function ordinal(digits: string): string {
  const words = cardinal(digits).split(' ')
  const last = words.pop()!
  const irregular: Record<string, string> = {
    one: 'first',
    two: 'second',
    three: 'third',
    five: 'fifth',
    eight: 'eighth',
    nine: 'ninth',
    twelve: 'twelfth',
  }
  const nth =
    irregular[last] ??
    (last.endsWith('y') ? `${last.slice(0, -1)}ieth` : `${last}th`)
  return [...words, nth].join(' ')
}

function money(
  _: string,
  minus: string,
  symbol: string,
  whole: string,
  fraction: string | undefined,
  multiplier: string | undefined
): string {
  const [one, many, minorOne, minorMany] = CURRENCIES[symbol]!
  const sign = minus ? 'minus ' : ''
  // Bare "m" and "b" only count as millions and billions next to money.
  if (multiplier) {
    const scale = MULTIPLIERS[multiplier.toLowerCase()]!
    const amount = decimal(fraction ? `${whole}.${fraction}` : whole)
    return ` ${sign}${amount} ${scale} ${many} `
  }
  const units = Number(whole.replace(/,/g, ''))
  const unitWords = `${decimal(whole)} ${units === 1 ? one : many}`
  // Two decimal places are cents; anything longer is just a decimal amount.
  if (fraction && (fraction.length > 2 || !minorOne)) {
    return ` ${sign}${decimal(`${whole}.${fraction}`)} ${many} `
  }
  const minor = fraction ? Number(fraction.padEnd(2, '0')) : 0
  if (minor === 0) return ` ${sign}${unitWords} `
  const minorWords = `${cardinal(String(minor))} ${minor === 1 ? minorOne : minorMany}`
  return units === 0
    ? ` ${sign}${minorWords} `
    : ` ${sign}${unitWords} and ${minorWords} `
}

function time(
  match: string,
  hours: string,
  minutes: string | undefined,
  seconds: string | undefined,
  meridiem: string | undefined,
  dot: string | undefined,
  offset: number,
  text: string
): string {
  const h = Number(hours)
  const half = meridiem?.toLowerCase()
  // Just a number, or not a time of day.
  if ((minutes == null && !half) || h > 23 || (half && (h === 0 || h > 12))) {
    return match
  }
  const words = [cardinal(String(h))]
  if (minutes != null) {
    const m = Number(minutes)
    if (m === 0) words.push(half ? '' : "o'clock")
    else if (m < 10) words.push('oh', ONES[m]!)
    else words.push(...belowThousand(m))
  }
  if (seconds != null && Number(seconds) > 0) {
    words.push('and', cardinal(String(Number(seconds))), 'seconds')
  }
  if (half) words.push(half, 'm')
  // The full stop of "p.m." may also end the sentence.
  const rest = text.slice(offset + match.length)
  const end = dot && (/^\s*$/.test(rest) || /^\s+["“'‘(]?[A-Z]/.test(rest))
  return ` ${words.filter(Boolean).join(' ')}${end ? '.' : ''} `
}
