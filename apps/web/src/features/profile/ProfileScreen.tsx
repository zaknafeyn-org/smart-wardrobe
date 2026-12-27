import { Button } from '@smart-wardrobe/ui'
import { Link } from '@tanstack/react-router'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { LOCALES } from '../../shared/locale'
import { useSignOut } from '../auth'
import type { ActiveAuth } from '../auth'
import { useSaveNames, useSavePreferences } from './use-preferences'

const field = 'min-h-11 rounded-card border border-line bg-surface px-3'

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1 text-sm">
      <span className="text-muted">{label}</span>
      {children}
    </label>
  )
}

export function ProfileScreen({ auth }: { auth: ActiveAuth }) {
  const { t } = useTranslation()
  const signOut = useSignOut()
  const { settings, profile } = auth.account
  const prefs = useSavePreferences(auth.userId)
  const names = useSaveNames(auth.userId)
  const [first, setFirst] = useState(profile?.firstName ?? '')
  const [last, setLast] = useState(profile?.lastName ?? '')
  if (!settings || !profile) return null

  const status =
    prefs.isPending || names.isPending
      ? t('common.saving')
      : prefs.isError || names.isError
        ? t('common.saveFailed')
        : prefs.isSuccess || names.isSuccess
          ? t('common.saved')
          : ''
  const onNames = (e: FormEvent) => {
    e.preventDefault()
    names.mutate({ firstName: first, lastName: last })
  }

  return (
    <section className="mx-auto flex max-w-xl flex-col gap-6 p-4" aria-labelledby="profile-h">
      <h1 id="profile-h" className="font-display text-2xl">
        {t('profile.title')}
      </h1>
      <p role="status" aria-live="polite" className="min-h-5 text-sm text-muted">
        {status}
      </p>

      <form onSubmit={onNames} className="flex flex-col gap-3" aria-label={t('profile.identity')}>
        <h2 className="font-display text-lg">{t('profile.identity')}</h2>
        <Row label={t('profile.firstName')}>
          <input className={field} value={first} maxLength={80} onChange={(e) => setFirst(e.target.value)} />
        </Row>
        <Row label={t('profile.lastName')}>
          <input className={field} value={last} maxLength={80} onChange={(e) => setLast(e.target.value)} />
        </Row>
        <Row label={t('profile.email')}>
          <input className={`${field} text-muted`} value={profile.email} readOnly />
        </Row>
        <Button type="submit">{t('profile.saveNames')}</Button>
      </form>

      <div className="flex flex-col gap-3">
        <h2 className="font-display text-lg">{t('profile.display')}</h2>
        <Row label={t('profile.language')}>
          <select
            className={field}
            value={settings.locale}
            onChange={(e) => prefs.mutate({ locale: e.target.value as 'en' | 'uk' | 'fr' })}
          >
            {LOCALES.map((l) => (
              <option key={l} value={l}>
                {t(`profile.languages.${l}`)}
              </option>
            ))}
          </select>
        </Row>
        <Row label={t('profile.theme')}>
          <select
            className={field}
            value={settings.theme}
            onChange={(e) => prefs.mutate({ theme: e.target.value as 'system' | 'light' | 'dark' })}
          >
            {(['system', 'light', 'dark'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`profile.themeOptions.${v}`)}
              </option>
            ))}
          </select>
        </Row>
        <label className="flex min-h-11 items-center gap-3 text-sm">
          <input
            type="checkbox"
            className="size-5"
            checked={settings.borders}
            onChange={(e) => prefs.mutate({ borders: e.target.checked })}
          />
          {t('profile.borders')}
        </label>
        <Row label={t('profile.cardMode')}>
          <select
            className={field}
            value={settings.card_mode}
            onChange={(e) =>
              prefs.mutate({ card_mode: e.target.value as 'image' | 'image_name' | 'image_name_category' })
            }
          >
            {(['image', 'image_name', 'image_name_category'] as const).map((v) => (
              <option key={v} value={v}>
                {t(`profile.cardModes.${v}`)}
              </option>
            ))}
          </select>
        </Row>
        <fieldset className="flex flex-col gap-2">
          <legend className="text-sm text-muted">{t('profile.columns')}</legend>
          {(
            [
              ['columns_phone', 'columnsPhone', 2, 4],
              ['columns_tablet', 'columnsTablet', 3, 6],
              ['columns_desktop', 'columnsDesktop', 4, 10],
            ] as const
          ).map(([col, label, min, max]) => (
            <Row key={col} label={t(`profile.${label}`)}>
              <input
                type="number"
                className={field}
                min={min}
                max={max}
                value={settings[col]}
                onChange={(e) => {
                  const n = Number(e.target.value)
                  if (n >= min && n <= max) prefs.mutate({ [col]: n })
                }}
              />
            </Row>
          ))}
        </fieldset>
        <Row label={t('profile.batchSize')}>
          <select
            className={field}
            value={settings.batch_size}
            onChange={(e) => prefs.mutate({ batch_size: Number(e.target.value) })}
          >
            {[25, 50, 100].map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
        </Row>
      </div>
      <nav aria-label={t('profile.organize')} className="flex flex-col gap-2">
        <h2 className="font-display text-lg">{t('profile.organize')}</h2>
        <Link
          to="/profile/categories"
          className="flex min-h-11 items-center rounded-card border border-line px-3"
        >
          {t('profile.manageCategories')}
        </Link>
        <Link
          to="/profile/dictionaries"
          className="flex min-h-11 items-center rounded-card border border-line px-3"
        >
          {t('profile.manageDictionaries')}
        </Link>
        <Link
          to="/profile/import"
          className="flex min-h-11 items-center rounded-card border border-line px-3"
        >
          {t('profile.importGarments')}
        </Link>
        <Link
          to="/profile/export"
          className="flex min-h-11 items-center rounded-card border border-line px-3"
        >
          {t('profile.exportData')}
        </Link>
        {auth.account.membership.role === 'admin' ? (
          <Link
            to="/profile/admin"
            data-testid="admin-link"
            className="flex min-h-11 items-center rounded-card border border-line px-3"
          >
            {t('profile.administration')}
          </Link>
        ) : null}
        <Link
          to="/profile/restore"
          className="flex min-h-11 items-center rounded-card border border-line px-3"
        >
          {t('profile.restoreBackup')}
        </Link>
      </nav>
      <Button onClick={signOut}>{t('auth.signOut')}</Button>
      <Link
        to="/profile/delete"
        data-testid="delete-link"
        className="flex min-h-11 items-center justify-center rounded-card border border-line px-3 text-danger"
      >
        {t('account.delete.link')}
      </Link>
    </section>
  )
}
