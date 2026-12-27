import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useRef } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { useRestore } from './use-restore'

const box = 'rounded-card border border-line bg-surface p-3'

export function RestoreScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const r = useRestore(auth.userId, (k) => t(k))
  const { state } = r
  const input = useRef<HTMLInputElement>(null)
  const c = state.counts
  const conflicts = state.entries.filter((e) => e.existing !== null)
  const blocked = state.short.length > 0
  const reason = (code: string) =>
    t(`restore.reason.${code}`, { defaultValue: t('restore.reason.request_failed') })

  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4 p-4" aria-labelledby="restore-h">
      <Link to="/profile" className="text-sm text-muted underline">
        {t('restore.back')}
      </Link>
      <h1 id="restore-h" className="font-display text-2xl">
        {t('restore.title')}
      </h1>
      <p className="text-sm text-muted">{t('restore.intro')}</p>

      {state.phase === 'idle' || state.phase === 'refused' ? (
        <div className={`${box} flex flex-col gap-2`}>
          {state.phase === 'refused' ? (
            <p role="alert" data-testid="restore-refused" className="text-danger">
              {t(`restore.refused.${state.refusal}`, { defaultValue: t('restore.refused.unreadable') })}
            </p>
          ) : null}
          <input
            ref={input}
            data-testid="restore-file"
            type="file"
            accept=".zip,application/zip"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void r.choose(f)
            }}
          />
          <div>
            <Button onClick={() => input.current?.click()}>{t('restore.choose')}</Button>
          </div>
        </div>
      ) : null}

      {state.phase === 'opening' ? (
        <p role="status" data-testid="restore-opening">
          {t('restore.opening')}
        </p>
      ) : null}

      {state.phase === 'review' && c && state.room ? (
        <div className="flex flex-col gap-3" data-testid="restore-review">
          <div className={box} data-testid="restore-summary">
            <p>{t('restore.summary', { garments: c.garments, outfits: c.outfits, archived: c.archived })}</p>
            {c.withoutPicture > 0 ? (
              <p className="text-sm text-muted" data-testid="restore-skipped">
                {t('restore.skipped', { garments: c.withoutPicture, outfits: c.blockedOutfits })}
              </p>
            ) : null}
            <p className="text-sm text-muted">{t('restore.additive')}</p>
            {state.resumable > 0 ? (
              <p className="text-sm" data-testid="restore-resumable">
                {t('restore.resumable', { count: state.resumable })}
              </p>
            ) : null}
          </div>
          {blocked ? (
            <p role="alert" data-testid="restore-short" className={`${box} text-danger`}>
              {t('restore.short', { what: state.short.map((x) => t(`restore.what.${x}`)).join(', ') })}
            </p>
          ) : null}
          {conflicts.length > 0 ? (
            <div className={box} data-testid="restore-conflicts">
              <h2 className="font-display text-lg">{t('restore.conflicts')}</h2>
              <p className="text-sm text-muted">{t('restore.conflictsHint')}</p>
              <ul className="flex flex-col">
                {conflicts.map((e) => {
                  const key = `${e.kind}:${e.local}`
                  const use = (state.choices[key] ?? 'use') === 'use'
                  return (
                    <li key={key} className="flex min-h-11 items-center gap-2">
                      <input
                        id={`rc-${key}`}
                        type="checkbox"
                        checked={use}
                        onChange={(ev) => r.setChoice(key, ev.target.checked ? 'use' : 'rename')}
                        className="size-5"
                      />
                      <label htmlFor={`rc-${key}`}>
                        {t('restore.useExisting', { kind: t(`restore.kind.${e.kind}`), label: e.label })}
                      </label>
                    </li>
                  )
                })}
              </ul>
            </div>
          ) : null}
          <div className={`${box} flex min-h-11 items-center gap-2`}>
            <input
              id="restore-settings"
              data-testid="restore-settings"
              type="checkbox"
              checked={state.replaceSettings}
              onChange={(e) => r.setReplaceSettings(e.target.checked)}
              className="size-5"
            />
            <label htmlFor="restore-settings">{t('restore.replaceSettings')}</label>
          </div>
          <div className="flex gap-2">
            <Button data-testid="restore-start" disabled={blocked} onClick={() => void r.run()}>
              {state.resumable > 0 ? t('restore.resume') : t('restore.start')}
            </Button>
            <Button variant="secondary" onClick={r.reset}>
              {t('restore.cancel')}
            </Button>
          </div>
        </div>
      ) : null}

      {state.phase === 'restoring' ? (
        <p role="status" data-testid="restore-progress" className={box}>
          {t('restore.progress', { garments: state.progress.garments, outfits: state.progress.outfits })}
        </p>
      ) : null}

      {state.phase === 'interrupted' ? (
        <div className={`${box} flex flex-col gap-2`} data-testid="restore-interrupted">
          <p role="alert" className="text-danger">
            {t('restore.interrupted', { garments: state.progress.garments, outfits: state.progress.outfits })}
          </p>
          {state.progress.reason ? <p className="text-sm">{reason(state.progress.reason)}</p> : null}
          {state.confirmRemoval ? (
            <div className="flex flex-col gap-2" data-testid="restore-confirm">
              <p>{t('restore.confirmRemoval')}</p>
              <div className="flex gap-2">
                <Button data-testid="restore-remove-yes" onClick={() => void r.removeRestored()}>
                  {t('restore.removeYes')}
                </Button>
                <Button variant="secondary" onClick={() => r.askRemoval(false)}>
                  {t('restore.cancel')}
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button data-testid="restore-resume" onClick={() => void r.run()}>
                {t('restore.resume')}
              </Button>
              <Button variant="secondary" data-testid="restore-finish" onClick={() => void r.finish()}>
                {t('restore.finishAnyway')}
              </Button>
              <Button variant="secondary" data-testid="restore-remove" onClick={() => r.askRemoval(true)}>
                {t('restore.remove')}
              </Button>
            </div>
          )}
        </div>
      ) : null}

      {state.phase === 'done' ? (
        <div className={`${box} flex flex-col gap-2`} data-testid="restore-done">
          <p>{t('restore.done', { garments: state.progress.garments, outfits: state.progress.outfits })}</p>
          <p className="text-sm text-muted">{t('restore.doneHint')}</p>
          <div className="flex gap-2">
            <Link to="/clothes" className="inline-flex min-h-11 items-center underline">
              {t('restore.openWardrobe')}
            </Link>
          </div>
        </div>
      ) : null}

      {state.phase === 'removed' && state.removal ? (
        <div className={box} data-testid="restore-removed">
          <p>{t('restore.removed', { garments: state.removal.garments, outfits: state.removal.outfits })}</p>
          {state.removal.keptGarments + state.removal.keptDictionary > 0 ? (
            <p className="text-sm text-muted">
              {t('restore.kept', { count: state.removal.keptGarments + state.removal.keptDictionary })}
            </p>
          ) : null}
        </div>
      ) : null}
    </section>
  )
}
