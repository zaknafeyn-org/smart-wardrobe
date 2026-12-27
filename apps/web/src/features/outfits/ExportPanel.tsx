import { Button } from '@smart-wardrobe/ui'
import { useTranslation } from 'react-i18next'
import { canShareFile } from './share'
import type { useExport } from './use-export'

const size = (n: number) =>
  n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`

export function ExportPanel({ ex, empty }: { ex: ReturnType<typeof useExport>; empty: boolean }) {
  const { t } = useTranslation()
  const e = (k: string, o: Record<string, string> = {}) => t(`outfits.editor.${k}`, o)
  const s = ex.state
  const busy = s.status === 'preparing'
  return (
    <div role="group" aria-label={e('exportTitle')} className="flex flex-col gap-2" data-testid="export">
      <h2 className="font-display text-lg">{e('exportTitle')}</h2>
      <div className="flex flex-wrap gap-2">
        <Button onClick={() => void ex.prepare('image/png')} disabled={busy || empty}>
          {e('prepPng')}
        </Button>
        <Button onClick={() => void ex.prepare('image/jpeg')} disabled={busy || empty}>
          {e('prepJpeg')}
        </Button>
      </div>
      <p role="status" className="min-h-5 text-sm text-muted">
        {busy ? e('preparing') : null}
        {s.status === 'ready' ? e('ready', { name: s.file.name, size: size(s.file.size) }) : null}
        {s.status === 'error' ? e(s.reason === 'empty' ? 'exportNeedsLayers' : 'exportFailed') : null}
        {ex.outcome === 'shared' ? ` ${e('shared')}` : null}
        {ex.outcome === 'downloaded' ? ` ${e('downloaded')}` : null}
      </p>
      {s.status === 'ready' ? (
        <div className="flex flex-wrap gap-2">
          {canShareFile(s.file) ? (
            <Button variant="primary" onClick={() => void ex.send(s.file)}>
              {e('share')}
            </Button>
          ) : (
            <Button variant="primary" onClick={() => void ex.send(s.file)}>
              {e('download')}
            </Button>
          )}
        </div>
      ) : null}
    </div>
  )
}
