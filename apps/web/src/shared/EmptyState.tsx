import type { ReactNode } from 'react'

export function EmptyState({ title, body, action }: { title: string; body: string; action?: ReactNode }) {
  return (
    <div className="mx-auto flex max-w-sm flex-col items-center gap-2 px-4 py-16 text-center">
      <h2 className="font-display text-xl">{title}</h2>
      <p className="text-muted">{body}</p>
      {action}
    </div>
  )
}
