import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { useBackup, type ExportKind } from './use-backup'

const box = 'rounded-card border border-line bg-surface p-3'
const mb = (n: number) => `${Math.max(0.1, n / (1024 * 1024)).toFixed(1)} MB`

export function ExportScreen({ auth }: { auth: ActiveAuth }) {
  void auth
  const { t } = useTranslation()
  const b = useBackup()
  const { state } = b
  const start: Record<ExportKind, () => Promise<void>> = {
    garments: b.garments,
    outfits: b.outfits,
    backup: b.backup,
  }
  return (
    <section className="mx-auto flex max-w-2xl flex-col gap-4 p-4" aria-labelledby="export-h">
      <Link to="/profile" className="text-sm text-muted underline">
        {t('export.back')}
      </Link>
      <h1 id="export-h" className="font-display text-2xl">
        {t('export.title')}
      </h1>
      <p className="text-sm text-muted">{t('export.intro')}</p>
      {state.error ? (
        <p role="alert" data-testid="export-error" className={`${box} text-danger`}>
          {t('export.failed')}
        </p>
      ) : null}
      {(['garments', 'outfits', 'backup'] as const).map((k) => {
        const r = state.results[k]
        return (
          <div key={k} className={`${box} flex flex-col gap-2`} data-testid={`export-${k}`}>
            <h2 className="font-display text-lg">{t(`export.${k}.title`)}</h2>
            <p className="text-sm text-muted">{t(`export.${k}.hint`)}</p>
            <div>
              <Button disabled={state.busy !== null} onClick={() => void start[k]()}>
                {state.busy === k ? t('export.working') : t(`export.${k}.button`)}
              </Button>
            </div>
            {state.busy === k && state.progress ? (
              <p role="status" className="text-sm" data-testid="export-progress">
                {t('export.progress', state.progress)}
              </p>
            ) : null}
            {r ? (
              <div className="flex flex-col gap-1" data-testid={`export-${k}-done`}>
                <ul className="flex flex-col gap-1">
                  {r.files.map((f, i) => (
                    <li key={f.name}>
                      <a
                        href={f.url}
                        download={f.name}
                        data-testid={`export-${k}-file-${i}`}
                        className="inline-flex min-h-11 items-center underline"
                      >
                        {f.name} ({mb(f.bytes)})
                      </a>
                    </li>
                  ))}
                  {r.files.length === 0 ? (
                    <li className="text-sm text-muted">{t('export.nothing')}</li>
                  ) : null}
                </ul>
                {r.skipped > 0 ? (
                  <p className="text-sm text-muted" data-testid={`export-${k}-skipped`}>
                    {t('export.skipped', { count: r.skipped })}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
        )
      })}
    </section>
  )
}
