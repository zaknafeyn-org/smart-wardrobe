import { Button } from '@smart-wardrobe/ui'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSignIn } from './use-auth'

export function SignInScreen() {
  const { t } = useTranslation()
  const signIn = useSignIn()
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const run = async (f: () => Promise<void>) => {
    setBusy(true)
    setFailed(false)
    try {
      await f()
    } catch {
      setFailed(true)
      setBusy(false)
    }
  }
  const onTestLogin = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void run(() => signIn.password(String(f.get('email')), String(f.get('password'))))
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-5 p-6">
      <h1 className="font-display text-3xl">{t('auth.title')}</h1>
      <p className="text-muted">{t('auth.tagline')}</p>
      <Button variant="primary" disabled={busy} onClick={() => void run(signIn.google)}>
        {busy ? t('auth.working') : t('auth.google')}
      </Button>
      {failed ? (
        <p role="alert" className="text-danger">
          {t('auth.failed')}
        </p>
      ) : null}
      {signIn.testLoginEnabled ? (
        <form onSubmit={onTestLogin} className="flex flex-col gap-2 border-t border-line pt-4">
          <label className="flex flex-col gap-1 text-sm">
            {t('auth.testEmail')}
            <input
              name="email"
              type="email"
              required
              autoComplete="username"
              className="min-h-11 rounded-card border border-line bg-surface px-3"
            />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            {t('auth.testPassword')}
            <input
              name="password"
              type="password"
              required
              autoComplete="current-password"
              className="min-h-11 rounded-card border border-line bg-surface px-3"
            />
          </label>
          <Button type="submit" disabled={busy}>
            {t('auth.testSubmit')}
          </Button>
        </form>
      ) : null}
    </main>
  )
}
