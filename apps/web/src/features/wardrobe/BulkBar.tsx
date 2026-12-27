import { Button } from '@smart-wardrobe/ui'
import { useTranslation } from 'react-i18next'
import { displayName, type Category } from '../categories'
import type { DictionaryEntry } from '../dictionaries'
import type { BulkOp } from './use-items'

const sel = 'min-h-11 rounded-card border border-line bg-surface px-3 text-sm'

export function BulkBar({
  count,
  archived,
  categories,
  tags,
  busy,
  onRun,
  onClear,
}: {
  count: number
  archived: boolean
  categories: Category[]
  tags: DictionaryEntry[]
  busy: boolean
  onRun: (op: BulkOp) => void
  onClear: () => void
}) {
  const { t } = useTranslation()
  return (
    <div
      role="toolbar"
      aria-label={t('clothes.bulk.label')}
      data-testid="bulk-bar"
      className="fixed inset-x-0 bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 flex flex-wrap items-center gap-2 border-t border-line bg-surface p-2"
    >
      <span role="status" className="px-2 text-sm">
        {t('clothes.selected', { count })}
      </span>
      {archived ? (
        <Button disabled={busy || count === 0} onClick={() => onRun({ archived: false })}>
          {t('clothes.restore')}
        </Button>
      ) : (
        <>
          <Button disabled={busy || count === 0} onClick={() => onRun({ favorite: true })}>
            {t('clothes.favorite')}
          </Button>
          <Button disabled={busy || count === 0} onClick={() => onRun({ favorite: false })}>
            {t('clothes.unfavorite')}
          </Button>
          <Button disabled={busy || count === 0} onClick={() => onRun({ archived: true })}>
            {t('clothes.archive')}
          </Button>
          <select
            aria-label={t('clothes.bulk.addTag')}
            className={sel}
            disabled={busy || count === 0}
            value=""
            onChange={(e) => e.target.value && onRun({ addTagIds: [e.target.value] })}
          >
            <option value="">{t('clothes.bulk.addTag')}</option>
            {tags.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <select
            aria-label={t('clothes.bulk.removeTag')}
            className={sel}
            disabled={busy || count === 0}
            value=""
            onChange={(e) => e.target.value && onRun({ removeTagIds: [e.target.value] })}
          >
            <option value="">{t('clothes.bulk.removeTag')}</option>
            {tags.map((x) => (
              <option key={x.id} value={x.id}>
                {x.label}
              </option>
            ))}
          </select>
          <select
            aria-label={t('clothes.bulk.moveTo')}
            className={sel}
            disabled={busy || count === 0}
            value=""
            onChange={(e) => {
              if (!e.target.value) return
              const [c, s] = e.target.value.split('|')
              onRun({ categoryId: c!, subcategoryId: s || null })
            }}
          >
            <option value="">{t('clothes.bulk.moveTo')}</option>
            {categories.flatMap((c) => [
              <option key={c.id} value={`${c.id}|`}>
                {displayName(t, c)}
              </option>,
              ...c.children.map((s) => (
                <option key={s.id} value={`${c.id}|${s.id}`}>
                  {displayName(t, c)} › {displayName(t, s)}
                </option>
              )),
            ])}
          </select>
        </>
      )}
      <Button variant="ghost" onClick={onClear}>
        {t('clothes.selectDone')}
      </Button>
    </div>
  )
}
