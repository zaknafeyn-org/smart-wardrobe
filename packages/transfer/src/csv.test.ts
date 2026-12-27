import { describe, expect, it } from 'vitest'
import { csvLine, escapeCell, joinMulti, parseCsv, splitMulti, toCsv, unescapeCell } from './csv'

describe('parseCsv', () => {
  it('reads quoting, commas, quotes, newlines inside cells, CRLF, a BOM and skips blank lines', () => {
    const t = '\ufeffa,b\r\n"x, y","say ""hi"""\r\n\r\n"two\nlines",z\r\n'
    expect(parseCsv(t)).toEqual([
      ['a', 'b'],
      ['x, y', 'say "hi"'],
      ['two\nlines', 'z'],
    ])
  })
  it('refuses an unterminated quote', () => {
    expect(() => parseCsv('a,b\n"open,x\n')).toThrowError('csv_invalid')
  })
  it('accepts a file without a trailing newline and ragged rows', () => {
    expect(parseCsv('a,b\n1')).toEqual([['a', 'b'], ['1']])
  })
})

describe('multi values', () => {
  it('splits on pipes, trims and drops empties', () => {
    expect(splitMulti(' a | b ||c')).toEqual(['a', 'b', 'c'])
    expect(splitMulti('')).toEqual([])
    expect(splitMulti('   ')).toEqual([])
  })
  it('decodes %7C and %25 once, after splitting', () => {
    expect(splitMulti('a%7Cb|c')).toEqual(['a|b', 'c'])
    expect(splitMulti('100%25|%257C')).toEqual(['100%', '%7C'])
  })
  it('round-trips every awkward label', () => {
    const labels = ['plain', 'a|b', '100%', '%7C', '%25', 'x%7Cy|z', '|', '%']
    expect(splitMulti(joinMulti(labels))).toEqual(labels)
    expect(joinMulti(['a|b', '50%'])).toBe('a%7Cb|50%25')
  })
})

describe('formula guard', () => {
  it.each(['=1+1', '+1', '-1', '@sum', '\tx', '\rx', "'quoted"])('escapes %j and restores it', (s) => {
    expect(escapeCell(s)).toBe(`'${s}`)
    expect(unescapeCell(escapeCell(s))).toBe(s)
  })
  it('leaves safe text alone and does not strip a real apostrophe', () => {
    for (const s of ['plain', "it's", '', "'", 'a=b']) {
      expect(escapeCell(s)).toBe(s === "'" ? "''" : s)
      expect(unescapeCell(escapeCell(s))).toBe(s)
    }
    expect(unescapeCell("'text")).toBe("'text") // a lone apostrophe in front of safe text was typed, not added
  })
  it('round-trips arbitrary strings', () => {
    const chars = ["'", '=', '+', '-', '@', '\t', '\r', 'a', ' ', '|']
    for (let n = 0; n < 400; n++) {
      let s = ''
      for (let i = 0; i < (n % 5) + 1; i++) s += chars[(n * 7 + i * 3) % chars.length]
      expect(unescapeCell(escapeCell(s))).toBe(s)
    }
  })
})

describe('writing', () => {
  it('quotes cells that need it and guards formulas', () => {
    expect(csvLine(['a', 'b,c', 'say "x"', '=cmd', 'two\nlines'])).toBe(
      'a,"b,c","say ""x""",\'=cmd,"two\nlines"',
    )
    expect(toCsv([['h'], ['v']])).toBe('h\nv\n')
    expect(parseCsv(toCsv([['=1', 'a,b']]))[0]!.map(unescapeCell)).toEqual(['=1', 'a,b'])
  })
})
