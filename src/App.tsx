import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { AuthProvider, useAuth } from './auth/AuthProvider.tsx'
import { AppHeader } from './components/AppHeader.tsx'
import { PasswordChangeModal } from './components/PasswordChangeModal.tsx'
import { Toasts } from './components/Toasts.tsx'
import { useNotifications } from './lib/notifications.ts'
import { localDb } from './lib/offlineDb.ts'
import { resolveRoute, routeToHash, type AppRoute } from './lib/routes.ts'
import { supabaseConfigError } from './lib/supabase.ts'
import { startSync } from './lib/sync.ts'
import { FieldApp } from './screens/FieldApp.tsx'
import { LoginScreen } from './screens/LoginScreen.tsx'
import type { Profile } from './types/profile.ts'

const OfficeBoard = lazy(() => import('./screens/OfficeBoard.tsx').then((m) => ({ default: m.OfficeBoard })))
const OfficeSiteDetail = lazy(() => import('./screens/OfficeSiteDetail.tsx').then((m) => ({ default: m.OfficeSiteDetail })))
const UserAdminScreen = lazy(() => import('./screens/UserAdminScreen.tsx').then((m) => ({ default: m.UserAdminScreen })))

function Center({ text }: { text: string }) {
  return <div className="flex flex-1 items-center justify-center text-sm font-extrabold text-slate-500">{text}</div>
}

function AppGate() {
  const { profile, loading } = useAuth()
  // 오프라인이라 지금 바꿀 수 없을 때만 '나중에'로 넘길 수 있다
  const [postponed, setPostponed] = useState(false)
  if (loading) return <Center text="세션 확인 중..." />
  if (!profile) return <LoginScreen />
  return (
    <>
      <SignedIn key={profile.id} profile={profile} />
      {profile.mustChangePassword && !postponed ? <PasswordChangeModal forced onClose={() => setPostponed(true)} /> : null}
    </>
  )
}

function SignedIn({ profile }: { profile: Profile }) {
  const { logout } = useAuth()
  const [route, setRoute] = useState<AppRoute>(() => resolveRoute(profile.role, window.location.hash))
  const notifications = useNotifications(profile.role !== 'FIELD')

  useEffect(() => startSync(), [])

  const go = useCallback((next: AppRoute, mode: 'push' | 'replace' = 'push') => {
    const hash = routeToHash(next)
    if (window.location.hash !== hash) {
      const url = `${window.location.pathname}${window.location.search}${hash}`
      if (mode === 'replace') window.history.replaceState(null, '', url)
      else window.history.pushState(null, '', url)
    }
    setRoute(next)
  }, [])

  useEffect(() => {
    const apply = () => go(resolveRoute(profile.role, window.location.hash), 'replace')
    apply()
    window.addEventListener('hashchange', apply)
    return () => window.removeEventListener('hashchange', apply)
  }, [profile.role, go])

  async function handleLogout() {
    const pending = await localDb().syncQueue.count()
    if (
      pending > 0 &&
      !confirm(`아직 서버로 보내지 못한 항목이 ${pending}건 있습니다.\n이 기기에 보관되며, 같은 아이디로 다시 로그인하면 전송됩니다. 로그아웃할까요?`)
    ) {
      return
    }
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`)
    await logout()
  }

  const toBoard = () => go({ name: 'office-board' })
  const openDetail = (siteId: string) => go({ name: 'office-detail', siteId })

  return (
    // 현장 앱은 화면 높이에 고정해 하단 입력 버튼이 항상 보이게 한다
    <div className={`flex flex-1 flex-col ${route.name === 'field' ? 'h-dvh max-h-dvh overflow-hidden' : ''}`}>
      <AppHeader profile={profile} route={route} onNavigate={(next) => go(next)} onLogout={() => void handleLogout()} />
      <Suspense fallback={<Center text="불러오는 중..." />}>
        {route.name === 'field' ? (
          <FieldApp siteId={route.siteId} onOpen={(siteId) => go({ name: 'field', siteId })} onBack={() => go({ name: 'field' })} />
        ) : null}
        {route.name === 'office-board' ? <OfficeBoard notifications={notifications} onOpenDetail={openDetail} /> : null}
        {route.name === 'office-detail' ? <OfficeSiteDetail siteId={route.siteId} onBack={toBoard} /> : null}
        {route.name === 'user-admin' ? <UserAdminScreen onBack={toBoard} /> : null}
      </Suspense>
    </div>
  )
}

export default function App() {
  if (supabaseConfigError) {
    return (
      <div className="flex flex-1 items-center justify-center p-6">
        <p className="max-w-md rounded-2xl border border-rose-200 bg-white px-5 py-4 text-sm font-bold text-rose-800">
          {supabaseConfigError}
        </p>
      </div>
    )
  }

  return (
    <AuthProvider>
      <AppGate />
      <Toasts />
    </AuthProvider>
  )
}
