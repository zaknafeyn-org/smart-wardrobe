import { addLayer, emptyComposition } from '@smart-wardrobe/domain'
import { EMPTY_META } from '@smart-wardrobe/database'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DraftSync, type DraftDoc, type SaveRequest, type SyncState } from './draft-sync'

const doc = (n: number): DraftDoc => ({
  composition: Array.from({ length: n }, (_, i) => `g${i}`).reduce(
    (c, id) =>
      addLayer(c, id, { centerX: 0.5, centerY: 0.5, width: 0.4, height: 0.4, rotation: 0, flipX: false }),
    emptyComposition(),
  ),
  meta: EMPTY_META,
})
const err = (code: string) => Object.assign(new Error(code), { code })

function setup(save: (r: SaveRequest) => Promise<number>, revision = 0) {
  const states: SyncState[] = []
  let k = 0
  const sync = new DraftSync({
    id: 'o1',
    revision,
    save,
    onState: (s) => states.push(s),
    newKey: () => `op${++k}`,
    delay: 100,
    retry: [1000, 2000],
  })
  return { sync, states, last: () => states[states.length - 1]!.status }
}

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('DraftSync', () => {
  it('a burst of edits is one save of the last one', async () => {
    const save = vi.fn(async (r: SaveRequest) => r.expected + 1)
    const { sync, last } = setup(save)
    sync.change(doc(1))
    sync.change(doc(2))
    sync.change(doc(3))
    expect(save).not.toHaveBeenCalled()
    expect(last()).toBe('dirty')
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenCalledTimes(1)
    expect(save.mock.calls[0]![0].doc.composition.items).toHaveLength(3)
    expect(save.mock.calls[0]![0]).toMatchObject({ id: 'o1', expected: 0, op: 'op1' })
    expect(last()).toBe('clean')
    expect(sync.state.revision).toBe(1)
  })

  it('never has two requests in flight; an edit during a save goes out next with the new revision', async () => {
    let release!: (n: number) => void
    const calls: SaveRequest[] = []
    const save = vi.fn((r: SaveRequest) => {
      calls.push(r)
      return calls.length === 1
        ? new Promise<number>((res) => (release = res))
        : Promise.resolve(r.expected + 1)
    })
    const { sync, last } = setup(save)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(100)
    expect(last()).toBe('saving')
    sync.change(doc(2))
    await vi.advanceTimersByTimeAsync(500)
    expect(save).toHaveBeenCalledTimes(1) // still waiting for the first answer
    release(1)
    await vi.advanceTimersByTimeAsync(100)
    expect(save).toHaveBeenCalledTimes(2)
    expect(calls[1]).toMatchObject({ expected: 1, op: 'op2' })
    expect(calls[1]!.doc.composition.items).toHaveLength(2)
    expect(last()).toBe('clean')
  })

  it('a slow answer never marks newer edits as stored', async () => {
    let release!: (n: number) => void
    const save = vi.fn((r: SaveRequest) =>
      r.op === 'op1' ? new Promise<number>((res) => (release = res)) : Promise.resolve(r.expected + 1),
    )
    const { sync } = setup(save)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(100)
    sync.change(doc(2))
    release(1)
    await vi.advanceTimersByTimeAsync(0)
    expect(sync.pending).toBe(true)
  })

  it('a failed request is retried with the same operation until it works', async () => {
    let n = 0
    const save = vi.fn(async (r: SaveRequest) => {
      if (++n < 3) throw err('request_failed')
      return r.expected + 1
    })
    const { sync, last } = setup(save)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(100)
    expect(last()).toBe('retrying')
    expect(sync.pending).toBe(true)
    await vi.advanceTimersByTimeAsync(1000)
    expect(last()).toBe('retrying')
    await vi.advanceTimersByTimeAsync(2000)
    expect(save).toHaveBeenCalledTimes(3)
    expect(new Set(save.mock.calls.map((c) => c[0].op))).toEqual(new Set(['op1']))
    expect(last()).toBe('clean')
    expect(sync.state.revision).toBe(1)
  })

  it('an edit between retries is a new operation', async () => {
    let n = 0
    const save = vi.fn(async (r: SaveRequest) => {
      if (++n === 1) throw err('request_failed')
      return r.expected + 1
    })
    const { sync } = setup(save)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(100)
    sync.change(doc(2))
    await vi.advanceTimersByTimeAsync(2000)
    expect(save.mock.calls.map((c) => c[0].op)).toEqual(['op1', 'op2'])
    expect(sync.pending).toBe(false)
  })

  it('an out-of-date revision stops saving and keeps the work for a copy', async () => {
    const save = vi.fn(async () => {
      throw err('stale')
    })
    const { sync, last } = setup(save, 4)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(100)
    expect(last()).toBe('conflict')
    sync.change(doc(2))
    await vi.advanceTimersByTimeAsync(10_000)
    expect(save).toHaveBeenCalledTimes(1) // never forced, never retried in the background
    expect(last()).toBe('conflict')
    const copy = vi.fn(async (r: SaveRequest) => r.expected + 1)
    const s2 = setup(copy, 4)
    s2.sync.change(doc(1))
    s2.sync.adopt(9, doc(2))
    expect(s2.sync.state).toMatchObject({ status: 'clean', revision: 9 })
  })

  it('a deleted outfit is reported, then saved as a copy under a new id', async () => {
    const save = vi.fn(async (r: SaveRequest) => {
      if (r.id === 'o1') throw err('not_found')
      return r.expected + 1
    })
    const { sync, last } = setup(save, 3)
    sync.change(doc(2))
    await vi.advanceTimersByTimeAsync(100)
    expect(last()).toBe('deleted')
    await sync.fork('o2')
    expect(save.mock.calls[1]![0]).toMatchObject({ id: 'o2', expected: 0 })
    expect(save.mock.calls[1]![0].doc.composition.items).toHaveLength(2)
    expect(sync.state).toMatchObject({ status: 'clean', id: 'o2', revision: 1 })
  })

  it('a refusal that retrying cannot fix is not retried, and a new edit tries again', async () => {
    let allow = false
    const save = vi.fn(async (r: SaveRequest) => {
      if (!allow) throw err('archived_garment')
      return r.expected + 1
    })
    const { sync, last } = setup(save)
    sync.change(doc(1))
    await vi.advanceTimersByTimeAsync(5000)
    expect(save).toHaveBeenCalledTimes(1)
    expect(sync.state).toMatchObject({ status: 'rejected', code: 'archived_garment' })
    allow = true
    sync.change(doc(2))
    await vi.advanceTimersByTimeAsync(100)
    expect(last()).toBe('clean')
  })

  it('a copy can leave work out, and a copy with nothing left is refused', async () => {
    const save = vi.fn(async (r: SaveRequest) => r.expected + 1)
    const { sync } = setup(save, 5)
    sync.change(doc(3))
    await vi.advanceTimersByTimeAsync(100)
    save.mockClear()
    await sync.fork('copy', (d) => ({
      ...d,
      composition: { ...d.composition, items: d.composition.items.slice(0, 2) },
    }))
    expect(save.mock.calls[0]![0]).toMatchObject({ id: 'copy', expected: 0 })
    expect(save.mock.calls[0]![0].doc.composition.items).toHaveLength(2)
    save.mockClear()
    await sync.fork('copy2', (d) => ({ ...d, composition: { ...d.composition, items: [] } }))
    expect(save).not.toHaveBeenCalled()
    expect(sync.state).toMatchObject({ status: 'rejected', code: 'archived_garment', id: 'copy' })
  })
  it('an empty composition is never sent', async () => {
    const save = vi.fn(async (r: SaveRequest) => r.expected + 1)
    const { sync, last } = setup(save)
    sync.change(doc(1))
    sync.change(doc(0))
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).not.toHaveBeenCalled()
    expect(last()).toBe('empty')
  })

  it('flush saves immediately and a failing flush does not spin', async () => {
    const save = vi.fn(async () => {
      throw err('request_failed')
    })
    const { sync } = setup(save)
    sync.change(doc(1))
    await sync.flush()
    expect(save.mock.calls.length).toBeLessThanOrEqual(3)
    expect(sync.state.status).toBe('retrying')
    sync.dispose()
  })

  it('after dispose nothing more is sent or reported', async () => {
    const save = vi.fn(async (r: SaveRequest) => r.expected + 1)
    const { sync, states } = setup(save)
    sync.change(doc(1))
    sync.dispose()
    const n = states.length
    await vi.advanceTimersByTimeAsync(1000)
    expect(save).not.toHaveBeenCalled()
    expect(states.length).toBe(n)
  })
})
