import { Button, Dialog } from '@smart-wardrobe/ui'
import { useTranslation } from 'react-i18next'
import type { DictionaryEntry } from '../dictionaries'
import type { Category } from '../categories'
import { activeFilterCount, resetFilters, toggleIn } from './filters'
import { CategorySelects, CheckGroup } from './ItemFields'
import { paletteSwatches } from './palette-swatches'
import { PALETTE, SEASONS, type ItemFilters } from './use-items'

export function FilterSheet({
  open,
  onOpenChange,
  filters,
  onChange,
  categories,
  tags,
  locations,
  colors,
}: {
  open: boolean
  onOpenChange: (o: boolean) => void
  filters: ItemFilters
  onChange: (f: ItemFilters) => void
  categories: Category[]
  tags: DictionaryEntry[]
  locations: DictionaryEntry[]
  colors: DictionaryEntry[]
}) {
  const { t } = useTranslation()
  const set = (p: Partial<ItemFilters>) => onChange({ ...filters, ...p })
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={t('clothes.filters')}
      closeLabel={t('common.close')}
    >
      <div className="mt-3 flex flex-col gap-4">
        <CategorySelects
          categories={categories}
          categoryId={filters.categoryId ?? ''}
          subcategoryId={filters.subcategoryId ?? ''}
          anyLabel={t('clothes.filter.anyCategory')}
          anyChildLabel={t('clothes.filter.anyChild')}
          onChange={(c, s) => set({ categoryId: c || null, subcategoryId: s || null })}
        />
        <CheckGroup
          legend={t('clothes.filter.seasons')}
          options={SEASONS.map((s) => ({ value: s, label: t(`clothes.season.${s}`) }))}
          value={filters.seasons}
          onToggle={(s) => set({ seasons: toggleIn(filters.seasons, s) })}
        />
        <CheckGroup
          legend={t('clothes.filter.tags')}
          empty={t('clothes.filter.none')}
          options={tags.map((x) => ({ value: x.id, label: x.label }))}
          value={filters.tagIds}
          onToggle={(id) => set({ tagIds: toggleIn(filters.tagIds, id) })}
        />
        <CheckGroup
          legend={t('clothes.fields.palette')}
          options={PALETTE.map((p) => ({
            value: p,
            label: t(`clothes.palette.${p}`),
            swatch: paletteSwatches[p],
            swatchOnly: true,
            round: p === 'multicolor',
          }))}
          value={filters.palette}
          onToggle={(p) => set({ palette: toggleIn(filters.palette, p) })}
        />
        <CheckGroup
          legend={t('clothes.fields.customColors')}
          empty={t('clothes.filter.none')}
          options={colors.map((x) => ({ value: x.id, label: x.label, swatch: x.hex }))}
          value={filters.colorIds}
          onToggle={(id) => set({ colorIds: toggleIn(filters.colorIds, id) })}
        />
        <label className="flex flex-col gap-1 text-sm">
          {t('clothes.filter.size')}
          <input
            className="min-h-11 rounded-card border border-line bg-surface px-3"
            value={filters.size}
            onChange={(e) => set({ size: e.target.value })}
          />
        </label>
        <CheckGroup
          legend={t('clothes.filter.location')}
          empty={t('clothes.filter.none')}
          options={locations.map((x) => ({ value: x.id, label: x.label }))}
          value={filters.locationIds}
          onToggle={(id) => set({ locationIds: toggleIn(filters.locationIds, id) })}
        />
        <label className="inline-flex min-h-11 items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={filters.favorite}
            onChange={(e) => set({ favorite: e.target.checked })}
          />
          {t('clothes.filter.favoritesOnly')}
        </label>
        <label className="flex flex-col gap-1 text-sm">
          {t('clothes.filter.usage')}
          <select
            className="min-h-11 rounded-card border border-line bg-surface px-3"
            value={filters.usage}
            onChange={(e) => set({ usage: e.target.value as ItemFilters['usage'] })}
          >
            <option value="any">{t('clothes.filter.usageAny')}</option>
            <option value="used">{t('clothes.filter.usageUsed')}</option>
            <option value="unused">{t('clothes.filter.usageUnused')}</option>
          </select>
        </label>
        <div className="flex gap-2">
          <Button
            className="flex-1"
            disabled={activeFilterCount(filters) === 0}
            onClick={() => onChange(resetFilters(filters))}
          >
            {t('clothes.resetFilters')}
          </Button>
          <Button variant="primary" className="flex-1" onClick={() => onOpenChange(false)}>
            {t('clothes.closeFilters')}
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
