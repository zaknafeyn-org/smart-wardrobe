import Papa from 'papaparse'

export class TransferError extends Error {
  constructor(
    readonly code: string,
    readonly detail?: string,
  ) {
    super(code)
  }
}

/** Parses RFC 4180 text: UTF-8 with optional BOM, comma delimiter, LF or CRLF. Blank lines are skipped. */
export function parseCsv(text: string): string[][] {
  const src = text.charCodeAt(0) === 0xfeff ? text.slice(1) : text
  const out = Papa.parse<string[]>(src, { delimiter: ',', skipEmptyLines: 'greedy', header: false })
  // Papa reports a missing trailing newline or a field-count mismatch as errors on rows it still returns; only structural
  // failures (unterminated quotes, undetectable delimiter) must stop an import.
  const fatal = out.errors.find((e) => e.type === 'Quotes' || e.code === 'UndetectableDelimiter')
  if (fatal) throw new TransferError('csv_invalid', fatal.message)
  return out.data
}

const PERCENT = /%7C|%25/gi

/** Splits on `|`, then decodes `%7C` and `%25` exactly once so an escaped literal pipe is never split or decoded twice. */
export function splitMulti(s: string): string[] {
  if (!s.trim()) return []
  return s
    .split('|')
    .map((p) => p.replace(PERCENT, (m) => (m.toLowerCase() === '%7c' ? '|' : '%')).trim())
    .filter((p) => p !== '')
}
/** Inverse of `splitMulti`: percent first, then pipe, so a literal `%7C` round-trips. */
export const joinMulti = (items: readonly string[]): string =>
  items.map((i) => i.replaceAll('%', '%25').replaceAll('|', '%7C')).join('|')

const DANGEROUS = /^[=+\-@\t\r]/
/**
 * Spreadsheet formula guard for text written to CSV. A value starting with `= + - @`, tab or carriage return, or already
 * starting with an apostrophe, gets one leading apostrophe. `unescapeCell` removes exactly one when the remainder starts
 * with such a character, so the pair is reversible for every string.
 */
export const escapeCell = (s: string): string => (DANGEROUS.test(s) || s.startsWith("'") ? `'${s}` : s)
export const unescapeCell = (s: string): string =>
  s.startsWith("'") && (DANGEROUS.test(s.slice(1)) || s.slice(1).startsWith("'")) ? s.slice(1) : s

const needsQuote = /[",\r\n]/
/** One CSV line, quoting where required; every text cell goes through the formula guard. */
export const csvLine = (cells: readonly string[]): string =>
  cells
    .map((c) => {
      const v = escapeCell(c)
      return needsQuote.test(v) ? `"${v.replaceAll('"', '""')}"` : v
    })
    .join(',')
export const toCsv = (rows: readonly (readonly string[])[]): string => rows.map(csvLine).join('\n') + '\n'
