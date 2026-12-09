import { KeyRound, LogOut, Monitor, Smartphone, Users } from 'lucide-react'
import { useState } from 'react'
import type { AppRoute } from '../lib/routes.ts'
import { InstallButton } from './InstallButton.tsx'
import { PasswordChangeModal } from './PasswordChangeModal.tsx'
import { SyncButton } from './SyncButton.tsx'
import { VersionButton } from './VersionButton.tsx'
import { ROLE_META, type Profile } from '../types/profile.ts'

type AppHeaderProps = {
  profile: Profile
  route: AppRoute
  onNavigate: (route: AppRoute) => void
  onLogout: () => void
}

export function AppHeader({ profile, route, onNavigate, onLogout }: AppHeaderProps) {
  const [pwOpen, setPwOpen] = useState(false)
  const role = ROLE_META[profile.role]
  const officeActive = route.name === 'office-board' || route.name === 'office-detail'
  const roleTone =
    profile.role === 'SUPER_ADMIN'
      ? 'bg-indigo-500 text-white'
      : profile.role === 'OFFICE'
        ? 'bg-emerald-500 text-white'
        : 'bg-sky-500 text-white'

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-slate-800 bg-slate-950 text-white shadow-lg">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-3 py-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="shrink-0 rounded-md bg-indigo-600 px-2.5 py-1 text-xs font-extrabold tracking-wider">
            INEX
          </span>
          <span className="hidden text-sm font-extrabold whitespace-nowrap sm:inline">현장실측</span>
          <div className="flex items-center gap-1.5 rounded-lg border border-slate-700 bg-slate-800/90 px-2 py-1 text-xs">
            <span className={`rounded px-1.5 py-0.5 text-xs font-extrabold ${roleTone}`}>{role.short}</span>
            <span className="font-extrabold whitespace-nowrap">{profile.name}</span>
            <span className="hidden text-slate-400 sm:inline">({profile.loginId})</span>
          </div>
        </div>

        {profile.role === 'SUPER_ADMIN' ? (
          <div className="flex items-center rounded-xl border border-slate-700 bg-slate-900 p-1">
            <button
              type="button"
              onClick={() => onNavigate({ name: 'field' })}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap ${
                route.name === 'field' ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              현장 앱
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'office-board' })}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap ${
                officeActive ? 'bg-indigo-600 text-white shadow' : 'text-slate-300 hover:text-white'
              }`}
            >
              <Monitor className="h-3.5 w-3.5" />
              사무실 웹
            </button>
            <button
              type="button"
              onClick={() => onNavigate({ name: 'user-admin' })}
              className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap ${
                route.name === 'user-admin'
                  ? 'bg-amber-500 text-slate-950 shadow'
                  : 'text-amber-300 hover:text-white'
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              ID·권한 관리
            </button>
          </div>
        ) : (
          <div className="hidden items-center gap-1.5 rounded-xl border border-slate-800 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-400 md:flex">
            {profile.role === 'OFFICE' ? '사무실 접수원 전용 모드' : '현장 실측자 전용 모드'}
          </div>
        )}

        <div className="flex items-center gap-1.5">
        <InstallButton variant="header" />
        <VersionButton />
        <SyncButton />
        <button
          type="button"
          onClick={() => setPwOpen(true)}
          aria-label="비밀번호 변경"
          className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap text-slate-200 hover:bg-slate-700 hover:text-white"
        >
          <KeyRound className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">비밀번호</span>
        </button>
        <button
          type="button"
          onClick={onLogout}
          aria-label="계정전환"
          className="flex items-center gap-1 rounded-lg bg-rose-600/90 px-2.5 py-1.5 text-xs font-extrabold whitespace-nowrap text-white hover:bg-rose-600"
        >
          <LogOut className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">계정전환</span>
        </button>
        </div>
      </div>
    </header>
      {pwOpen ? <PasswordChangeModal forced={false} onClose={() => setPwOpen(false)} /> : null}
    </>
  )
}
