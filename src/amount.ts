// Copyright (C) 2026 ApricotLemonTea
// SPDX-License-Identifier: GPL-3.0-only

import { tr } from './i18n'
// Evaluate decimal arithmetic as fractions so only the final amount is rounded.
type Fraction = { n: bigint; d: bigint }

function calculate(source: string) {
  let pos = 0
  function peek() {
    while (pos < source.length && /\s/.test(source[pos])) pos++
    return source[pos]
  }

  function factor(): Fraction {
    const token = peek()
    if (token === '+' || token === '-') {
      pos++
      const value = factor()
      return { n: token === '-' ? -value.n : value.n, d: value.d }
    }
    if (token === '(') {
      pos++
      const value = expression()
      if (peek() !== ')') throw Error(tr('缺少右括号'))
      pos++
      return value
    }
    const literal = /^(?:\d+(?:\.\d*)?|\.\d+)/.exec(source.slice(pos))?.[0]
    if (!literal) throw Error(tr('请检查数字和运算符'))
    pos += literal.length
    const decimals = literal.split('.')[1] || ''
    return { n: BigInt(literal.replace('.', '')), d: 10n ** BigInt(decimals.length) }
  }

  function term(): Fraction {
    let a = factor()
    while (peek() === '*' || peek() === '/') {
      const op = source[pos++]
      const b = factor()
      if (op === '/' && b.n === 0n) throw Error(tr('除数不能为 0'))
      a = op === '*' ? { n: a.n * b.n, d: a.d * b.d } : { n: a.n * b.d, d: a.d * b.n }
    }
    return a
  }

  function expression(): Fraction {
    let a = term()
    while (peek() === '+' || peek() === '-') {
      const op = source[pos++]
      const b = term()
      a = { n: a.n * b.d + (op === '+' ? b.n : -b.n) * a.d, d: a.d * b.d }
    }
    return a
  }

  const { n, d } = expression()
  if (peek() !== undefined) throw Error(tr('请检查算式格式'))
  const denominator = d < 0n ? -d : d
  const cents = ((n < 0n ? -n : n) * 100n + denominator / 2n) / denominator
  return Number(n < 0n !== d < 0n ? -cents : cents) / 100
}

export function expenseAmount(raw: string | number): number {
  const text = String(raw ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/×/g, '*')
    .replace(/÷/g, '/')
    .replace(/−/g, '-')
  if (text.length > 256) throw Error(tr('算式过长，请分段计算'))
  let result: number
  if (text.startsWith('=')) {
    result = calculate(text.slice(1))
  } else {
    if (!/^[+-]?(?:\d+(?:\.\d{0,2})?|\.\d{1,2})$/.test(text))
      throw Error(tr('金额最多两位小数，算式请以 = 开头'))
    result = Number(text)
  }
  if (!Number.isFinite(result) || Math.abs(result) >= 1e13) throw Error(tr('金额超出可用范围'))
  return result || 0
}
