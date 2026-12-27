import { Link } from '@tanstack/react-router'
import { LayoutGrid, Shirt, Folder, User, type LucideIcon } from 'lucide-react'
import { useTranslation } from 'react-i18next'

const tabs: { to: '/clothes' | '/outfits' | '/collections' | '/profile'; key: string; Icon: LucideIcon }[] = [
  { to: '/clothes', key: 'nav.clothes', Icon: Shirt },
  { to: '/outfits', key: 'nav.outfits', Icon: LayoutGrid },
  { to: '/collections', key: 'nav.collections', Icon: Folder },
  { to: '/profile', key: 'nav.profile', Icon: User },
]

/** Four labeled bottom tabs, icons above labels, safe-area aware, 44 px+ targets. */
export function TabBar() {
  const { t } = useTranslation()
  return (
    <nav
      data-testid="tabbar"
      aria-label={t('nav.label')}
      className="fixed inset-x-0 bottom-0 border-t border-line bg-bg pb-[env(safe-area-inset-bottom)]"
    >
      <ul className="mx-auto grid max-w-3xl grid-cols-4">
        {tabs.map(({ to, key, Icon }) => (
          <li key={to} className="min-w-0">
            <Link
              to={to}
              className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-0.5 text-[11px] text-muted [&.active]:font-semibold [&.active]:text-fg"
              activeProps={{ className: 'active', 'aria-current': 'page' }}
            >
              <Icon aria-hidden size={22} />
              <span data-tab-label className="max-w-full whitespace-nowrap">
                {t(key)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  )
}
