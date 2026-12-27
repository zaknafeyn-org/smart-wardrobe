import {
  addEntry,
  countAssetsWithSourceHash,
  createCategory,
  createSubcategory,
  ensureTag,
  getCapacity,
  getItem,
  listDictionary,
  listTaxonomy,
  PALETTE,
  updateItem,
  uploadItemImage,
  UploadFailure,
  type Capacity,
  type ItemPatch,
} from '@smart-wardrobe/database'
import { NO_OPS, processInWorker } from '@smart-wardrobe/image-processing'
import {
  ArchiveError,
  errorsCsv,
  needKey,
  normLabel,
  openArchive,
  resolveRow,
  type Archive,
  type Catalog,
  type ErrorLine,
  type Plan,
  type PlanRow,
  type Resolved,
} from '@smart-wardrobe/transfer'
import { useQueryClient } from '@tanstack/react-query'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { getClient } from '../../shared/supabase'
import { buildCatalog } from './catalog'
import { importable, neededNeeds, operationKey, pool, type Decision, type RowState } from './rows'

const CONCURRENCY = 3
/** Failures that mean every further attempt would fail the same way right now. */
const STOP = new Set(['item_limit', 'byte_limit', 'global_limit', 'rate_limited'])
const MIME: Record<string, string> = {
  png: 'image/png',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  avif: 'image/avif',
}

export type Phase = 'idle' | 'opening' | 'review' | 'importing' | 'done' | 'refused'
export interface ImportState {
  phase: Phase
  /** Why the archive was refused as a whole, or why opening failed. */
  refusal: string | null
  plan: Plan | null
  approved: Record<string, boolean>
  decisions: Record<number, Decision>
  inWardrobe: number[]
  capacity: Capacity | null
  rows: Record<number, RowState>
}
const INITIAL: ImportState = {
  phase: 'idle',
  refusal: null,
  plan: null,
  approved: {},
  decisions: {},
  inWardrobe: [],
  capacity: null,
  rows: {},
}

async function loadCatalog(userId: string, t: (k: string) => string): Promise<Catalog> {
  void userId
  const c = getClient()
  const [taxonomy, tags, locations, colors] = await Promise.all([
    listTaxonomy(c),
    listDictionary(c, 'tags'),
    listDictionary(c, 'locations'),
    listDictionary(c, 'colors'),
  ])
  return buildCatalog(taxonomy, tags, locations, colors, PALETTE, t)
}

const saltFor = (f: File): string => {
  const key = `import-salt:${f.name}:${f.size}:${f.lastModified}`
  try {
    const have = sessionStorage.getItem(key)
    if (have) return have
    const fresh = crypto.randomUUID()
    sessionStorage.setItem(key, fresh)
    return fresh
  } catch {
    return crypto.randomUUID()
  }
}
const clearSalt = (f: File) => {
  try {
    sessionStorage.removeItem(`import-salt:${f.name}:${f.size}:${f.lastModified}`)
  } catch {
    /* storage unavailable: nothing to clear */
  }
}

const detailsPatch = (r: PlanRow, res: Resolved): ItemPatch => {
  const m = r.manifest
  const p: ItemPatch = {}
  if (m.seasons.length) p.seasons = m.seasons
  if (m.size) p.size = m.size
  if (m.brand) p.brand = m.brand
  if (m.notes) p.notes = m.notes
  if (m.favorite) p.favorite = true
  if (res.locationId) p.locationId = res.locationId
  if (res.tagIds.length) p.tagIds = res.tagIds
  if (res.colorIds.length) p.colorIds = res.colorIds
  if (res.palette.length) p.palette = res.palette as ItemPatch['palette']
  return p
}

export function useImport(userId: string) {
  const { t } = useTranslation()
  const qc = useQueryClient()
  const [state, setState] = useState<ImportState>(INITIAL)
  const archive = useRef<Archive | null>(null)
  const file = useRef<File | null>(null)
  const salt = useRef('')
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])
  useEffect(() => () => archive.current?.close(), [])

  const patchRow = (row: number, s: RowState) => setState((p) => ({ ...p, rows: { ...p.rows, [row]: s } }))

  const choose = useCallback(
    async (f: File) => {
      archive.current?.close()
      archive.current = null
      file.current = f
      setState({ ...INITIAL, phase: 'opening' })
      try {
        const catalog = await loadCatalog(userId, t)
        const a = await openArchive(f, catalog)
        archive.current = a
        salt.current = saltFor(f)
        const capacity = await getCapacity(getClient()).catch(() => null)
        setState({ ...INITIAL, phase: 'review', plan: a.plan, capacity })
        // Exact duplicates of files already in the wardrobe: asked once per distinct hash, three at a time.
        const hashes = [
          ...new Set(a.plan.rows.flatMap((r) => (r.sourceHash && !r.issues.length ? [r.sourceHash] : []))),
        ]
        const found = new Set<string>()
        await pool(hashes, CONCURRENCY, async (h) => {
          if ((await countAssetsWithSourceHash(getClient(), h).catch(() => 0)) > 0) found.add(h)
        })
        setState((p) => ({
          ...p,
          inWardrobe: a.plan.rows
            .filter((r) => r.sourceHash && found.has(r.sourceHash))
            .map((r) => r.manifest.row),
        }))
      } catch (e) {
        setState({ ...INITIAL, phase: 'refused', refusal: e instanceof ArchiveError ? e.code : 'unreadable' })
      }
    },
    [t, userId],
  )

  const approve = useCallback(
    (key: string, on: boolean) => setState((p) => ({ ...p, approved: { ...p.approved, [key]: on } })),
    [],
  )
  const approveAll = useCallback(
    (on: boolean) =>
      setState((p) => ({
        ...p,
        approved: Object.fromEntries(
          neededNeeds(p.plan!, importable(p.plan!, p.decisions, new Set(p.inWardrobe))).map((n) => [
            n.key,
            on,
          ]),
        ),
      })),
    [],
  )
  const decide = useCallback(
    (row: number, d: Decision) => setState((p) => ({ ...p, decisions: { ...p.decisions, [row]: d } })),
    [],
  )

  /** Creates what the member approved, in dependency order, then returns the refreshed catalog. */
  const createApproved = async (s: ImportState, rows: PlanRow[]): Promise<Catalog> => {
    const c = getClient()
    const wanted = neededNeeds(s.plan!, rows).filter((n) => s.approved[n.key])
    const swallow = async (f: () => Promise<unknown>) => {
      try {
        await f()
      } catch {
        /* a concurrent create of the same name, or a refusal: the re-resolve below tells which */
      }
    }
    for (const n of wanted.filter((x) => x.kind === 'category'))
      await swallow(() => createCategory(c, userId, n.label))
    let cat = await loadCatalog(userId, t)
    const tax = await listTaxonomy(c)
    for (const n of wanted.filter((x) => x.kind === 'subcategory')) {
      const parent = tax.find((x) =>
        cat.categories
          .find((k) => k.id === x.id)
          ?.names.some((nm) => normLabel(nm) === normLabel(n.parent ?? '')),
      )
      if (parent) await swallow(() => createSubcategory(c, userId, parent.id, n.label))
    }
    for (const n of wanted.filter((x) => x.kind === 'tag')) await swallow(() => ensureTag(c, userId, n.label))
    for (const n of wanted.filter((x) => x.kind === 'location'))
      await swallow(() => addEntry(c, 'locations', userId, n.label))
    for (const n of wanted.filter((x) => x.kind === 'color'))
      await swallow(() => addEntry(c, 'colors', userId, n.label))
    cat = await loadCatalog(userId, t)
    void qc.invalidateQueries({ queryKey: ['taxonomy', userId] })
    void qc.invalidateQueries({ queryKey: ['dictionary', userId] })
    return cat
  }

  const importRow = async (r: PlanRow, res: Resolved): Promise<void> => {
    const a = archive.current!
    const m = r.manifest
    patchRow(m.row, { status: 'working' })
    try {
      const bytes = await a.extract(r.entry!)
      const base = (r.entry ?? 'image').split('/').pop() ?? 'image'
      const f = new File([bytes as Uint8Array<ArrayBuffer>], base, { type: MIME[r.format ?? 'png'] })
      const { prepared } = await processInWorker(f, NO_OPS)
      const up = await uploadItemImage(getClient(), {
        operationKey: await operationKey(salt.current, m.row, r.sourceHash ?? ''),
        main: prepared.main.bytes,
        thumb: prepared.thumb.bytes,
        sourceHash: prepared.sourceHash,
        categoryId: res.categoryId!,
        subcategoryId: res.subcategoryId,
        name: m.name || null,
      })
      const patch = detailsPatch(r, res)
      if (Object.keys(patch).length) {
        try {
          const it = await getItem(getClient(), up.itemId)
          if (!it) throw new Error('gone')
          await updateItem(getClient(), up.itemId, it.revision, patch)
        } catch {
          patchRow(m.row, { status: 'failed', code: 'details_failed' })
          return
        }
      }
      patchRow(m.row, { status: 'done' })
    } catch (e) {
      const code =
        e instanceof UploadFailure
          ? e.code
          : e instanceof ArchiveError
            ? 'undecodable'
            : ((e as { code?: string }).code ?? 'upload_failed')
      patchRow(m.row, { status: 'failed', code })
      if (STOP.has(code)) stopped.current = code
    }
  }
  const stopped = useRef<string | null>(null)

  /** Imports every importable row that is not done yet. Failed rows run again with the same operation keys. */
  const run = useCallback(async () => {
    const s = stateRef.current
    if (!s.plan || !archive.current) return
    const rows = importable(s.plan, s.decisions, new Set(s.inWardrobe))
    setState((p) => ({ ...p, phase: 'importing' }))
    stopped.current = null
    const cat = await createApproved(s, rows)
    const todo: { r: PlanRow; res: Resolved }[] = []
    for (const r of rows) {
      if (s.rows[r.manifest.row]?.status === 'done') continue
      const res = resolveRow(r.manifest, cat)
      if (res.errors.length || res.needs.length || !res.categoryId) {
        patchRow(r.manifest.row, {
          status: 'skipped',
          code: res.errors.length ? 'ambiguous_label' : 'declined',
        })
      } else todo.push({ r, res })
    }
    for (const r of s.plan.rows) {
      const dup = r.duplicate ?? (s.inWardrobe.includes(r.manifest.row) ? 'in_wardrobe' : null)
      if (!r.issues.length && dup && !rows.includes(r))
        patchRow(r.manifest.row, { status: 'skipped', code: 'skipped_duplicate' })
    }
    await pool(todo, CONCURRENCY, async ({ r, res }) => {
      if (stopped.current) {
        patchRow(r.manifest.row, { status: 'failed', code: stopped.current })
        return
      }
      await importRow(r, res)
    })
    void qc.invalidateQueries({ queryKey: ['items', userId] })
    void qc.invalidateQueries({ queryKey: ['taxonomy', userId] })
    const capacity = await getCapacity(getClient()).catch(() => null)
    setState((p) => ({ ...p, phase: 'done', capacity }))
    if (Object.values(stateRef.current.rows).every((x) => x.status !== 'failed') && file.current)
      clearSalt(file.current)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [qc, userId, t])

  /** Everything that did not import, with the reason, as the documented errors.csv. */
  const errorLines = useCallback((): ErrorLine[] => {
    const s = stateRef.current
    if (!s.plan) return []
    const lines: ErrorLine[] = s.plan.invalid.map((i) => ({
      row: i.row,
      image: i.image,
      field: i.field,
      code: i.code,
    }))
    for (const r of s.plan.rows) {
      for (const i of r.issues)
        lines.push({ row: r.manifest.row, image: r.manifest.image, field: i.field, code: i.code })
      const st = s.rows[r.manifest.row]
      if (st && (st.status === 'failed' || st.status === 'skipped') && st.code)
        lines.push({ row: r.manifest.row, image: r.manifest.image, field: '', code: st.code })
    }
    return lines.sort((a, b) => a.row - b.row)
  }, [])
  const errorsText = useCallback(() => errorsCsv(errorLines()), [errorLines])

  const reset = useCallback(() => {
    archive.current?.close()
    archive.current = null
    if (file.current) clearSalt(file.current)
    file.current = null
    setState(INITIAL)
  }, [])

  return {
    state,
    choose,
    approve,
    approveAll,
    decide,
    run,
    errorsText,
    errorCount: () => errorLines().length,
    reset,
    needKey,
  }
}
