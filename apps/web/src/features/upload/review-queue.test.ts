import { describe, expect, it } from 'vitest'
import {
  effective,
  exhausted,
  isUploadable,
  markDuplicates,
  MAX_FILES,
  needsCategory,
  newRow,
  nextToUpload,
  pauseSeconds,
  retryFailed,
  room,
  stopsBatch,
  summarize,
  update,
  type Row,
} from './review-queue'

const row = (id: string, p: Partial<Row> = {}): Row => ({ ...newRow(id, `${id}.png`), status: 'ready', ...p })
const D = { categoryId: 'tops', subcategoryId: '' }

describe('duplicates', () => {
  it('flags hashes the owner already has and repeats within the batch, keeps the first of a batch pair', () => {
    const rows = [
      row('a', { sourceHash: 'h1' }),
      row('b', { sourceHash: 'h2' }),
      row('c', { sourceHash: 'h1' }),
      row('d', { sourceHash: null }),
      row('e', { sourceHash: 'h3' }),
    ]
    const out = markDuplicates(rows, { h2: 1, h3: 0 })
    expect(out.map((r) => r.duplicate)).toEqual(['none', 'existing', 'batch', 'none', 'none'])
  })
  it('an existing duplicate stays "existing" even when repeated, and is recomputed when rows change', () => {
    const rows = [row('a', { sourceHash: 'h' }), row('b', { sourceHash: 'h' })]
    expect(markDuplicates(rows, { h: 2 }).map((r) => r.duplicate)).toEqual(['existing', 'existing'])
    expect(markDuplicates(markDuplicates(rows, {}), {})[1]!.duplicate).toBe('batch')
  })
  it('keeps unchanged rows identical (no needless re-render)', () => {
    const rows = [row('a', { sourceHash: 'h' })]
    expect(markDuplicates(rows, {})[0]).toBe(rows[0])
  })
})

describe('what can be uploaded', () => {
  it('needs a ready, unskipped row with a category from the row or the batch', () => {
    expect(isUploadable(row('a'), D)).toBe(true)
    expect(isUploadable(row('a'), { categoryId: '', subcategoryId: '' })).toBe(false)
    expect(isUploadable(row('a', { categoryId: 'x' }), { categoryId: '', subcategoryId: '' })).toBe(true)
    expect(isUploadable(row('a', { skip: true }), D)).toBe(false)
    expect(isUploadable(row('a', { status: 'done' }), D)).toBe(false)
  })
  it('picks the next in order and reports rows still lacking a category', () => {
    const rows = [row('a', { skip: true }), row('b', { status: 'failed' }), row('c'), row('d')]
    expect(nextToUpload(rows, D)?.id).toBe('c')
    expect(needsCategory(rows, { categoryId: '', subcategoryId: '' }).map((r) => r.id)).toEqual(['c', 'd'])
    expect(needsCategory(rows, D)).toEqual([])
  })
  it('a row that overrides the category does not inherit the batch child', () => {
    const d = { categoryId: 'tops', subcategoryId: 'shirts' }
    expect(effective(row('a'), d)).toEqual({ categoryId: 'tops', subcategoryId: 'shirts' })
    expect(effective(row('a', { categoryId: 'other' }), d)).toEqual({
      categoryId: 'other',
      subcategoryId: '',
    })
    expect(effective(row('a', { categoryId: 'other', subcategoryId: 'x' }), d)).toEqual({
      categoryId: 'other',
      subcategoryId: 'x',
    })
  })
})

describe('pauses and stopping', () => {
  it('backs off and gives up after five tries', () => {
    expect([0, 1, 2, 3, 4, 9].map(pauseSeconds)).toEqual([15, 30, 60, 60, 60, 60])
    expect([4, 5].map(exhausted)).toEqual([false, true])
  })
  it('only capacity limits stop a batch', () => {
    expect(
      (
        [
          'item_limit',
          'byte_limit',
          'global_limit',
          'rate_limited',
          'network',
          'invalid_image',
          null,
        ] as const
      ).map(stopsBatch),
    ).toEqual([true, true, true, false, false, false, false])
  })
})

describe('bookkeeping', () => {
  it('summarizes every state once', () => {
    const rows = [
      row('a', { status: 'done' }),
      row('b', { status: 'failed' }),
      row('c', { skip: true }),
      row('d'),
      row('e', { status: 'paused' }),
      row('f', { status: 'processing' }),
      row('g', { status: 'uploading' }),
      row('h', { skip: true, status: 'done' }),
    ]
    expect(summarize(rows)).toEqual({
      done: 2,
      failed: 1,
      skipped: 1,
      waiting: 1,
      paused: 1,
      processing: 1,
      uploading: 1,
    })
  })
  it('updates one row, retries failures keeping the operation key, and caps the batch', () => {
    const rows = [row('a', { opKey: 'k', status: 'failed', error: 'network', attempts: 3 }), row('b')]
    expect(update(rows, 'b', { name: 'x' })[1]!.name).toBe('x')
    expect(retryFailed(rows)[0]).toMatchObject({ status: 'ready', error: null, attempts: 0, opKey: 'k' })
    expect(room(rows)).toBe(MAX_FILES - 2)
    expect(room(Array.from({ length: 70 }, (_, i) => row(String(i))))).toBe(0)
  })
})
