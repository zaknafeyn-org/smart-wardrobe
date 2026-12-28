import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { displayName, useTaxonomy } from '../categories'
import { useDictionary } from '../dictionaries'
import { BackgroundChoice } from './BackgroundChoice'
import { useTuning, type CutOps } from './use-tuning'
import { uploadErrorKey } from './errors'
import { effective, MAX_FILES, needsCategory, summarize, type Row } from './review-queue'
import { useReview, useSuggestions } from './use-review'

const control = 'min-h-11 rounded-card border border-line bg-surface px-3 text-sm'

export function ReviewScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const userId = auth.userId
  const tax = useTaxonomy(userId).data ?? []
  const tags = useDictionary(userId, 'tags').data ?? []
  const [categoryId, setCategoryId] = useState('')
  const [subcategoryId, setSubcategoryId] = useState('')
  const defaults = { categoryId, subcategoryId }
  const review = useReview(userId, defaults)
  const [ignored, setIgnored] = useState(false)
  const sum = summarize(review.rows)
  const missing = needsCategory(review.rows, defaults)
  const ready = review.rows.some((r) => r.status === 'ready' && !r.skip)
  const children = tax.find((c) => c.id === categoryId)?.children ?? []

  return (
    <section aria-labelledby="rv-h" className="mx-auto flex max-w-3xl flex-col gap-4 p-4 pb-24">
      <h1 id="rv-h" className="font-display text-2xl">
        {t('upload.review.title')}
      </h1>
      <p className="text-sm text-muted">{t('upload.review.hint', { max: MAX_FILES })}</p>
      <label className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-card border border-line px-4 text-sm">
        {t('upload.review.choose')}
        <input
          type="file"
          multiple
          accept="image/png,image/webp,image/jpeg"
          className="sr-only"
          data-testid="review-files"
          onChange={(e) => {
            const files = [...(e.target.files ?? [])]
            setIgnored(files.length > MAX_FILES - review.rows.length)
            review.addFiles(files)
            e.target.value = ''
          }}
        />
      </label>
      {ignored ? (
        <p className="text-sm text-muted">{t('upload.review.tooMany', { max: MAX_FILES })}</p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <label className="flex flex-col gap-1 text-sm">
          {t('upload.review.batchCategory')}
          <select
            className={control}
            value={categoryId}
            onChange={(e) => (setCategoryId(e.target.value), setSubcategoryId(''))}
          >
            <option value="">{t('upload.review.chooseCategory')}</option>
            {tax.map((c) => (
              <option key={c.id} value={c.id}>
                {displayName(t, c)}
              </option>
            ))}
          </select>
        </label>
        {children.length ? (
          <label className="flex flex-col gap-1 text-sm">
            {t('upload.subcategory')}
            <select
              className={control}
              value={subcategoryId}
              onChange={(e) => setSubcategoryId(e.target.value)}
            >
              <option value="">{t('upload.noSubcategory')}</option>
              {children.map((c) => (
                <option key={c.id} value={c.id}>
                  {displayName(t, c)}
                </option>
              ))}
            </select>
          </label>
        ) : null}
      </div>

      <ul className="flex flex-col gap-3" data-testid="review-rows">
        {review.rows.map((r) => (
          <RowView
            key={r.id}
            row={r}
            userId={userId}
            categoryId={effective(r, defaults).categoryId}
            tax={tax}
            tags={tags}
            onChange={(p) => review.change(r.id, p)}
            onRemove={() => review.remove(r.id)}
            onCutout={(on) => review.setCutout(r.id, on)}
            onEdit={(patch) => review.edit(r.id, patch)}
            file={review.fileOf(r.id)}
            ops={review.opsOf(r.id)}
            locked={review.running}
          />
        ))}
      </ul>

      {review.rows.length ? (
        <div className="flex flex-col gap-2">
          <p role="status" className="text-sm" data-testid="review-summary">
            {t('upload.review.summary', sum)}
          </p>
          {review.countdown !== null ? (
            <p role="status" className="text-sm text-muted" data-testid="review-paused">
              {t('upload.review.paused', { seconds: review.countdown })}
            </p>
          ) : null}
          {review.stopped ? (
            <p role="alert" className="text-sm text-danger">
              {t('upload.review.stopped')} {t(`upload.${uploadErrorKey(review.stopped)}`)}
            </p>
          ) : null}
          {missing.length && ready ? (
            <p className="text-sm text-muted">{t('upload.review.needCategory')}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              variant="primary"
              disabled={review.running || !ready || missing.length > 0}
              onClick={() => void review.start()}
            >
              {review.running ? t('upload.review.uploading') : t('upload.review.start')}
            </Button>
            {sum.failed ? (
              <Button disabled={review.running} onClick={review.retry}>
                {t('upload.review.retryFailed')}
              </Button>
            ) : null}
            <Link
              to="/clothes"
              className="inline-flex min-h-11 items-center rounded-card border border-line px-4 text-sm"
            >
              {sum.done ? t('upload.review.done') : t('upload.backToClothes')}
            </Link>
          </div>
        </div>
      ) : null}
    </section>
  )
}

function RowView({
  row,
  userId,
  categoryId,
  tax,
  tags,
  onChange,
  onRemove,
  onCutout,
  onEdit,
  file,
  ops,
  locked,
}: {
  row: Row
  userId: string
  categoryId: string
  tax: ReturnType<typeof useTaxonomy>['data'] & object
  tags: { id: string; label: string }[]
  onChange: (p: Partial<Row>) => void
  onRemove: () => void
  onCutout: (cutout: boolean) => void
  onEdit: (patch: Partial<CutOps>) => void
  file: File | null
  ops: CutOps
  locked: boolean
}) {
  const { t } = useTranslation()
  // The slider's preview session (one decoded copy of the photo) exists only while this row's panel is open.
  const [adjusting, setAdjusting] = useState(false)
  const tuning = useTuning({
    file: adjusting && (row.status === 'ready' || row.status === 'processing') ? file : null,
    ops,
    tolerance: row.tolerance,
    auto: row.auto,
    background: row.background,
    pictureKey: row.previewUrl,
    apply: onEdit,
  })
  const suggestions = useSuggestions(userId, categoryId).data
  const editable = row.status === 'ready' || row.status === 'failed'
  const own = tax.find((c) => c.id === row.categoryId)
  return (
    <li
      className="flex flex-col gap-2 rounded-card border border-line p-3"
      data-row={row.fileName}
      data-status={row.status}
    >
      <div className="flex items-start gap-3">
        <div className="aspect-[4/5] w-20 shrink-0 overflow-hidden rounded-card bg-line">
          {row.previewUrl ? <img src={row.previewUrl} alt="" className="size-full object-cover" /> : null}
        </div>
        <div className="flex min-w-0 flex-1 flex-col gap-1 text-sm">
          <div className="truncate font-medium">{row.fileName}</div>
          <div role="status" className="text-muted">
            {row.status === 'processing' ? t('upload.review.processing') : null}
            {row.status === 'uploading' ? t('upload.review.uploading') : null}
            {row.status === 'paused' ? t('upload.review.pausedRow') : null}
            {row.status === 'done' ? t('upload.review.rowDone') : null}
          </div>
          {row.status === 'failed' && row.error ? (
            <div role="alert" className="text-danger">
              {t('upload.review.rowFailed')}: {t(`upload.${uploadErrorKey(row.error)}`)}
            </div>
          ) : null}
          {row.duplicate !== 'none' ? (
            <div className="text-muted" data-testid="duplicate">
              {row.duplicate === 'existing'
                ? t('upload.review.duplicateExisting')
                : t('upload.review.duplicateBatch')}
            </div>
          ) : null}
          {row.metadataFailed ? <div className="text-danger">{t('upload.review.metadataFailed')}</div> : null}
          {row.status === 'ready' || row.status === 'processing' ? (
            <BackgroundChoice
              compact
              background={row.background}
              originalUrl={row.originalUrl}
              resultUrl={row.previewUrl}
              busy={row.status === 'processing'}
              onChange={onCutout}
              tuning={adjusting ? tuning : undefined}
            />
          ) : null}
          {(row.status === 'ready' || row.status === 'processing') &&
          (row.background === 'removed' || tuning) ? (
            <Button
              variant="secondary"
              aria-expanded={adjusting}
              data-testid="cutout-adjust"
              onClick={() => setAdjusting((a) => !a)}
            >
              {adjusting ? t('upload.background.adjustDone') : t('upload.background.adjust')} {row.fileName}
            </Button>
          ) : null}
        </div>
        <Button
          variant="ghost"
          disabled={locked && row.status !== 'failed'}
          onClick={onRemove}
          aria-label={`${t('upload.review.remove')} ${row.fileName}`}
        >
          ✕
        </Button>
      </div>
      {editable && row.status === 'ready' ? (
        <div className="flex flex-col gap-2">
          <label className="inline-flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={row.skip}
              onChange={(e) => onChange({ skip: e.target.checked })}
            />
            {t('upload.review.skip')} <span className="sr-only">{row.fileName}</span>
          </label>
          {!row.skip ? (
            <>
              <div className="flex flex-wrap gap-2">
                <input
                  className={`${control} min-w-0 flex-1`}
                  aria-label={`${t('upload.review.name')} ${row.fileName}`}
                  placeholder={t('upload.review.name')}
                  value={row.name}
                  maxLength={80}
                  onChange={(e) => onChange({ name: e.target.value })}
                />
                <select
                  className={control}
                  aria-label={`${t('upload.category')} ${row.fileName}`}
                  value={row.categoryId}
                  onChange={(e) => onChange({ categoryId: e.target.value, subcategoryId: '' })}
                >
                  <option value="">{t('upload.review.sameAsBatch')}</option>
                  {tax.map((c) => (
                    <option key={c.id} value={c.id}>
                      {displayName(t, c)}
                    </option>
                  ))}
                </select>
                {own?.children.length ? (
                  <select
                    className={control}
                    aria-label={`${t('upload.subcategory')} ${row.fileName}`}
                    value={row.subcategoryId}
                    onChange={(e) => onChange({ subcategoryId: e.target.value })}
                  >
                    <option value="">{t('upload.noSubcategory')}</option>
                    {own.children.map((c) => (
                      <option key={c.id} value={c.id}>
                        {displayName(t, c)}
                      </option>
                    ))}
                  </select>
                ) : null}
              </div>
              {suggestions && (suggestions.tagIds.length || suggestions.brands.length) ? (
                <div className="flex flex-col gap-1" data-testid="suggestions">
                  {suggestions.tagIds.length ? (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      role="group"
                      aria-label={t('upload.review.tagSuggestions')}
                    >
                      {suggestions.tagIds.map((id) => (
                        <button
                          key={id}
                          type="button"
                          aria-pressed={row.tagIds.includes(id)}
                          className={`min-h-11 rounded-card border border-line px-3 text-sm ${row.tagIds.includes(id) ? 'bg-fg text-bg' : ''}`}
                          onClick={() =>
                            onChange({
                              tagIds: row.tagIds.includes(id)
                                ? row.tagIds.filter((x) => x !== id)
                                : [...row.tagIds, id],
                            })
                          }
                        >
                          {tags.find((x) => x.id === id)?.label ?? '…'}
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {suggestions.brands.length ? (
                    <div
                      className="flex flex-wrap items-center gap-2"
                      role="group"
                      aria-label={t('upload.review.brandSuggestions')}
                    >
                      {suggestions.brands.map((b) => (
                        <button
                          key={b}
                          type="button"
                          aria-pressed={row.brand === b}
                          className={`min-h-11 rounded-card border border-line px-3 text-sm ${row.brand === b ? 'bg-fg text-bg' : ''}`}
                          onClick={() => onChange({ brand: row.brand === b ? '' : b })}
                        >
                          {b}
                        </button>
                      ))}
                    </div>
                  ) : null}
                </div>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}
    </li>
  )
}
