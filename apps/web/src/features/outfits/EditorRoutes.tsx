import { Link, useParams } from '@tanstack/react-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { ActiveAuth } from '../auth'
import { EditorScreen } from './EditorScreen'
import { newStart } from './outfit-load'
import { useStart } from './use-outfits'

/** A new outfit gets its id here, so a retried first save can never create two. */
export function NewOutfit({ auth }: { auth: ActiveAuth }) {
  const [start] = useState(newStart)
  return <EditorScreen auth={auth} start={start} />
}

export function EditOutfit({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const { id } = useParams({ from: '/outfits/$id/edit' })
  const q = useStart(auth.userId, id)
  if (q.isPending && q.fetchStatus !== 'idle') return <p className="p-4 text-muted">{t('outfits.loading')}</p>
  if (q.isError)
    return (
      <p role="alert" className="p-4">
        {t('outfits.loadFailed')}
      </p>
    )
  if (!q.data)
    return (
      <section className="p-4">
        <p>{t('outfits.notFound')}</p>
        <Link to="/outfits" className="inline-flex min-h-11 items-center underline">
          {t('outfits.title')}
        </Link>
      </section>
    )
  // Keyed by id: opening another outfit starts a fresh editor instead of reusing this one's state.
  return <EditorScreen key={q.data.id} auth={auth} start={q.data} />
}
