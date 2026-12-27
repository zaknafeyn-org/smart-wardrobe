import {
  findOpenRestore,
  getCapacity,
  getOutfitsLeft,
  listDictionary,
  listTaxonomy,
  restoreBegin,
  restoreDictionaries,
  restoreFinish,
  restoreGarment,
  restoreOutfit,
  restoreRollback,
  restoreSettings,
  uploadItemImage,
  UploadFailure,
  type RestoreMapEntry,
  type RollbackResult,
} from '@smart-wardrobe/database'
import { NO_OPS, processInWorker } from '@smart-wardrobe/image-processing'
import {
  ArchiveError,
  dictionaryDoc,
  garmentDoc,
  norm,
  openBackupFile,
  outfitDoc,
  planDictionaries,
  planRestore,
  restoreKey,
  shortfall,
  type Backup,
  type BackupArchive,
  type Choice,
  type DictEntry,
  type DictKind,
  type Existing,
  type RestorePlan,
  type Room,
} from '@smart-wardrobe/transfer'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { getClient } from '../../shared/supabase'
import en from '../../locales/en.json'
import { pool } from '../import/rows'

const CONCURRENCY = 3
/** Failures that mean every further attempt would fail the same way right now. */
const STOP = new Set(['item_limit', 'byte_limit', 'global_limit', 'rate_limited', 'outfit_limit'])

export type Phase =
  'idle' | 'opening' | 'review' | 'restoring' | 'interrupted' | 'done' | 'removed' | 'refused'
export interface Progress {
  garments: number
  outfits: number
  failed: number
  /** The first failure code, shown so the member knows why it stopped. */
  reason: string | null
}
export interface RestoreState {
  phase: Phase
  refusal: string | null
  backup: Backup | null
  counts: RestorePlan | null
  entries: DictEntry[]
  choices: Record<string, Choice>
  replaceSettings: boolean
  room: Room | null
  short: ('items' | 'bytes' | 'outfits')[]
  /** Records already made by an earlier, unfinished restore of this backup. */
  resumable: number
  progress: Progress
  removal: RollbackResult | null
  confirmRemoval: boolean
}
const NOTHING: Progress = { garments: 0, outfits: 0, failed: 0, reason: null }
const INITIAL: RestoreState = {
  phase: 'idle',
  refusal: null,
  backup: null,
  counts: null,
  entries: [],
  choices: {},
  replaceSettings: false,
  room: null,
  short: [],
  resumable: 0,
  progress: NOTHING,
  removal: null,
  confirmRemoval: false,
}

const seedName = (k: string) => (en.taxonomy as Record<string, string>)[k] ?? k

async function loadExisting(
  t: (k: string) => string,
): Promise<{ have: Existing; taken: Record<DictKind, Set<string>> }> {
  const c = getClient()
  const [tax, tags, locations, colors] = await Promise.all([
    listTaxonomy(c),
    listDictionary(c, 'tags'),
    listDictionary(c, 'locations'),
    listDictionary(c, 'colors'),
  ])
  const names = (r: { seedKey: string | null; label: string | null }) => [
    ...(r.label ? [r.label] : r.seedKey ? [t(`taxonomy.${r.seedKey}`)] : []),
    ...(r.seedKey ? [seedName(r.seedKey)] : []),
  ]
  const have: Existing = {
    categories: tax.map((x) => ({
      id: x.id,
      seedKey: x.seedKey,
      label: x.label,
      names: names(x),
      children: x.children.map((s) => ({ id: s.id, seedKey: s.seedKey, label: s.label, names: names(s) })),
    })),
    tags,
    locations,
    colors,
  }
  const taken: Record<DictKind, Set<string>> = {
    category: new Set(have.categories.flatMap((x) => x.names.map(norm))),
    subcategory: new Set(have.categories.flatMap((x) => x.children.flatMap((s) => s.names.map(norm)))),
    tag: new Set(tags.map((x) => norm(x.label))),
    location: new Set(locations.map((x) => norm(x.label))),
    color: new Set(colors.map((x) => norm(x.label))),
  }
  return { have, taken }
}

export function useRestore(userId: string, t: (k: string) => string) {
  const qc = useQueryClient()
  const [state, setState] = useState<RestoreState>(INITIAL)
  const archive = useRef<BackupArchive | null>(null)
  const job = useRef<string | null>(null)
  const stateRef = useRef(state)
  /** Failures of the current run, counted synchronously: state is only updated after React renders, which is too late to decide how a run ends. */
  const failed = useRef(0)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  useEffect(() => () => archive.current?.close(), [])

  const choose = useCallback(
    async (f: File) => {
      archive.current?.close()
      archive.current = null
      job.current = null
      setState({ ...INITIAL, phase: 'opening' })
      try {
        const a = await openBackupFile(f)
        archive.current = a
        const c = getClient()
        const { have } = await loadExisting(t)
        const counts = planRestore(a.backup)
        const [cap, outfitsLeft, open] = await Promise.all([
          getCapacity(c),
          getOutfitsLeft(c),
          findOpenRestore(c, a.hash).catch(() => null),
        ])
        const room: Room = { ...cap, outfitsLeft }
        setState({
          ...INITIAL,
          phase: 'review',
          backup: a.backup,
          counts,
          entries: planDictionaries(a.backup, have, seedName),
          room,
          short: open ? [] : shortfall(counts, room),
          resumable: open?.recorded ?? 0,
        })
      } catch (e) {
        setState({ ...INITIAL, phase: 'refused', refusal: e instanceof ArchiveError ? e.code : 'unreadable' })
      }
    },
    [t],
  )

  const setChoice = useCallback(
    (key: string, c: Choice) => setState((p) => ({ ...p, choices: { ...p.choices, [key]: c } })),
    [],
  )
  const setReplaceSettings = useCallback(
    (on: boolean) => setState((p) => ({ ...p, replaceSettings: on })),
    [],
  )

  const bump = (k: 'garments' | 'outfits' | 'failed') =>
    setState((p) => ({ ...p, progress: { ...p.progress, [k]: p.progress[k] + 1 } }))
  const fail = (code: string) => {
    failed.current++
    setState((p) => ({
      ...p,
      progress: { ...p.progress, failed: p.progress.failed + 1, reason: p.progress.reason ?? code },
    }))
  }

  const run = useCallback(async () => {
    const s = stateRef.current
    const a = archive.current
    if (!s.backup || !s.counts || !a) return
    setState((p) => ({ ...p, phase: 'restoring', progress: NOTHING }))
    const c = getClient()
    let stopped: string | null = null
    failed.current = 0
    try {
      const begun = await restoreBegin(c, a.hash)
      job.current = begun.job
      const b = s.backup
      const { taken } = await loadExisting(t)
      await restoreDictionaries(c, begun.job, dictionaryDoc(s.entries, s.choices, taken))
      // what the dictionary step mapped or created, and what an earlier attempt already finished
      const now = await restoreBegin(c, a.hash)
      const done = new Map<string, RestoreMapEntry>(now.map.map((m) => [`${m.kind}:${m.local}`, m]))

      const garments = b.garments.filter((g) => g.assetId !== null && !s.counts!.skipGarments.has(g.id))
      setState((p) => ({
        ...p,
        progress: { ...p.progress, garments: garments.filter((g) => done.has(`garment:${g.id}`)).length },
      }))
      await pool(
        garments.filter((g) => !done.has(`garment:${g.id}`)),
        CONCURRENCY,
        async (g) => {
          if (stopped) return
          try {
            const asset = b.assets.find((x) => x.id === g.assetId)!
            const bytes = await a.asset(asset.id)
            const file = new File([bytes as Uint8Array<ArrayBuffer>], `${asset.id}.webp`, {
              type: 'image/webp',
            })
            const { prepared } = await processInWorker(file, NO_OPS)
            const up = await uploadItemImage(c, {
              operationKey: await restoreKey(begun.job, g.id),
              main: prepared.main.bytes,
              thumb: prepared.thumb.bytes,
              sourceHash: prepared.sourceHash,
              categoryId: done.get(`category:${g.categoryId}`)!.id,
              subcategoryId: null,
              name: g.name,
            })
            await restoreGarment(c, begun.job, g.id, up.itemId, garmentDoc(g))
            bump('garments')
          } catch (e) {
            const code = failureCode(e)
            if (STOP.has(code)) stopped = code
            fail(code)
          }
        },
      )

      const outfits = b.outfits.filter((o) => !s.counts!.skipOutfits.has(o.id))
      setState((p) => ({
        ...p,
        progress: { ...p.progress, outfits: outfits.filter((o) => done.has(`outfit:${o.id}`)).length },
      }))
      if (!stopped) {
        await pool(
          outfits.filter((o) => !done.has(`outfit:${o.id}`)),
          CONCURRENCY,
          async (o) => {
            if (stopped) return
            try {
              await restoreOutfit(c, begun.job, o.id, outfitDoc(o))
              bump('outfits')
            } catch (e) {
              const code = failureCode(e)
              if (STOP.has(code)) stopped = code
              fail(code)
            }
          },
        )
      }
      if (s.replaceSettings && !stopped && failed.current === 0) {
        await restoreSettings(c, begun.job, b.settings)
      }
      if (!stopped && failed.current === 0) {
        await restoreFinish(c, begun.job)
        setState((p) => ({ ...p, phase: 'done' }))
      } else setState((p) => ({ ...p, phase: 'interrupted' }))
    } catch (e) {
      fail(failureCode(e))
      setState((p) => ({ ...p, phase: 'interrupted' }))
    } finally {
      void qc.invalidateQueries()
    }
  }, [qc, t])

  /** Accepts what was restored although some records failed. The job is closed; the failures stay unrestored. */
  const finish = useCallback(async () => {
    if (!job.current) return
    await restoreFinish(getClient(), job.current).catch(() => undefined)
    setState((p) => ({ ...p, phase: 'done' }))
    void qc.invalidateQueries()
  }, [qc])

  const askRemoval = useCallback((on: boolean) => setState((p) => ({ ...p, confirmRemoval: on })), [])
  /** Removes only what this restore created. Confirmed by the member first. */
  const removeRestored = useCallback(async () => {
    const id = job.current ?? (await findOpenRestore(getClient(), archive.current?.hash ?? ''))?.job
    if (!id) return
    try {
      const removal = await restoreRollback(getClient(), id)
      setState((p) => ({ ...p, phase: 'removed', removal, confirmRemoval: false }))
    } catch (e) {
      fail(failureCode(e))
      setState((p) => ({ ...p, confirmRemoval: false }))
    }
    void qc.invalidateQueries()
  }, [qc])

  const reset = useCallback(() => {
    archive.current?.close()
    archive.current = null
    job.current = null
    setState(INITIAL)
  }, [])

  void userId
  return { state, choose, setChoice, setReplaceSettings, run, finish, askRemoval, removeRestored, reset }
}

function failureCode(e: unknown): string {
  if (e instanceof UploadFailure) return e.code
  if (e instanceof ArchiveError) return e.code
  return (e as { code?: string }).code ?? 'request_failed'
}
