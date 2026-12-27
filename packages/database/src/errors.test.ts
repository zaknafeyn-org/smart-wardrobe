import { describe, expect, it } from 'vitest'
import { DataError, toDataError } from './errors'

describe('toDataError', () => {
  it.each([
    ['23505', undefined, 'duplicate_name'],
    ['23514', undefined, 'invalid_name'],
    ['22001', undefined, 'invalid_name'],
    ['42501', undefined, 'forbidden'],
    ['P0001', 'destination_required', 'destination_required'],
    ['P0001', 'invalid_destination', 'invalid_destination'],
    ['P0001', 'stale_order', 'stale_order'],
    ['P0001', 'not_found', 'not_found'],
    ['P0001', 'stale', 'stale'],
    ['P0001', 'invalid_selection', 'invalid_selection'],
    ['P0001', 'invalid_reference', 'invalid_reference'],
    ['P0001', 'duplicate_name', 'duplicate_name'],
    ['P0001', 'invalid_name', 'invalid_name'],
    ['23503', undefined, 'invalid_reference'],
    ['P0001', 'something else', 'request_failed'],
    ['XX000', 'boom', 'request_failed'],
  ])('maps %s %s to %s', (code, message, expected) => {
    const e = toDataError({ code, message })
    expect(e).toBeInstanceOf(DataError)
    expect(e.code).toBe(expected)
    expect(e.message).toBe(expected) // never leaks server text
  })
  it('handles missing errors', () => expect(toDataError(null).code).toBe('request_failed'))
})
