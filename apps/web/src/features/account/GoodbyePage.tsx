import { useTranslation } from 'react-i18next'

/** Public and static: shown after the account is gone, so no account call is made here. */
export function GoodbyePage() {
  const { t } = useTranslation()
  const pending = new URLSearchParams(window.location.search).has('pending')
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6" data-testid="goodbye">
      <meta name="robots" content="noindex" />
      <h1 className="font-display text-2xl">
        {t(pending ? 'account.goodbye.pendingTitle' : 'account.goodbye.title')}
      </h1>
      <p>{t(pending ? 'account.goodbye.pendingBody' : 'account.goodbye.body')}</p>
      <a href="/" className="min-h-11 underline">
        {t('account.goodbye.home')}
      </a>
    </main>
  )
}
