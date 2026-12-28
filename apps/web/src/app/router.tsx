import { DeleteAccountScreen, GoodbyePage } from '../features/account'
import { lazy, Suspense } from 'react'
import {
  createRootRoute,
  createRoute,
  createRouter,
  Navigate,
  Outlet,
  useRouterState,
} from '@tanstack/react-router'
import { AuthGate } from '../features/auth'
import { OutfitsScreen } from '../features/outfits'
import { ProfileScreen, useApplyPreferences } from '../features/profile'
import { CategoriesScreen } from '../features/categories'
import { DictionariesScreen } from '../features/dictionaries'
import { SharePage } from '../features/sharing'
import { ReviewScreen, UploadScreen } from '../features/upload'
import { ClothesScreen, ItemEditScreen, isUuid } from '../features/wardrobe'
import { CollectionsScreen } from './CollectionsScreen'
import { TabBar } from './TabBar'

// The public link page is outside the signed-in shell: no auth gate, no tab bar, no account calls.
function Root() {
  const path = useRouterState({ select: (s) => s.location.pathname })
  return path === '/share' || path === '/goodbye' ? <Outlet /> : <Shell />
}
function Shell() {
  return (
    <AuthGate>
      {(auth) => (
        <Applied account={auth.account}>
          <div className="mx-auto min-h-dvh max-w-6xl pb-[calc(3.5rem+env(safe-area-inset-bottom))]">
            <Outlet />
          </div>
          <TabBar />
        </Applied>
      )}
    </AuthGate>
  )
}
import type { ReactNode } from 'react'
import type { ActiveAuth } from '../features/auth'
function Applied({ account, children }: { account: ActiveAuth['account']; children: ReactNode }) {
  useApplyPreferences(account)
  return <>{children}</>
}

const root = createRootRoute({ component: Root })
const sharePublic = createRoute({ getParentRoute: () => root, path: '/share', component: SharePage })
const index = createRoute({
  getParentRoute: () => root,
  path: '/',
  component: () => <Navigate to="/clothes" replace />,
})
const clothes = createRoute({
  getParentRoute: () => root,
  path: '/clothes',
  validateSearch: (s: Record<string, unknown>): { item?: string } =>
    typeof s.item === 'string' && s.item ? { item: s.item } : {},
  component: function ClothesRoute() {
    return <AuthGate>{(auth) => <ClothesScreen auth={auth} />}</AuthGate>
  },
})
const itemEdit = createRoute({
  getParentRoute: () => root,
  path: '/clothes/$itemId/edit',
  component: function ItemEditRoute() {
    return <AuthGate>{(auth) => <ItemEditScreen auth={auth} />}</AuthGate>
  },
})
// The editor (Konva) is the heaviest screen, so it loads only when opened.
const NewOutfit = lazy(() =>
  import('../features/outfits/EditorRoutes').then((m) => ({ default: m.NewOutfit })),
)
const EditOutfit = lazy(() =>
  import('../features/outfits/EditorRoutes').then((m) => ({ default: m.EditOutfit })),
)
// Occasional profile screens load when opened, so their code (zod, CSV parsing) stays out of the start-up script.
const ImportScreen = lazy(() =>
  import('../features/import/ImportScreen').then((m) => ({ default: m.ImportScreen })),
)
const ExportScreen = lazy(() =>
  import('../features/backup/ExportScreen').then((m) => ({ default: m.ExportScreen })),
)
const RestoreScreen = lazy(() =>
  import('../features/restore/RestoreScreen').then((m) => ({ default: m.RestoreScreen })),
)
const AdminScreen = lazy(() =>
  import('../features/admin/AdminScreen').then((m) => ({ default: m.AdminScreen })),
)
const outfitNew = createRoute({
  getParentRoute: () => root,
  path: '/outfits/new',
  component: function OutfitNewRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <NewOutfit auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const outfitEdit = createRoute({
  getParentRoute: () => root,
  path: '/outfits/$id/edit',
  component: function OutfitEditRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <EditOutfit auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const outfits = createRoute({
  getParentRoute: () => root,
  path: '/outfits',
  // Garments to filter by, as ids; anything else in the link is ignored.
  validateSearch: (s: Record<string, unknown>): { garments?: string[] } => {
    // One id or a list. The key is always set so a raw, unvalidated value in the link can never leak through.
    const raw = Array.isArray(s.garments) ? s.garments : typeof s.garments === 'string' ? [s.garments] : []
    const g = raw.filter((x): x is string => typeof x === 'string' && isUuid(x)).slice(0, 10)
    return { garments: g.length ? g : undefined }
  },
  component: function OutfitsRoute() {
    return <AuthGate>{(auth) => <OutfitsScreen auth={auth} />}</AuthGate>
  },
})
const collections = createRoute({
  getParentRoute: () => root,
  path: '/collections',
  component: CollectionsScreen,
})
const profile = createRoute({
  getParentRoute: () => root,
  path: '/profile',
  component: function ProfileRoute() {
    return <AuthGate>{(auth) => <ProfileScreen auth={auth} />}</AuthGate>
  },
})

const upload = createRoute({
  getParentRoute: () => root,
  path: '/clothes/new',
  component: function UploadRoute() {
    return <AuthGate>{(auth) => <UploadScreen auth={auth} />}</AuthGate>
  },
})
const review = createRoute({
  getParentRoute: () => root,
  path: '/clothes/review',
  component: function ReviewRoute() {
    return <AuthGate>{(auth) => <ReviewScreen auth={auth} />}</AuthGate>
  },
})
const categories = createRoute({
  getParentRoute: () => root,
  path: '/profile/categories',
  component: function CategoriesRoute() {
    return <AuthGate>{(auth) => <CategoriesScreen auth={auth} />}</AuthGate>
  },
})
const importRoute = createRoute({
  getParentRoute: () => root,
  path: '/profile/import',
  component: function ImportRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <ImportScreen auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const exportRoute = createRoute({
  getParentRoute: () => root,
  path: '/profile/export',
  component: function ExportRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <ExportScreen auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const restoreRoute = createRoute({
  getParentRoute: () => root,
  path: '/profile/restore',
  component: function RestoreRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <RestoreScreen auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const deleteRoute = createRoute({
  getParentRoute: () => root,
  path: '/profile/delete',
  component: function DeleteRoute() {
    return <AuthGate>{(auth) => <DeleteAccountScreen auth={auth} />}</AuthGate>
  },
})
const goodbye = createRoute({
  getParentRoute: () => root,
  path: '/goodbye',
  component: GoodbyePage,
})
const adminRoute = createRoute({
  getParentRoute: () => root,
  path: '/profile/admin',
  component: function AdminRoute() {
    return (
      <AuthGate>
        {(auth) => (
          <Suspense fallback={null}>
            <AdminScreen auth={auth} />
          </Suspense>
        )}
      </AuthGate>
    )
  },
})
const dictionaries = createRoute({
  getParentRoute: () => root,
  path: '/profile/dictionaries',
  component: function DictionariesRoute() {
    return <AuthGate>{(auth) => <DictionariesScreen auth={auth} />}</AuthGate>
  },
})

export const router = createRouter({
  routeTree: root.addChildren([
    sharePublic,
    index,
    clothes,
    itemEdit,
    outfits,
    outfitNew,
    outfitEdit,
    collections,
    profile,
    upload,
    review,
    categories,
    dictionaries,
    importRoute,
    exportRoute,
    restoreRoute,
    adminRoute,
    deleteRoute,
    goodbye,
  ]),
})
declare module '@tanstack/react-router' {
  interface Register {
    router: typeof router
  }
}
