import type { Tool } from './tool'

/**
 * Works out arithmetic, which a small model gets wrong. A parser of its own
 * rather than `eval`: the expression comes from the model.
 */
export const calculator: Tool = {
  name: 'calculate',
  description:
    'Works out arithmetic exactly. Use it for every calculation, including percentages, instead of working it out yourself.',
  topic:
    /[\d)]\s*(?:[-+*/×÷^%]|x\s*\d)|\b(?:calculate|calculator|compute|percent(?:age)?|tip|split|divided|multiplied|times|plus|minus|square root|power of|average)\b|^(?=[\s\S]*\d)[\s\S]*\b(?:how (?:much|many)|per|each|total|costs?|price)\b/i,
  inputSchema: {
    type: 'object',
    properties: {
      expression: {
        type: 'string',
        description: 'An arithmetic expression, such as (12.5 + 3) * 4, 18% of 247.50, 2^10 or sqrt(2)',
      },
    },
    required: ['expression'],
  },
  async run({ expression }) {
    const text = String(expression ?? '')
    try {
      const value = evaluate(text)
      return { result: format(value), note: { icon: 'hash', text: `${text.trim()} = ${format(value)}` } }
    } catch (e) {
      const reason = e instanceof Error ? e.message : String(e)
      return {
        result: `Could not calculate ${text}: ${reason}`,
        note: { icon: 'hash', text: `Couldn't calculate ${text}` },
      }
    }
  },
}

/** At most 12 significant digits, so 0.1 + 0.2 comes out as 0.3. */
export const format = (value: number) => String(Number(value.toPrecision(12)))

const FUNCTIONS: Record<string, (...args: number[]) => number> = {
  sqrt: Math.sqrt,
  cbrt: Math.cbrt,
  abs: Math.abs,
  round: (x, places = 0) => Math.round(x * 10 ** places) / 10 ** places,
  floor: Math.floor,
  ceil: Math.ceil,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  min: Math.min,
  max: Math.max,
}
const CONSTANTS: Record<string, number> = { pi: Math.PI, e: Math.E }

const TOKEN = /\s*(\d+(?:\.\d*)?(?:e[+-]?\d+)?|\.\d+|[a-z]+|\*\*|[-+*/^%(),])/giy

/** Evaluates + - * / ^ and %, parentheses, a few functions, pi and e. "of" multiplies: 18% of 50. */
export function evaluate(expression: string): number {
  const source = expression
    .replace(/×/g, '*')
    .replace(/([\d)])\s*[xX]\s*(?=[\d(.])/g, '$1*')
    .replace(/÷/g, '/')
    .replace(/[−–]/g, '-')
    .replace(/(\d),(?=\d{3}\b)/g, '$1')
    .replace(/\$|£|€/g, '')
  const tokens: string[] = []
  TOKEN.lastIndex = 0
  let at = 0
  while (at < source.length) {
    if (!source.slice(at).trim()) break
    TOKEN.lastIndex = at
    const m = TOKEN.exec(source)
    if (!m) throw new Error(`I can't read "${source.slice(at).trim()}"`)
    tokens.push(m[1].toLowerCase() === 'of' ? '*' : m[1] === '**' ? '^' : m[1].toLowerCase())
    at = TOKEN.lastIndex
  }
  let i = 0
  const peek = () => tokens[i]
  const take = (t?: string) => {
    if (t && tokens[i] !== t) throw new Error(tokens[i] ? `expected ${t} before ${tokens[i]}` : `expected ${t}`)
    return tokens[i++]
  }

  const sum = (): number => {
    let v = product()
    while (peek() === '+' || peek() === '-') v = take() === '+' ? v + product() : v - product()
    return v
  }
  const product = (): number => {
    let v = unary()
    while (peek() === '*' || peek() === '/') {
      if (take() === '*') v *= unary()
      else {
        const d = unary()
        if (d === 0) throw new Error('division by zero')
        v /= d
      }
    }
    return v
  }
  const unary = (): number => {
    if (peek() === '-' || peek() === '+') return take() === '-' ? -unary() : unary()
    return power()
  }
  const power = (): number => {
    const base = postfix()
    if (peek() !== '^') return base
    take()
    return base ** unary()
  }
  const postfix = (): number => {
    let v = primary()
    while (peek() === '%') {
      take()
      v /= 100
    }
    return v
  }
  const primary = (): number => {
    const t = take()
    if (t === undefined) throw new Error('it ends too soon')
    if (t === '(') {
      const v = sum()
      take(')')
      return v
    }
    if (/^[\d.]/.test(t)) return Number(t)
    if (t in CONSTANTS) return CONSTANTS[t]
    if (t in FUNCTIONS) {
      take('(')
      const args = [sum()]
      while (peek() === ',') {
        take()
        args.push(sum())
      }
      take(')')
      return FUNCTIONS[t](...args)
    }
    throw new Error(`I don't know "${t}"`)
  }

  const value = sum()
  if (i < tokens.length) throw new Error(`unexpected ${tokens[i]}`)
  if (!Number.isFinite(value)) throw new Error('the result is not a finite number')
  return value
}
