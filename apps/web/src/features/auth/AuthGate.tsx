import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Button } from '@smart-wardrobe/ui'
import { SignInScreen } from './SignInScreen'
import { useAuthState, useSignOut, type AuthState } from './use-auth'

export type ActiveAuth = Extract<AuthState, { kind: 'active' }>

export function AuthGate({ children }: { children: (auth: ActiveAuth) => ReactNode }) {
  const state = useAuthState()
  const signOut = useSignOut()
  const { t } = useTranslation()
  if (state.kind === 'loading')
    return (
      <p role="status" className="p-6 text-muted">
        {t('common.loading')}
      </p>
    )
  if (state.kind === 'signed-out') return <SignInScreen />
  if (state.kind === 'error')
    return (
      <Notice
        title={t('common.error')}
        action={<Button onClick={state.retry}>{t('common.retry')}</Button>}
        extra={
          <Button variant="ghost" onClick={signOut}>
            {t('auth.signOut')}
          </Button>
        }
      />
    )
  if (state.kind === 'denied')
    return (
      <Notice
        title={t('auth.pendingTitle')}
        body={t('auth.pendingBody')}
        action={<Button onClick={signOut}>{t('auth.signOut')}</Button>}
      />
    )
  if (state.kind === 'suspended')
    return (
      <Notice
        title={t('auth.suspendedTitle')}
        body={t('auth.suspendedBody')}
        action={<Button onClick={signOut}>{t('auth.signOut')}</Button>}
      />
    )
  return <>{children(state)}</>
}

function Notice({
  title,
  body,
  action,
  extra,
}: {
  title: string
  body?: string
  action: ReactNode
  extra?: ReactNode
}) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6" aria-live="assertive">
      <h1 className="font-display text-2xl">{title}</h1>
      {body ? <p className="text-muted">{body}</p> : null}
      <div className="flex gap-2">
        {action}
        {extra}
      </div>
    </main>
  )
}
