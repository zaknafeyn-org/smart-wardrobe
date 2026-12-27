import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { ChevronDown, ChevronUp, Pencil, RotateCcw, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { displayName, errorKey, isNameTaken, moveId } from './names'
import { RemoveDialog, type RemoveTarget } from './RemoveDialog'
import { useTaxonomy, useTaxonomyActions } from './use-taxonomy'
import type { Category } from './use-taxonomy'

const field = 'min-h-11 min-w-0 flex-1 rounded-card border border-line bg-surface px-3'

function IconButton({
  label,
  onClick,
  disabled,
  children,
}: {
  label: string
  onClick: () => void
  disabled?: boolean
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-card disabled:opacity-30"
    >
      {children}
    </button>
  )
}

function NameForm({
  initial,
  label,
  siblings,
  onSubmit,
  onCancel,
}: {
  initial: string
  label: string
  siblings: string[]
  onSubmit: (v: string) => Promise<void>
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const [value, setValue] = useState(initial)
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!value.trim() || value.trim().length > 60) return setErr('manage.errInvalid')
    if (isNameTaken(siblings, value, initial || undefined)) return setErr('manage.errDuplicate')
    try {
      await onSubmit(value)
      setValue(onCancel ? value : '')
      setErr(null)
    } catch (x) {
      setErr(errorKey('manage', x))
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-center gap-2">
      <input
        aria-label={label}
        className={field}
        value={value}
        maxLength={60}
        onChange={(e) => setValue(e.target.value)}
      />
      <Button type="submit">{t('manage.save')}</Button>
      {onCancel ? <Button onClick={onCancel}>{t('manage.cancel')}</Button> : null}
      {err ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {t(err)}
        </p>
      ) : null}
    </form>
  )
}

function Row({
  row,
  name,
  index,
  total,
  onMove,
  onRename,
  onReset,
  onRemove,
}: {
  row: { id: string; label: string | null; seedKey: string | null; itemCount: number }
  name: string
  index: number
  total: number
  onMove: (d: -1 | 1) => void
  onRename: () => void
  onReset: () => void
  onRemove: () => void
}) {
  const { t } = useTranslation()
  return (
    <div className="flex items-center gap-1">
      <span className="min-w-0 flex-1 truncate">
        {name}
        <span className="ml-2 text-xs text-muted">({row.itemCount})</span>
      </span>
      <IconButton label={t('manage.moveUp', { name })} disabled={index === 0} onClick={() => onMove(-1)}>
        <ChevronUp aria-hidden size={18} />
      </IconButton>
      <IconButton
        label={t('manage.moveDown', { name })}
        disabled={index === total - 1}
        onClick={() => onMove(1)}
      >
        <ChevronDown aria-hidden size={18} />
      </IconButton>
      <IconButton label={t('manage.rename', { name })} onClick={onRename}>
        <Pencil aria-hidden size={18} />
      </IconButton>
      {row.seedKey && row.label ? (
        <IconButton label={t('manage.resetName', { name })} onClick={onReset}>
          <RotateCcw aria-hidden size={18} />
        </IconButton>
      ) : null}
      <IconButton label={t('manage.remove', { name })} onClick={onRemove}>
        <Trash2 aria-hidden size={18} />
      </IconButton>
    </div>
  )
}

export function CategoriesScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const q = useTaxonomy(auth.userId)
  const act = useTaxonomyActions(auth.userId)
  const [editing, setEditing] = useState<string | null>(null)
  const [removing, setRemoving] = useState<RemoveTarget | null>(null)
  const [note, setNote] = useState('')
  const [moveErr, setMoveErr] = useState<string | null>(null)

  if (q.isPending)
    return (
      <p role="status" className="p-4 text-muted">
        {t('common.loading')}
      </p>
    )
  if (q.isError)
    return (
      <div className="p-4">
        <p role="alert">{t('common.error')}</p>
        <Button onClick={() => void q.refetch()}>{t('common.retry')}</Button>
      </div>
    )
  const cats = q.data
  const topNames = cats.map((c) => displayName(t, c))

  const guard = async (f: () => Promise<unknown>, announce?: string) => {
    setMoveErr(null)
    try {
      await f()
      if (announce) setNote(announce)
    } catch (e) {
      setMoveErr(errorKey('manage', e))
    }
  }
  const moveCat = (i: number, d: -1 | 1) => {
    const next = moveId(
      cats.map((c) => c.id),
      i,
      d,
    )
    const c = cats[i]
    if (next && c)
      void guard(
        () => act.reorderCategories(next),
        t('manage.moved', { name: displayName(t, c), pos: i + d + 1, total: cats.length }),
      )
  }
  const moveChild = (parent: Category, i: number, d: -1 | 1) => {
    const next = moveId(
      parent.children.map((c) => c.id),
      i,
      d,
    )
    const c = parent.children[i]
    if (next && c)
      void guard(
        () => act.reorderChildren(parent.id, next),
        t('manage.moved', { name: displayName(t, c), pos: i + d + 1, total: parent.children.length }),
      )
  }

  return (
    <section aria-labelledby="manage-h" className="mx-auto flex max-w-xl flex-col gap-4 p-4">
      <Link to="/profile" className="inline-flex min-h-11 items-center text-sm text-muted underline">
        {t('manage.back')}
      </Link>
      <h1 id="manage-h" className="font-display text-2xl">
        {t('manage.title')}
      </h1>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted">
        {note}
      </p>
      {moveErr ? (
        <p role="alert" className="text-danger">
          {t(moveErr)}
        </p>
      ) : null}

      <NameForm
        initial=""
        label={t('manage.newName')}
        siblings={topNames}
        onSubmit={(v) => act.addCategory(v)}
      />

      <ol className="flex flex-col gap-3">
        {cats.map((cat, i) => {
          const name = displayName(t, cat)
          const childNames = cat.children.map((c) => displayName(t, c))
          return (
            <li
              key={cat.id}
              className="rounded-card border border-line p-2"
              data-category={cat.seedKey ?? cat.label}
            >
              {editing === cat.id ? (
                <NameForm
                  initial={name}
                  label={t('manage.name')}
                  siblings={topNames}
                  onCancel={() => setEditing(null)}
                  onSubmit={async (v) => {
                    await act.renameCategory(cat.id, v)
                    setEditing(null)
                  }}
                />
              ) : (
                <Row
                  row={cat}
                  name={name}
                  index={i}
                  total={cats.length}
                  onMove={(d) => moveCat(i, d)}
                  onRename={() => setEditing(cat.id)}
                  onReset={() => void guard(() => act.renameCategory(cat.id, null))}
                  onRemove={() => setRemoving({ kind: 'category', category: cat })}
                />
              )}
              <ol
                aria-label={t('manage.children', { name })}
                className="ml-4 mt-2 flex flex-col gap-1 border-l border-line pl-3"
              >
                {cat.children.length === 0 ? (
                  <li className="text-sm text-muted">{t('manage.noChildren')}</li>
                ) : null}
                {cat.children.map((ch, j) => {
                  const cname = displayName(t, ch)
                  return (
                    <li key={ch.id}>
                      {editing === ch.id ? (
                        <NameForm
                          initial={cname}
                          label={t('manage.name')}
                          siblings={childNames}
                          onCancel={() => setEditing(null)}
                          onSubmit={async (v) => {
                            await act.renameChild(ch.id, v)
                            setEditing(null)
                          }}
                        />
                      ) : (
                        <Row
                          row={ch}
                          name={cname}
                          index={j}
                          total={cat.children.length}
                          onMove={(d) => moveChild(cat, j, d)}
                          onRename={() => setEditing(ch.id)}
                          onReset={() => void guard(() => act.renameChild(ch.id, null))}
                          onRemove={() => setRemoving({ kind: 'child', category: cat, childId: ch.id })}
                        />
                      )}
                    </li>
                  )
                })}
                <li>
                  <NameForm
                    initial=""
                    label={t('manage.newChildName') + ` — ${name}`}
                    siblings={childNames}
                    onSubmit={(v) => act.addChild(cat.id, v)}
                  />
                </li>
              </ol>
            </li>
          )
        })}
      </ol>

      {removing ? (
        <RemoveDialog
          target={removing}
          categories={cats}
          onCancel={() => setRemoving(null)}
          onConfirm={async (dest) => {
            if (removing.kind === 'category') await act.removeCategory(removing.category.id, dest)
            else await act.removeChild(removing.childId, dest)
            setRemoving(null)
          }}
        />
      ) : null}
    </section>
  )
}
