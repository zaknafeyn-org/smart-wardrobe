import { Button } from '@smart-wardrobe/ui'
import { getRouteApi, Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { useTaxonomy } from '../categories'
import { useDictionary } from '../dictionaries'
import { diffPatch, toForm, type EditForm } from './edit-form'
import { CategorySelects, CheckGroup } from './ItemFields'
import { toggleIn } from './filters'
import { paletteSwatches } from './palette-swatches'
import { BackgroundChoice, uploadErrorKey, useTuning } from '../upload'
import { useReplaceImage } from './use-replace-image'
import { PALETTE, SEASONS, isUuid, useImageUrl, useItem, useItemActions, type Item } from './use-items'

const route = getRouteApi('/clothes/$itemId/edit')
const input = 'min-h-11 rounded-card border border-line bg-surface px-3'

export function ItemEditScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const { itemId } = route.useParams()
  const q = useItem(auth.userId, itemId)
  if (isUuid(itemId) && q.isPending)
    return (
      <p role="status" className="p-4 text-muted">
        {t('clothes.loading')}
      </p>
    )
  if (!q.data)
    return (
      <section className="p-4">
        <p>{t('clothes.notFound')}</p>
        <Link to="/clothes" className="mt-3 inline-flex min-h-11 items-center underline">
          {t('clothes.title')}
        </Link>
      </section>
    )
  return <EditForm auth={auth} latest={q.data} refetch={async () => (await q.refetch()).data ?? null} />
}

/** The form is based on the version it opened with. A newer version appearing later never silently changes what a save is checked against. */
function EditForm({
  auth,
  latest,
  refetch,
}: {
  auth: ActiveAuth
  latest: Item
  refetch: () => Promise<Item | null>
}) {
  const { t } = useTranslation()
  const navigate = route.useNavigate()
  const userId = auth.userId
  const taxonomy = useTaxonomy(userId).data ?? []
  const tags = useDictionary(userId, 'tags').data ?? []
  const locations = useDictionary(userId, 'locations').data ?? []
  const colors = useDictionary(userId, 'colors').data ?? []
  const actions = useItemActions(userId)
  const [item, setItem] = useState<Item>(latest)
  const [form, setForm] = useState<EditForm>(() => toForm(latest))
  const [newTag, setNewTag] = useState('')
  const [error, setError] = useState<'stale' | 'generic' | 'required' | null>(null)
  const [saving, setSaving] = useState(false)
  const set = (p: Partial<EditForm>) => setForm((f) => ({ ...f, ...p }))

  const addTag = async () => {
    const label = newTag.trim()
    if (!label) return
    try {
      const tag = await actions.ensureTag(label)
      setForm((f) => (f.tagIds.includes(tag.id) ? f : { ...f, tagIds: [...f.tagIds, tag.id] }))
      setNewTag('')
    } catch {
      setError('generic')
    }
  }
  const save = async () => {
    if (!form.categoryId) return setError('required')
    setSaving(true)
    setError(null)
    try {
      const patch = diffPatch(item, form)
      if (Object.keys(patch).length) await actions.update(item.id, item.revision, patch)
      void navigate({ to: '/clothes' })
    } catch (e) {
      setError((e as { code?: string }).code === 'stale' ? 'stale' : 'generic')
    } finally {
      setSaving(false)
    }
  }
  const field = (label: string, node: React.ReactNode) => (
    <label className="flex flex-col gap-1 text-sm">
      {label}
      {node}
    </label>
  )
  const tagById = (id: string) => tags.find((x) => x.id === id)

  return (
    <section aria-labelledby="edit-h" className="flex flex-col gap-4 p-4 pb-24">
      <h1 id="edit-h" className="font-display text-2xl">
        {t('clothes.editor.title')}
      </h1>
      <ReplaceImage
        userId={userId}
        item={latest}
        onReplaced={async () => {
          // The swap bumps the revision by exactly one and changes no form field: adopt it, so saving after replacing is not "stale".
          const fresh = await refetch()
          if (fresh && fresh.revision === item.revision + 1)
            setItem({ ...item, revision: fresh.revision, thumbKey: fresh.thumbKey, mainKey: fresh.mainKey })
        }}
      />
      {field(
        t('clothes.fields.name'),
        <input
          className={input}
          value={form.name}
          maxLength={80}
          onChange={(e) => set({ name: e.target.value })}
        />,
      )}
      <CategorySelects
        categories={taxonomy}
        categoryId={form.categoryId}
        subcategoryId={form.subcategoryId}
        onChange={(c, s) => set({ categoryId: c, subcategoryId: s })}
      />
      <CheckGroup
        legend={t('clothes.fields.seasons')}
        options={SEASONS.map((s) => ({ value: s, label: t(`clothes.season.${s}`) }))}
        value={form.seasons}
        onToggle={(s) => set({ seasons: toggleIn(form.seasons, s) })}
      />
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-1 text-sm text-muted">{t('clothes.fields.tags')}</legend>
        <div className="flex flex-wrap gap-2">
          {form.tagIds.map((id) => (
            <button
              key={id}
              type="button"
              aria-label={t('clothes.editor.tagRemove', { name: tagById(id)?.label ?? '' })}
              className="min-h-11 rounded-card border border-line px-3 text-sm"
              onClick={() => set({ tagIds: form.tagIds.filter((x) => x !== id) })}
            >
              {tagById(id)?.label ?? '…'} ✕
            </button>
          ))}
        </div>
        <div className="flex gap-2">
          <input
            className={`${input} flex-1`}
            list="tag-suggestions"
            aria-label={t('clothes.editor.tagPlaceholder')}
            placeholder={t('clothes.editor.tagPlaceholder')}
            value={newTag}
            maxLength={40}
            onChange={(e) => setNewTag(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                void addTag()
              }
            }}
          />
          <datalist id="tag-suggestions">
            {tags
              .filter((x) => !form.tagIds.includes(x.id))
              .map((x) => (
                <option key={x.id} value={x.label} />
              ))}
          </datalist>
          <Button onClick={() => void addTag()}>{t('clothes.editor.tagAdd')}</Button>
        </div>
      </fieldset>
      <CheckGroup
        legend={t('clothes.fields.palette')}
        options={PALETTE.map((p) => ({
          value: p,
          label: t(`clothes.palette.${p}`),
          swatch: paletteSwatches[p],
          swatchOnly: true,
          round: p === 'multicolor',
        }))}
        value={form.palette}
        onToggle={(p) => set({ palette: toggleIn(form.palette, p) })}
      />
      <CheckGroup
        legend={t('clothes.fields.customColors')}
        empty={t('clothes.filter.none')}
        options={colors.map((x) => ({ value: x.id, label: x.label, swatch: x.hex }))}
        value={form.colorIds}
        onToggle={(id) => set({ colorIds: toggleIn(form.colorIds, id) })}
      />
      {field(
        t('clothes.fields.size'),
        <input
          className={input}
          value={form.size}
          maxLength={40}
          onChange={(e) => set({ size: e.target.value })}
        />,
      )}
      {field(
        t('clothes.fields.brand'),
        <input
          className={input}
          value={form.brand}
          maxLength={60}
          onChange={(e) => set({ brand: e.target.value })}
        />,
      )}
      {field(
        t('clothes.fields.location'),
        <select
          className={input}
          value={form.locationId}
          onChange={(e) => set({ locationId: e.target.value })}
        >
          <option value="">{t('clothes.fields.noLocation')}</option>
          {locations.map((x) => (
            <option key={x.id} value={x.id}>
              {x.label}
            </option>
          ))}
        </select>,
      )}
      {field(
        t('clothes.fields.notes'),
        <textarea
          className={`${input} py-2`}
          rows={4}
          maxLength={2000}
          value={form.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />,
      )}
      <label className="inline-flex min-h-11 items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={form.favorite}
          onChange={(e) => set({ favorite: e.target.checked })}
        />
        {t('clothes.fields.favorite')}
      </label>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-danger">
          <span>
            {error === 'stale'
              ? t('clothes.editor.errStale')
              : error === 'required'
                ? t('clothes.editor.errRequired')
                : t('clothes.editor.errGeneric')}
          </span>
          {error === 'stale' ? (
            <Button
              onClick={async () => {
                const fresh = await refetch()
                if (!fresh) return void navigate({ to: '/clothes' })
                setItem(fresh)
                setForm(toForm(fresh))
                setError(null)
              }}
            >
              {t('clothes.editor.reload')}
            </Button>
          ) : null}
        </div>
      ) : null}
      <div className="flex gap-2">
        <Button variant="primary" disabled={saving} onClick={() => void save()}>
          {saving ? t('clothes.editor.saving') : t('clothes.editor.save')}
        </Button>
        <Link
          to="/clothes"
          className="inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm"
        >
          {t('clothes.editor.cancel')}
        </Link>
      </div>
    </section>
  )
}

/** Replacing the photo acts at once (it is its own operation, not part of the form) and keeps the item id. */
function ReplaceImage({
  userId,
  item,
  onReplaced,
}: {
  userId: string
  item: Item
  onReplaced: () => Promise<void>
}) {
  const { t } = useTranslation()
  const { state, file, ops, choose, setCutout, edit, submit } = useReplaceImage(userId, item.id, onReplaced)
  const tuning = useTuning({
    file,
    ops,
    tolerance: state.tolerance,
    auto: state.auto,
    background: state.background,
    pictureKey: state.previewUrl,
    apply: edit,
  })
  const current = useImageUrl(item.thumbKey)
  const busy = state.status === 'processing' || state.status === 'uploading'
  return (
    <section aria-labelledby="replace-h" className="flex flex-col gap-2 rounded-card border border-line p-3">
      <h2 id="replace-h" className="text-sm font-medium">
        {t('clothes.editor.replaceTitle')}
      </h2>
      <div className="flex items-start gap-3">
        <div className="aspect-[4/5] w-24 overflow-hidden rounded-card bg-line">
          {current ? (
            <img src={current} alt={t('clothes.editor.currentImage')} className="size-full object-cover" />
          ) : null}
        </div>
        {state.previewUrl ? (
          <div className="aspect-[4/5] w-24 overflow-hidden rounded-card bg-line">
            <img
              src={state.previewUrl}
              alt={t('clothes.editor.replacePreview')}
              className="size-full object-cover"
            />
          </div>
        ) : null}
      </div>
      <BackgroundChoice
        background={state.background}
        originalUrl={state.originalUrl}
        resultUrl={state.previewUrl}
        busy={busy}
        onChange={setCutout}
        tuning={tuning}
      />
      <label className="inline-flex min-h-11 cursor-pointer items-center rounded-card border border-line px-4 text-sm">
        {t('clothes.editor.replaceChoose')}
        <input
          type="file"
          accept="image/png,image/webp,image/jpeg"
          className="sr-only"
          data-testid="replace-file"
          disabled={busy}
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void choose(f)
            e.target.value = ''
          }}
        />
      </label>
      {state.status === 'ready' || state.status === 'uploading' ? (
        <Button variant="primary" disabled={busy} onClick={() => void submit()}>
          {state.status === 'uploading' ? t('clothes.editor.replacing') : t('clothes.editor.replaceSubmit')}
        </Button>
      ) : null}
      {state.status === 'processing' ? (
        <p role="status" className="text-sm text-muted">
          {t('upload.processing')}
        </p>
      ) : null}
      {state.status === 'done' ? (
        <p role="status" className="text-sm">
          {t('clothes.editor.replaced')}
        </p>
      ) : null}
      {state.error ? (
        <p role="alert" className="text-sm text-danger">
          {t(`upload.${uploadErrorKey(state.error)}`)}
        </p>
      ) : null}
    </section>
  )
}
