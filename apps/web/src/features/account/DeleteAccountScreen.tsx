import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { useSignIn, type ActiveAuth } from '../auth'
import { useDeleteAccount, useFreshSignIn } from './use-delete-account'

const field = 'min-h-11 rounded-card border border-line bg-surface px-3'

/** Permanent deletion of the signed-in account, behind a recent sign-in, the typed email and an explicit confirmation. */
export function DeleteAccountScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const email = auth.account.profile?.email ?? ''
  const fresh = useFreshSignIn()
  const signIn = useSignIn()
  const del = useDeleteAccount()
  const [typed, setTyped] = useState('')
  const [sure, setSure] = useState(false)
  const [reauthFailed, setReauthFailed] = useState(false)
  const match = typed.trim().toLowerCase() === email.toLowerCase() && email !== ''

  const reauth = async (f: () => Promise<void>) => {
    setReauthFailed(false)
    try {
      await f()
      await fresh.recheck()
    } catch {
      setReauthFailed(true)
    }
  }
  const onPassword = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    const f = new FormData(e.currentTarget)
    void reauth(() => signIn.password(String(f.get('email')), String(f.get('password'))))
  }
  const reason = del.reason === 'reauth_required' ? 'reauth' : del.reason

  return (
    <section
      className="mx-auto flex max-w-xl flex-col gap-5 p-4"
      aria-labelledby="del-h"
      data-testid="delete-account"
    >
      <Link to="/profile" className="min-h-11 text-sm underline">
        {t('account.back')}
      </Link>
      <h1 id="del-h" className="font-display text-2xl">
        {t('account.delete.title')}
      </h1>
      <p>{t('account.delete.intro')}</p>
      <ul className="list-disc pl-5 text-sm">
        {(['garments', 'outfits', 'links', 'settings', 'access'] as const).map((k) => (
          <li key={k}>{t(`account.delete.removes.${k}`)}</li>
        ))}
      </ul>
      <p className="text-sm text-muted">{t('account.delete.keepCopies')}</p>
      <Link to="/profile/export" className="flex min-h-11 items-center rounded-card border border-line px-3">
        {t('account.delete.exportFirst')}
      </Link>
      {auth.account.membership.role === 'admin' ? (
        <p className="text-sm" data-testid="delete-admin-note">
          {t('account.delete.adminNote')}
        </p>
      ) : null}

      {!fresh.ready ? (
        <p role="status" className="text-muted">
          {t('common.loading')}
        </p>
      ) : !fresh.fresh ? (
        <div className="flex flex-col gap-3 rounded-card border border-line p-3" data-testid="delete-reauth">
          <p>{t('account.delete.reauth')}</p>
          <Button
            variant="primary"
            onClick={() => void reauth(() => signIn.google('/profile/delete', true))}
            data-testid="delete-reauth-google"
          >
            {t('auth.google')}
          </Button>
          {signIn.testLoginEnabled ? (
            <form onSubmit={onPassword} className="flex flex-col gap-2 border-t border-line pt-3">
              <label className="flex flex-col gap-1 text-sm">
                {t('auth.testEmail')}
                <input name="email" type="email" required autoComplete="username" className={field} />
              </label>
              <label className="flex flex-col gap-1 text-sm">
                {t('auth.testPassword')}
                <input
                  name="password"
                  type="password"
                  required
                  autoComplete="current-password"
                  className={field}
                />
              </label>
              <Button type="submit">{t('auth.testSubmit')}</Button>
            </form>
          ) : null}
          {reauthFailed ? <p role="alert">{t('auth.failed')}</p> : null}
        </div>
      ) : (
        <form
          className="flex flex-col gap-3"
          data-testid="delete-form"
          onSubmit={(e) => {
            e.preventDefault()
            if (match && sure) void del.run(typed)
          }}
        >
          <label className="flex flex-col gap-1 text-sm">
            <span>{t('account.delete.typeEmail', { email })}</span>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoComplete="off"
              className={field}
              data-testid="delete-email"
            />
          </label>
          <label className="inline-flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              className="size-5"
              checked={sure}
              onChange={(e) => setSure(e.target.checked)}
              data-testid="delete-sure"
            />
            {t('account.delete.sure')}
          </label>
          {reason ? (
            <p role="alert" data-testid="delete-error" data-reason={reason}>
              {t(`account.delete.error.${reason}`)}
            </p>
          ) : null}
          <Button
            variant="primary"
            type="submit"
            disabled={!match || !sure || del.busy}
            data-testid="delete-go"
          >
            {del.busy ? t('account.delete.working') : t('account.delete.action')}
          </Button>
        </form>
      )}
    </section>
  )
}
