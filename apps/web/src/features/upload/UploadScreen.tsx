import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { FlipHorizontal2, RotateCcw, RotateCw, Scissors } from 'lucide-react'
import { useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { displayName, useTaxonomy } from '../categories'
import { BackgroundChoice } from './BackgroundChoice'
import { useTuning } from './use-tuning'
import { uploadErrorKey } from './errors'
import { useUpload } from './use-upload'

const field = 'min-h-11 w-full rounded-card border border-line bg-surface px-3'

function Tool({
  label,
  onClick,
  pressed,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  pressed?: boolean
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center rounded-card border border-line disabled:opacity-40 ${pressed ? 'bg-fg text-bg' : 'bg-surface'}`}
    >
      {children}
    </button>
  )
}

export function UploadScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const { state, file, choose, edit, turn, setCutout, smart, smartCut, cancelSmart, submit, reset } =
    useUpload()
  const tuning = useTuning({
    file,
    ops: state.ops,
    tolerance: state.tolerance,
    auto: state.auto,
    background: state.background,
    pictureKey: state.previewUrl,
    apply: edit,
  })
  const tax = useTaxonomy(auth.userId)
  const input = useRef<HTMLInputElement>(null)
  const [categoryId, setCategoryId] = useState('')
  const [subId, setSubId] = useState('')
  const [name, setName] = useState('')
  const [missing, setMissing] = useState(false)
  const cats = tax.data ?? []
  const children = cats.find((c) => c.id === categoryId)?.children ?? []
  const busy = state.status === 'processing' || state.status === 'uploading'

  const onSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (!categoryId) return setMissing(true)
    setMissing(false)
    void submit({ categoryId, subcategoryId: subId || null, name })
  }
  const again = () => {
    reset()
    setName('')
    setSubId('')
  }

  if (state.status === 'done')
    return (
      <section aria-labelledby="up-h" className="mx-auto flex max-w-xl flex-col gap-4 p-4 pb-24">
        <h1 id="up-h" className="font-display text-2xl">
          {t('upload.doneTitle')}
        </h1>
        <p role="status">{t('upload.done')}</p>
        {state.thumbUrl ? (
          <img
            src={state.thumbUrl}
            alt={t('upload.thumbAlt')}
            data-testid="stored-thumb"
            className="max-h-48 w-fit rounded-card border border-line"
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <Button variant="primary" onClick={again}>
            {t('upload.another')}
          </Button>
          <Link
            to="/clothes"
            className="inline-flex min-h-11 items-center rounded-card border border-line px-4"
          >
            {t('upload.backToClothes')}
          </Link>
        </div>
      </section>
    )

  return (
    <section aria-labelledby="up-h" className="mx-auto flex max-w-xl flex-col gap-4 p-4 pb-24">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link to="/clothes" className="inline-flex min-h-11 items-center text-sm text-muted underline">
          {t('upload.backToClothes')}
        </Link>
        <Link to="/clothes/review" className="inline-flex min-h-11 items-center text-sm underline">
          {t('upload.addSeveral')}
        </Link>
      </div>
      <h1 id="up-h" className="font-display text-2xl">
        {t('upload.title')}
      </h1>

      <input
        ref={input}
        type="file"
        accept="image/png,image/webp,image/jpeg"
        hidden
        data-testid="file-input"
        aria-label={t('upload.choose')}
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) choose(f)
          e.target.value = ''
        }}
      />
      <div>
        <Button onClick={() => input.current?.click()} disabled={busy}>
          {state.previewUrl ? t('upload.change') : t('upload.choose')}
        </Button>
      </div>
      <p className="text-sm text-muted">{t('upload.hint')}</p>

      {state.status === 'processing' ? <p role="status">{t('upload.processing')}</p> : null}
      {state.error ? (
        <p role="alert" className="text-danger">
          {t(`upload.${uploadErrorKey(state.error)}`)}
        </p>
      ) : null}

      {state.previewUrl ? (
        <>
          <img
            src={state.previewUrl}
            alt={t('upload.previewAlt')}
            data-testid="preview"
            className="max-h-72 w-fit max-w-full rounded-card border border-line bg-surface object-contain"
          />
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('upload.edit')}>
            <Tool label={t('upload.rotateLeft')} onClick={() => turn(-1)} disabled={busy}>
              <RotateCcw aria-hidden size={18} />
            </Tool>
            <Tool label={t('upload.rotateRight')} onClick={() => turn(1)} disabled={busy}>
              <RotateCw aria-hidden size={18} />
            </Tool>
            <Tool
              label={t('upload.flip')}
              pressed={state.ops.flip}
              onClick={() => edit({ flip: !state.ops.flip })}
              disabled={busy}
            >
              <FlipHorizontal2 aria-hidden size={18} />
            </Tool>
            <Tool
              label={t('upload.trim')}
              pressed={state.ops.trim}
              onClick={() => edit({ trim: !state.ops.trim })}
              disabled={busy || (state.opaque && state.background !== 'removed')}
            >
              <Scissors aria-hidden size={18} />
            </Tool>
          </div>
          <BackgroundChoice
            background={state.background}
            originalUrl={state.originalUrl}
            resultUrl={state.previewUrl}
            busy={busy}
            onChange={setCutout}
            tuning={tuning}
            smart={
              smart.enabled
                ? {
                    state: smart.state,
                    error: smart.error,
                    onStart: () => void smartCut(),
                    onCancel: cancelSmart,
                  }
                : undefined
            }
          />
          {state.opaque && state.background !== 'removed' ? (
            <p
              role="status"
              data-testid="opaque-warning"
              className="rounded-card border border-line p-3 text-sm"
            >
              {t('upload.opaqueWarning')}
            </p>
          ) : null}
          {state.duplicates > 0 ? (
            <p
              role="status"
              data-testid="duplicate-hint"
              className="rounded-card border border-line p-3 text-sm"
            >
              {t('upload.duplicate')}
            </p>
          ) : null}

          <form onSubmit={onSubmit} className="flex flex-col gap-3">
            <label className="flex flex-col gap-1 text-sm">
              {t('upload.category')}
              <select
                className={field}
                value={categoryId}
                onChange={(e) => {
                  setCategoryId(e.target.value)
                  setSubId('')
                }}
                aria-invalid={missing}
              >
                <option value="" disabled>
                  {t('upload.pick')}
                </option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {displayName(t, c)}
                  </option>
                ))}
              </select>
              {missing ? (
                <span role="alert" className="text-danger">
                  {t('upload.categoryRequired')}
                </span>
              ) : null}
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t('upload.subcategory')}
              <select
                className={field}
                value={subId}
                disabled={!categoryId}
                onChange={(e) => setSubId(e.target.value)}
              >
                <option value="">{t('upload.noSubcategory')}</option>
                {children.map((c) => (
                  <option key={c.id} value={c.id}>
                    {displayName(t, c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t('upload.name')}
              <input
                className={field}
                value={name}
                maxLength={120}
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <Button type="submit" variant="primary" disabled={busy}>
              {state.status === 'uploading' ? t('upload.uploading') : t('upload.submit')}
            </Button>
          </form>
        </>
      ) : null}
    </section>
  )
}
