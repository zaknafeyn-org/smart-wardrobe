import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { CHECKER, CutoutControl } from '../upload'
import { importAuto, MAX_SLIDER_TOLERANCE } from './tolerance'
import { estimate, importable, neededNeeds } from './rows'
import { useImport } from './use-import'

const mb = (n: number) => `${Math.max(0.1, n / (1024 * 1024)).toFixed(1)} MB`
const box = 'rounded-card border border-line bg-surface p-3'

export function ImportScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const imp = useImport(auth.userId)
  const { state } = imp
  const input = useRef<HTMLInputElement>(null)
  const plan = state.plan
  const inWardrobe = new Set(state.inWardrobe)
  const rows = plan ? importable(plan, state.decisions, inWardrobe) : []
  const needs = plan ? neededNeeds(plan, rows) : []
  const est = estimate(rows, state.capacity)
  const refused = (code: string) =>
    t(`import.refused.${code}`, { defaultValue: t('import.refused.unreadable') })

  const download = () => {
    const url = URL.createObjectURL(new Blob([imp.errorsText()], { type: 'text/csv;charset=utf-8' }))
    const a = document.createElement('a')
    a.href = url
    a.download = 'errors.csv'
    a.click()
    URL.revokeObjectURL(url)
  }
  const counts = { done: 0, failed: 0, skipped: 0 }
  for (const s of Object.values(state.rows)) {
    if (s.status === 'done') counts.done++
    else if (s.status === 'failed') counts.failed++
    else if (s.status === 'skipped') counts.skipped++
  }
  const dupText = (reason: string) => t(`import.dup.${reason}`)

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4 p-4" aria-labelledby="import-h">
      <Link to="/profile" className="text-sm text-muted underline">
        {t('import.back')}
      </Link>
      <h1 id="import-h" className="font-display text-2xl">
        {t('import.title')}
      </h1>
      <p className="text-sm text-muted">{t('import.intro')}</p>

      {state.phase === 'idle' || state.phase === 'refused' ? (
        <div className="flex flex-col gap-3">
          {state.phase === 'refused' ? (
            <p role="alert" data-testid="import-refused" className={`${box} text-danger`}>
              {refused(state.refusal ?? 'unreadable')}
            </p>
          ) : null}
          <input
            ref={input}
            data-testid="import-file"
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void imp.choose(f)
            }}
          />
          <Button onClick={() => input.current?.click()}>{t('import.choose')}</Button>
        </div>
      ) : null}

      {state.phase === 'opening' ? (
        <p role="status" data-testid="import-opening">
          {t('import.opening')}
        </p>
      ) : null}

      {plan && state.phase === 'review' ? (
        <div className="flex flex-col gap-4" data-testid="import-review">
          <p data-testid="import-summary" className={box}>
            {t('import.summary', {
              ready: rows.length,
              invalid: plan.invalid.length + plan.rows.filter((r) => r.issues.length).length,
              total: plan.rows.length + plan.invalid.length,
            })}
          </p>

          {plan.invalid.length || plan.rows.some((r) => r.issues.length) ? (
            <div className={box} data-testid="import-invalid">
              <h2 className="font-display text-lg">{t('import.invalidTitle')}</h2>
              <ul className="mt-2 flex flex-col gap-1 text-sm">
                {plan.invalid.map((i) => (
                  <li key={`m${i.row}${i.field}`}>
                    {t('import.rowN', { row: i.row })} · {i.field} · {t(`import.issue.${i.code}`)}
                  </li>
                ))}
                {plan.rows.flatMap((r) =>
                  r.issues.map((i) => (
                    <li key={`r${r.manifest.row}${i.field}${i.code}`}>
                      {t('import.rowN', { row: r.manifest.row })} · {i.field} · {t(`import.issue.${i.code}`)}
                    </li>
                  )),
                )}
              </ul>
            </div>
          ) : null}

          {needs.length ? (
            <fieldset className={box} data-testid="import-needs">
              <legend className="px-1 font-display text-lg">{t('import.needsTitle')}</legend>
              <p className="text-sm text-muted">{t('import.needsHint')}</p>
              <ul className="mt-2 flex flex-col gap-1">
                {needs.map((n) => (
                  <li key={n.key}>
                    <label className="flex min-h-11 items-center gap-2">
                      <input
                        type="checkbox"
                        checked={state.approved[n.key] === true}
                        onChange={(e) => imp.approve(n.key, e.target.checked)}
                      />
                      <span>
                        {t(`import.kind.${n.kind}`)}: <strong>{n.label}</strong>
                        {n.parent ? ` (${n.parent})` : ''}
                        <span className="text-muted">
                          {' '}
                          · {t('import.usedBy', { rows: n.rows.join(', ') })}
                        </span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex gap-2">
                <Button onClick={() => imp.approveAll(true)}>{t('import.approveAll')}</Button>
                <Button onClick={() => imp.approveAll(false)}>{t('import.declineAll')}</Button>
              </div>
            </fieldset>
          ) : null}

          {plan.rows.some((r) => r.duplicate || inWardrobe.has(r.manifest.row)) ? (
            <div className={box} data-testid="import-duplicates">
              <h2 className="font-display text-lg">{t('import.dupTitle')}</h2>
              <ul className="mt-2 flex flex-col gap-2">
                {plan.rows
                  .filter((r) => !r.issues.length && (r.duplicate || inWardrobe.has(r.manifest.row)))
                  .map((r) => (
                    <li key={r.manifest.row} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1">
                        {t('import.rowN', { row: r.manifest.row })} · {r.manifest.name || r.manifest.image} ·{' '}
                        {dupText(r.duplicate ?? 'in_wardrobe')}
                      </span>
                      <select
                        aria-label={t('import.dupChoice', { row: r.manifest.row })}
                        data-testid={`import-dup-${r.manifest.row}`}
                        className="min-h-11 rounded-card border border-line bg-surface px-2"
                        value={state.decisions[r.manifest.row] ?? 'skip'}
                        onChange={(e) => imp.decide(r.manifest.row, e.target.value as 'skip' | 'keep')}
                      >
                        <option value="skip">{t('import.skip')}</option>
                        <option value="keep">{t('import.keep')}</option>
                      </select>
                    </li>
                  ))}
              </ul>
            </div>
          ) : null}

          {plan.warnings.length ? (
            <ul className={`${box} text-sm`} data-testid="import-warnings">
              {plan.warnings.map((w) => (
                <li key={`${w.code}${w.detail}`}>
                  {t(`import.warn.${w.code}`)}: {w.detail}
                </li>
              ))}
            </ul>
          ) : null}

          <div className={`${box} flex flex-col gap-2`} data-testid="import-background">
            <h2 className="text-sm font-medium">{t('import.background.title')}</h2>
            <p className="text-sm text-muted">{t('import.background.explain')}</p>
            <label className="flex min-h-11 items-center gap-2 text-sm">
              <input
                type="checkbox"
                data-testid="import-remove-backgrounds"
                checked={state.removeBackgrounds}
                onChange={(e) => imp.setRemoveBackgrounds(e.target.checked)}
              />
              {t('import.background.switch')}
            </label>
            {state.removeBackgrounds &&
            (state.tolerance !== undefined || state.samples.some((s) => s.background === 'removed')) ? (
              <CutoutControl
                compact
                tuning={{
                  tolerance: state.tolerance ?? importAuto(state.samples),
                  max: MAX_SLIDER_TOLERANCE,
                  auto: importAuto(state.samples),
                  enclosed: state.enclosed,
                  liveUrl: null,
                  busy: false,
                  onWarm: () => undefined,
                  onMove: (v) => imp.tune(v, state.enclosed),
                  onCommit: () => undefined,
                  onEnclosed: (on) => imp.tune(state.tolerance, on),
                  onReset: () => imp.tune(undefined, state.enclosed),
                }}
              />
            ) : null}
            {state.samples.length ? (
              <ul className="flex flex-wrap gap-3" data-testid="import-samples">
                {state.samples.map((s) => (
                  <li
                    key={s.row}
                    data-testid={`import-sample-${s.row}`}
                    data-background={s.background}
                    className="flex flex-col gap-1 text-xs"
                  >
                    {s.background === 'removed' && s.originalUrl && s.resultUrl ? (
                      <div className="flex gap-2">
                        <img
                          src={s.originalUrl}
                          alt={t('upload.background.originalAlt')}
                          className="w-20 rounded-card border border-line object-contain"
                        />
                        <img
                          src={s.resultUrl}
                          alt={t('upload.background.resultAlt')}
                          className={`w-20 rounded-card border border-line object-contain ${CHECKER}`}
                        />
                      </div>
                    ) : null}
                    <span className="text-muted">
                      {s.name}:{' '}
                      {s.background === 'removed'
                        ? t('import.background.sampleRemoved')
                        : s.background === 'transparent'
                          ? t('import.background.sampleTransparent')
                          : t('import.background.sampleUnavailable')}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>

          <div className={box} data-testid="import-quota">
            <p>{t('import.estimate', { items: est.items, size: mb(est.bytes) })}</p>
            {state.capacity ? (
              <p className="text-sm text-muted">
                {t('import.left', { items: state.capacity.itemsLeft, size: mb(state.capacity.bytesLeft) })}
              </p>
            ) : null}
            {est.overItems || est.overBytes ? (
              <p role="alert" className="text-sm text-danger">
                {t('import.overQuota')}
              </p>
            ) : null}
          </div>

          <div className="flex gap-2">
            <Button data-testid="import-start" disabled={rows.length === 0} onClick={() => void imp.run()}>
              {t('import.start', { count: rows.length })}
            </Button>
            <Button onClick={imp.reset}>{t('import.cancel')}</Button>
          </div>
        </div>
      ) : null}

      {plan && (state.phase === 'importing' || state.phase === 'done') ? (
        <div className="flex flex-col gap-3" data-testid="import-progress">
          <p role="status" data-testid="import-result" className={box}>
            {state.phase === 'importing'
              ? t('import.working', { done: counts.done })
              : t('import.result', { done: counts.done, failed: counts.failed, skipped: counts.skipped })}
          </p>
          <ul className="flex flex-col gap-1 text-sm">
            {plan.rows.map((r) => {
              const s = state.rows[r.manifest.row]
              const status = r.issues.length ? 'invalid' : (s?.status ?? 'pending')
              return (
                <li
                  key={r.manifest.row}
                  data-testid={`import-row-${r.manifest.row}`}
                  data-status={status}
                  className="flex justify-between gap-2"
                >
                  <span>
                    {t('import.rowN', { row: r.manifest.row })} · {r.manifest.name || r.manifest.image}
                  </span>
                  <span className="text-muted">
                    {t(`import.status.${status}`)}
                    {s?.background === 'removed'
                      ? ` · ${t('import.background.rowRemoved')}`
                      : s?.background === 'unavailable'
                        ? ` · ${t('import.background.rowUnavailable')}`
                        : ''}
                    {s?.code
                      ? ` · ${t(`import.outcome.${s.code}`, { defaultValue: t('import.outcome.upload_failed') })}`
                      : ''}
                  </span>
                </li>
              )
            })}
          </ul>
          {state.phase === 'done' ? (
            <div className="flex flex-wrap gap-2">
              {counts.failed > 0 ? (
                <Button data-testid="import-retry" onClick={() => void imp.run()}>
                  {t('import.retry', { count: counts.failed })}
                </Button>
              ) : null}
              {imp.errorCount() > 0 ? (
                <Button data-testid="import-errors" onClick={download}>
                  {t('import.downloadErrors')}
                </Button>
              ) : null}
              <Link
                to="/clothes"
                className="inline-flex min-h-11 items-center rounded-card border border-line px-3"
              >
                {t('import.viewClothes')}
              </Link>
              <Button onClick={imp.reset}>{t('import.another')}</Button>
            </div>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
