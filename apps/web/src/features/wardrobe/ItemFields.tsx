import { useTranslation } from 'react-i18next'
import { displayName, type Category } from '../categories'

/** Category and child selects shared by the filter sheet, the edit screen and bulk move. */
export function CategorySelects({
  categories,
  categoryId,
  subcategoryId,
  onChange,
  anyLabel,
  anyChildLabel,
}: {
  categories: Category[]
  categoryId: string
  subcategoryId: string
  onChange: (categoryId: string, subcategoryId: string) => void
  anyLabel?: string
  anyChildLabel?: string
}) {
  const { t } = useTranslation()
  const cat = categories.find((c) => c.id === categoryId)
  return (
    <>
      <label className="flex flex-col gap-1 text-sm">
        {t('clothes.fields.category')}
        <select
          className="min-h-11 rounded-card border border-line bg-surface px-3"
          value={categoryId}
          onChange={(e) => onChange(e.target.value, '')}
        >
          {anyLabel !== undefined ? <option value="">{anyLabel}</option> : null}
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {displayName(t, c)}
            </option>
          ))}
        </select>
      </label>
      {cat && cat.children.length > 0 ? (
        <label className="flex flex-col gap-1 text-sm">
          {t('clothes.fields.child')}
          <select
            className="min-h-11 rounded-card border border-line bg-surface px-3"
            value={subcategoryId}
            onChange={(e) => onChange(categoryId, e.target.value)}
          >
            <option value="">{anyChildLabel ?? t('clothes.fields.noChild')}</option>
            {cat.children.map((c) => (
              <option key={c.id} value={c.id}>
                {displayName(t, c)}
              </option>
            ))}
          </select>
        </label>
      ) : null}
    </>
  )
}

export function CheckGroup<T extends string>({
  legend,
  options,
  value,
  onToggle,
  empty,
}: {
  legend: string
  /** `swatchOnly` hides the label visually; it stays the accessible name and hover tooltip. */
  options: { value: T; label: string; swatch?: string | null; swatchOnly?: boolean; round?: boolean }[]
  value: readonly T[]
  onToggle: (v: T) => void
  empty?: string
}) {
  return (
    <fieldset className="flex flex-col gap-1">
      <legend className="mb-1 text-sm text-muted">{legend}</legend>
      {options.length === 0 && empty ? <p className="text-sm text-muted">{empty}</p> : null}
      <div className="flex flex-wrap gap-2">
        {options.map((o) => (
          <label
            key={o.value}
            title={o.swatchOnly ? o.label : undefined}
            className="inline-flex min-h-11 items-center gap-2 rounded-card border border-line px-3 text-sm"
          >
            <input type="checkbox" checked={value.includes(o.value)} onChange={() => onToggle(o.value)} />
            {o.swatch ? (
              <span
                aria-hidden
                className={`inline-block border border-line ${
                  o.swatchOnly ? `size-5 ${o.round ? 'rounded-full' : 'rounded-sm'}` : 'size-3 rounded-full'
                }`}
                style={{ background: o.swatch }}
              />
            ) : null}
            {o.swatchOnly ? <span className="sr-only">{o.label}</span> : o.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
