import { Button } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { MIB, toMib, type Limits } from './use-admin'

const num = 'min-h-11 w-full rounded-card border border-line bg-surface px-2'

/** Four limits in the units people think in: pieces and megabytes. */
export function LimitsForm({
  value,
  onSave,
  busy,
  testid,
  label,
}: {
  value: Limits
  onSave: (l: Limits) => Promise<boolean>
  busy: boolean
  testid: string
  label: string
}) {
  const { t } = useTranslation()
  const [v, setV] = useState({
    items: String(value.items),
    mib: String(toMib(value.bytes)),
    outfits: String(value.outfits),
    links: String(value.links),
  })
  const valid = [v.items, v.mib, v.outfits, v.links].every(
    (x) => x !== '' && Number.isFinite(Number(x)) && Number(x) >= 0,
  )
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setV((o) => ({ ...o, [k]: e.target.value }))
  return (
    <form
      aria-label={label}
      data-testid={testid}
      className="flex flex-col gap-2"
      onSubmit={(e) => {
        e.preventDefault()
        if (!valid) return
        void onSave({
          items: Math.floor(Number(v.items)),
          bytes: Math.round(Number(v.mib) * MIB),
          outfits: Math.floor(Number(v.outfits)),
          links: Math.floor(Number(v.links)),
        })
      }}
    >
      <div className="grid grid-cols-2 gap-2">
        {(
          [
            ['items', 'admin.limit.items'],
            ['mib', 'admin.limit.mib'],
            ['outfits', 'admin.limit.outfits'],
            ['links', 'admin.limit.links'],
          ] as const
        ).map(([k, key]) => (
          <label key={k} className="flex flex-col gap-1 text-sm">
            <span className="text-muted">{t(key)}</span>
            <input
              type="number"
              min={0}
              className={num}
              value={v[k]}
              onChange={set(k)}
              data-testid={`${testid}-${k}`}
            />
          </label>
        ))}
      </div>
      <div>
        <Button type="submit" disabled={busy || !valid} data-testid={`${testid}-save`}>
          {t('admin.save')}
        </Button>
      </div>
    </form>
  )
}
