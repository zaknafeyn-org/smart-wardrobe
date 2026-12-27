import { Button, Dialog } from '@smart-wardrobe/ui'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { displayName, errorKey } from './names'
import type { Category } from './use-taxonomy'

export type RemoveTarget =
  { kind: 'category'; category: Category } | { kind: 'child'; category: Category; childId: string }

const field = 'min-h-11 rounded-card border border-line bg-surface px-3'

export function RemoveDialog({
  target,
  categories,
  onCancel,
  onConfirm,
}: {
  target: RemoveTarget
  categories: Category[]
  onCancel: () => void
  onConfirm: (dest?: { categoryId: string; subcategoryId: string | null }) => Promise<void>
}) {
  const { t } = useTranslation()
  const child =
    target.kind === 'child' ? target.category.children.find((c) => c.id === target.childId) : undefined
  const name = displayName(t, child ?? target.category)
  const count = child ? child.itemCount : target.category.itemCount
  // A child may stay in its own parent (parent-only placement); a category must go elsewhere.
  const options =
    target.kind === 'category' ? categories.filter((c) => c.id !== target.category.id) : categories
  const [destCat, setDestCat] = useState(target.kind === 'child' ? target.category.id : '')
  const [destChild, setDestChild] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const destParent = categories.find((c) => c.id === destCat)
  const childOptions = (destParent?.children ?? []).filter((c) => c.id !== child?.id)
  const needsDest = count > 0

  const submit = async () => {
    setBusy(true)
    setError(null)
    try {
      await onConfirm(needsDest ? { categoryId: destCat, subcategoryId: destChild || null } : undefined)
    } catch (e) {
      setError(errorKey('manage', e))
      setBusy(false)
    }
  }

  return (
    <Dialog
      open
      onOpenChange={(o) => !o && onCancel()}
      title={t('manage.removeTitle', { name })}
      closeLabel={t('common.close')}
    >
      <div className="mt-3 flex flex-col gap-3">
        <p className="text-muted">
          {needsDest ? t('manage.removePopulated', { count }) : t('manage.removeEmpty')}
        </p>
        {needsDest ? (
          <>
            <label className="flex flex-col gap-1 text-sm">
              {t('manage.destination')}
              <select
                className={field}
                value={destCat}
                onChange={(e) => {
                  setDestCat(e.target.value)
                  setDestChild('')
                }}
              >
                <option value="" disabled />
                {options.map((c) => (
                  <option key={c.id} value={c.id}>
                    {displayName(t, c)}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1 text-sm">
              {t('manage.destinationChild')}
              <select
                className={field}
                value={destChild}
                disabled={!destParent}
                onChange={(e) => setDestChild(e.target.value)}
              >
                <option value="">{t('manage.parentOnly')}</option>
                {childOptions.map((c) => (
                  <option key={c.id} value={c.id}>
                    {displayName(t, c)}
                  </option>
                ))}
              </select>
            </label>
          </>
        ) : null}
        {error ? (
          <p role="alert" className="text-danger">
            {t(error)}
          </p>
        ) : null}
        <div className="flex gap-2">
          <Button variant="primary" disabled={busy || (needsDest && !destCat)} onClick={() => void submit()}>
            {needsDest ? t('manage.confirmMove') : t('manage.confirm')}
          </Button>
          <Button onClick={onCancel}>{t('manage.cancel')}</Button>
        </div>
      </div>
    </Dialog>
  )
}
