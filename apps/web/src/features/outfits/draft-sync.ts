import type { Composition } from '@smart-wardrobe/domain'
import type { DataErrorCode, OutfitMeta } from '@smart-wardrobe/database'

export interface DraftDoc {
  composition: Composition
  meta: OutfitMeta
}
export interface SaveRequest {
  id: string
  /** Unique per attempt, reused when the same attempt is retried. */
  op: string
  expected: number
  doc: DraftDoc
}
/**
 * clean: everything shown is stored. dirty: waiting for the debounce. saving/retrying: a request is out.
 * empty: nothing to save yet (a draft never has zero layers). conflict/deleted: the server refused and the member must choose.
 * rejected: the server refused for a reason retrying cannot fix; the work stays on screen.
 */
export type SyncStatus =
  'clean' | 'dirty' | 'saving' | 'retrying' | 'empty' | 'conflict' | 'deleted' | 'rejected'
export interface SyncState {
  status: SyncStatus
  id: string
  revision: number
  /** Present for `rejected`. */
  code?: DataErrorCode
}
export interface SyncOptions {
  id: string
  revision: number
  save: (r: SaveRequest) => Promise<number>
  onState: (s: SyncState) => void
  newKey: () => string
  /** Wait after the last change before saving, so a gesture or a burst of edits is one save. */
  delay?: number
  /** Waits between retries of a failed request. The same operation is sent each time. */
  retry?: readonly number[]
}

const PERMANENT: readonly string[] = [
  'forbidden',
  'invalid_composition',
  'invalid_reference',
  'archived_garment',
  'outfit_limit',
  'operation_conflict',
  'invalid_selection',
]
const codeOf = (e: unknown): string => (e as { code?: string } | null)?.code ?? ''

/**
 * Keeps one outfit's draft saved. One request at a time; the latest edit is always sent eventually; a response never
 * overwrites newer local edits (they stay dirty and go out next); an out-of-date or deleted draft is never forced.
 */
export class DraftSync {
  private id: string
  private revision: number
  private status: SyncStatus = 'clean'
  private code: DataErrorCode | undefined
  private latest: DraftDoc | null = null
  private sent: DraftDoc | null = null
  private inflight: Promise<void> | null = null
  private timer: ReturnType<typeof setTimeout> | null = null
  private attempt: { op: string; doc: DraftDoc } | null = null
  private failures = 0
  private disposed = false

  constructor(private readonly o: SyncOptions) {
    this.id = o.id
    this.revision = o.revision
  }

  get state(): SyncState {
    return { status: this.status, id: this.id, revision: this.revision, code: this.code }
  }
  /** True while there is anything that is not stored. */
  get pending() {
    return this.latest !== this.sent || this.inflight !== null
  }

  private set(status: SyncStatus, code?: DataErrorCode) {
    this.status = status
    this.code = code
    if (!this.disposed) this.o.onState(this.state)
  }

  /** The document changed. Stops nothing in flight; schedules a save. */
  change(doc: DraftDoc) {
    if (this.status === 'conflict' || this.status === 'deleted') {
      this.latest = doc // kept so the member can still save it as a copy
      return
    }
    this.latest = doc
    if (doc.composition.items.length === 0) {
      this.clearTimer()
      if (!this.inflight) this.set('empty')
      return
    }
    if (this.status === 'rejected') {
      this.failures = 0
      this.status = 'dirty' // a new edit is worth another try
    }
    if (!this.inflight) this.set('dirty')
    this.schedule(this.o.delay ?? 800)
  }

  /** Save now, e.g. when the page is hidden. Resolves when nothing is pending or the server refused. */
  async flush(): Promise<void> {
    this.clearTimer()
    // Bounded: a request that keeps failing is left to the retry timer instead of spinning here.
    for (let i = 0; i < 3 && !this.disposed && this.canSend(); i++) {
      if (this.inflight) await this.inflight
      else await this.run()
      if (this.status === 'retrying') break
    }
  }

  /** After the member chose "reload": adopt the server's revision and treat `doc` as stored. */
  adopt(revision: number, doc: DraftDoc | null) {
    this.clearTimer()
    this.revision = revision
    this.latest = doc
    this.sent = doc
    this.attempt = null
    this.failures = 0
    this.set('clean')
  }

  /**
   * After "save as copy": the same work under a new outfit that has no history. Sent at once. `adapt` may change the work for
   * the copy (e.g. leave out archived garments, which a new outfit may not contain); a copy with nothing left is refused.
   */
  fork(id: string, adapt?: (d: DraftDoc) => DraftDoc): Promise<void> {
    if (adapt && this.latest) this.latest = adapt(this.latest)
    if (this.latest && this.latest.composition.items.length === 0) {
      this.set('rejected', 'archived_garment')
      return Promise.resolve()
    }
    this.id = id
    this.revision = 0
    this.attempt = null
    this.sent = null
    this.failures = 0
    this.clearTimer()
    this.set('dirty')
    return this.flush()
  }

  /** Undo `dispose` when the screen mounts again before the pending flush finished. */
  revive() {
    this.disposed = false
  }

  dispose() {
    this.disposed = true
    this.clearTimer()
  }

  private canSend() {
    const s = this.status
    if (s === 'conflict' || s === 'deleted' || s === 'rejected') return false
    return (
      !!this.latest &&
      this.latest.composition.items.length > 0 &&
      (this.latest !== this.sent || this.inflight !== null)
    )
  }
  private clearTimer() {
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }
  private schedule(ms: number) {
    this.clearTimer()
    if (this.inflight) return // the request in flight sends the newer edit when it finishes
    this.timer = setTimeout(() => {
      this.timer = null
      void this.run()
    }, ms)
  }

  private async run(): Promise<void> {
    if (this.inflight || !this.canSend()) return
    const doc = this.latest!
    // An unchanged retry keeps its operation; any new edit is a new operation.
    if (!this.attempt || this.attempt.doc !== doc) this.attempt = { op: this.o.newKey(), doc }
    const req: SaveRequest = { id: this.id, op: this.attempt.op, expected: this.revision, doc }
    this.set(this.failures > 0 ? 'retrying' : 'saving')
    const done = (async () => {
      try {
        const rev = await this.o.save(req)
        if (this.id !== req.id) return // forked meanwhile: this answer belongs to the old outfit
        this.revision = rev
        this.sent = doc
        this.attempt = null
        this.failures = 0
      } catch (e) {
        if (this.id !== req.id) return
        const code = codeOf(e)
        if (code === 'stale') return void this.set('conflict', 'stale')
        if (code === 'not_found') return void this.set('deleted', 'not_found')
        if (PERMANENT.includes(code)) return void this.set('rejected', code as DataErrorCode)
        this.failures += 1
        const waits = this.o.retry ?? [2000, 5000, 15000]
        const wait = waits[Math.min(this.failures - 1, waits.length - 1)]!
        this.set('retrying')
        this.inflight = null
        if (!this.disposed) this.timer = setTimeout(() => ((this.timer = null), void this.run()), wait)
        return
      }
    })()
    this.inflight = done
    await done
    if (this.inflight === done) this.inflight = null
    if (this.disposed) return
    if (this.status === 'conflict' || this.status === 'deleted' || this.status === 'rejected') return
    if (this.status === 'retrying' && this.timer) return
    if (this.latest !== this.sent) {
      this.set('dirty')
      this.schedule(this.o.delay ?? 800)
    } else this.set('clean')
  }
}
