import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { Pencil, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { errorKey } from '../categories/names'
import { useDictionary, useDictionaryActions } from './use-dictionary'
import type { DictionaryKind } from './use-dictionary'

const field = 'min-h-11 min-w-0 flex-1 rounded-card border border-line bg-surface px-3'

function EntryForm({
  kind,
  initial,
  onSubmit,
  onCancel,
}: {
  kind: DictionaryKind
  initial?: { label: string; hex: string | null }
  onSubmit: (label: string, hex?: string) => Promise<void>
  onCancel?: () => void
}) {
  const { t } = useTranslation()
  const [label, setLabel] = useState(initial?.label ?? '')
  const [hex, setHex] = useState(initial?.hex ?? '')
  const [err, setErr] = useState<string | null>(null)
  const submit = async (e: FormEvent) => {
    e.preventDefault()
    try {
      await onSubmit(label, kind === 'colors' ? hex : undefined)
      if (!onCancel) {
        setLabel('')
        setHex('')
      }
      setErr(null)
    } catch (x) {
      setErr(errorKey('dict', x))
    }
  }
  return (
    <form onSubmit={(e) => void submit(e)} className="flex flex-wrap items-center gap-2">
      <input
        aria-label={`${t(`dict.${kind}`)}: ${t('dict.label')}`}
        className={field}
        value={label}
        maxLength={40}
        onChange={(e) => setLabel(e.target.value)}
      />
      {kind === 'colors' ? (
        <input
          aria-label={t('dict.hex')}
          className={`${field} max-w-36`}
          value={hex}
          maxLength={7}
          placeholder="#RRGGBB"
          onChange={(e) => setHex(e.target.value)}
        />
      ) : null}
      <Button type="submit">{onCancel ? t('dict.save') : t('dict.add')}</Button>
      {onCancel ? <Button onClick={onCancel}>{t('dict.cancel')}</Button> : null}
      {err ? (
        <p role="alert" className="basis-full text-sm text-danger">
          {t(err)}
        </p>
      ) : null}
    </form>
  )
}

function Section({ kind, userId }: { kind: DictionaryKind; userId: string }) {
  const { t } = useTranslation()
  const q = useDictionary(userId, kind)
  const act = useDictionaryActions(userId, kind)
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <section aria-labelledby={`dict-${kind}`} className="flex flex-col gap-2">
      <h2 id={`dict-${kind}`} className="font-display text-lg">
        {t(`dict.${kind}`)}
      </h2>
      <EntryForm kind={kind} onSubmit={act.add} />
      {q.isPending ? (
        <p role="status" className="text-muted">
          {t('common.loading')}
        </p>
      ) : null}
      {q.isError ? <p role="alert">{t('common.error')}</p> : null}
      {q.data?.length === 0 ? <p className="text-sm text-muted">{t('dict.empty')}</p> : null}
      <ul className="flex flex-col gap-1">
        {q.data?.map((e) => (
          <li key={e.id}>
            {editing === e.id ? (
              <EntryForm
                kind={kind}
                initial={e}
                onCancel={() => setEditing(null)}
                onSubmit={async (l, h) => {
                  await act.rename(e.id, l, h)
                  setEditing(null)
                }}
              />
            ) : (
              <div className="flex items-center gap-1">
                {e.hex ? (
                  <span
                    aria-hidden
                    className="size-4 rounded-full border border-line"
                    style={{ background: e.hex }}
                  />
                ) : null}
                <span className="min-w-0 flex-1 truncate">
                  {e.label}
                  {e.hex ? <span className="ml-2 text-xs text-muted">{e.hex}</span> : null}
                </span>
                <button
                  type="button"
                  aria-label={t('dict.rename', { name: e.label })}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center"
                  onClick={() => setEditing(e.id)}
                >
                  <Pencil aria-hidden size={18} />
                </button>
                <button
                  type="button"
                  aria-label={t('dict.delete', { name: e.label })}
                  className="inline-flex min-h-11 min-w-11 items-center justify-center"
                  onClick={() => void act.remove(e.id)}
                >
                  <Trash2 aria-hidden size={18} />
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export function DictionariesScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 p-4">
      <Link to="/profile" className="inline-flex min-h-11 items-center text-sm text-muted underline">
        {t('manage.back')}
      </Link>
      <h1 className="font-display text-2xl">{t('dict.title')}</h1>
      {(['tags', 'locations', 'colors'] as const).map((k) => (
        <Section key={k} kind={k} userId={auth.userId} />
      ))}
    </div>
  )
}
