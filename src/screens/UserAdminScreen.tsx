import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ArrowLeft, Copy, RefreshCw, Shield, Smartphone, Monitor, UserPlus, X } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { formatShortDateTime } from '../lib/format.ts'
import { isValidLoginId, normalizeLoginId } from '../lib/loginId.ts'
import { manageUsers } from '../lib/manageUsers.ts'
import { supabase } from '../lib/supabase.ts'
import { ROLE_META, toProfile, type Profile, type ProfileRow, type Role } from '../types/profile.ts'
import { generateTempPassword, MIN_PASSWORD, passwordProblem } from '../utils/password.ts'

type UserAdminScreenProps = {
  onBack: () => void
}

type FormState = {
  loginId: string
  password: string
  name: string
  role: Role
  phone: string
}

function newEmptyForm(): FormState {
  return {
    loginId: '',
    password: generateTempPassword(),
    name: '',
    role: 'FIELD',
    phone: '',
  }
}

const ROLE_OPTIONS: { code: Role; title: string; desc: string; icon: typeof Smartphone }[] = [
  {
    code: 'FIELD',
    title: '현장 실측자',
    desc: '모바일 실측 앱 전용',
    icon: Smartphone,
  },
  {
    code: 'OFFICE',
    title: '사무실 접수원',
    desc: 'PC 관리자 웹 전용 (접수 현황, 현장 상세)',
    icon: Monitor,
  },
  {
    code: 'SUPER_ADMIN',
    title: '총괄 관리자',
    desc: '전체 화면 + 사용자 아이디 발급 및 권한 관리',
    icon: Shield,
  },
]

export function UserAdminScreen({ onBack }: UserAdminScreenProps) {
  const { profile: current } = useAuth()
  const [users, setUsers] = useState<Profile[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [toast, setToast] = useState('')
  const [busyId, setBusyId] = useState<string | null>(null)
  const [editing, setEditing] = useState<Profile | null | undefined>(undefined)
  const [form, setForm] = useState<FormState>(() => newEmptyForm())
  const [issuedTemp, setIssuedTemp] = useState<{ loginId: string; password: string } | null>(null)

  const showToast = useCallback((message: string) => {
    setToast(message)
    window.setTimeout(() => setToast(''), 2800)
  }, [])

  const loadUsers = useCallback(async () => {
    if (!supabase) {
      setError('Supabase 환경변수가 없습니다.')
      setLoading(false)
      return
    }
    setError('')
    const { data, error: queryError } = await supabase
      .from('profiles')
      .select('id, login_id, name, role, phone, active, created_at')
      .order('created_at', { ascending: true })

    if (queryError) {
      setError('사용자 목록을 불러오지 못했습니다.')
      setLoading(false)
      return
    }

    setUsers(
      ((data ?? []) as ProfileRow[])
        .map((row) => toProfile(row))
        .filter((row): row is Profile => row !== null),
    )
    setLoading(false)
  }, [])

  useEffect(() => {
    void loadUsers()
  }, [loadUsers])

  const activeUsers = users.filter((user) => user.active)
  const suspendedUsers = users.filter((user) => !user.active)
  const countOf = (role?: Role) => {
    const list = users.filter((user) => !role || user.role === role)
    return { value: list.length, suspended: list.filter((user) => !user.active).length }
  }

  function openCreate() {
    setEditing(null)
    setForm(newEmptyForm())
    setError('')
  }

  function openEdit(user: Profile) {
    setEditing(user)
    setForm({
      loginId: user.loginId,
      password: '',
      name: user.name,
      role: user.role,
      phone: user.phone,
    })
    setError('')
  }

  async function saveUser(event: FormEvent) {
    event.preventDefault()
    const loginId = normalizeLoginId(form.loginId)
    const name = form.name.trim()
    const password = form.password.trim()

    if (!editing && !isValidLoginId(loginId)) {
      setError('아이디는 영문 소문자·숫자·(_,-) 조합 3~20자로 입력해 주세요.')
      return
    }
    if (!name) {
      setError('사용자 이름을 입력해 주세요.')
      return
    }
    const targetLoginId = editing ? editing.loginId : loginId
    if (!editing || password) {
      const pwError = passwordProblem(password, targetLoginId)
      if (pwError) {
        setError(pwError)
        return
      }
    }

    setBusyId(editing?.id ?? 'new')
    setError('')
    try {
      if (editing) {
        await manageUsers({
          action: 'update',
          userId: editing.id,
          name,
          role: form.role,
          phone: form.phone.trim(),
          password: password || undefined,
        })
        showToast(`'${editing.loginId}' 계정 정보가 수정되었습니다.`)
      } else {
        await manageUsers({
          action: 'create',
          loginId,
          password,
          name,
          role: form.role,
          phone: form.phone.trim(),
        })
        showToast(`아이디 '${loginId}' (${name})가 발급되었습니다.`)
        setIssuedTemp({ loginId, password })
      }
      setEditing(undefined)
      await loadUsers()
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : '저장에 실패했습니다.')
    } finally {
      setBusyId(null)
    }
  }

  async function resetPassword(user: Profile) {
    if (!confirm(`'${user.loginId}' 비밀번호를 임시 비밀번호로 바꿀까요?`)) return
    setBusyId(user.id)
    setError('')
    try {
      const temp = generateTempPassword()
      await manageUsers({ action: 'reset_password', userId: user.id, password: temp })
      setIssuedTemp({ loginId: user.loginId, password: temp })
      showToast(`'${user.loginId}' 임시 비밀번호가 발급되었습니다.`)
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : '비밀번호 초기화에 실패했습니다.')
    } finally {
      setBusyId(null)
    }
  }

  async function copyTempPassword(info: { loginId: string; password: string }) {
    try {
      await navigator.clipboard.writeText(`아이디 ${info.loginId} / 임시 비밀번호 ${info.password}`)
      showToast('임시 비밀번호를 복사했습니다.')
    } catch {
      showToast('복사에 실패했습니다. 직접 선택해 복사해 주세요.')
    }
  }

  async function toggleActive(user: Profile) {
    setBusyId(user.id)
    setError('')
    try {
      await manageUsers({ action: 'toggle_active', userId: user.id })
      showToast(`'${user.loginId}' 계정이 ${user.active ? '사용정지' : '활성화'}되었습니다.`)
      await loadUsers()
    } catch (toggleError) {
      setError(toggleError instanceof Error ? toggleError.message : '상태 변경에 실패했습니다.')
    } finally {
      setBusyId(null)
    }
  }

  const userTable = (list: Profile[], emptyText: string) => (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[820px] border-collapse text-left text-xs">
        <thead>
          <tr className="bg-slate-900 font-extrabold text-white">
            <th className="p-3">아이디 (Login ID)</th>
            <th className="p-3">사용자 이름</th>
            <th className="p-3 text-center">부여 역할</th>
            <th className="p-3">연락처</th>
            <th className="p-3 text-center">계정 상태</th>
            <th className="p-3 text-center">발급일</th>
            <th className="p-3 text-right">관리</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {loading ? (
            <tr>
              <td colSpan={7} className="p-8 text-center text-xs font-bold text-slate-400">
                불러오는 중...
              </td>
            </tr>
          ) : list.length === 0 ? (
            <tr>
              <td colSpan={7} className="p-8 text-center text-xs font-bold text-slate-400">
                {emptyText}
              </td>
            </tr>
          ) : (
            list.map((user) => {
              const meta = ROLE_META[user.role]
              const isSelf = user.id === current?.id
              const disabled = busyId === user.id
              return (
                <tr key={user.id} className={user.active ? 'hover:bg-slate-50' : 'bg-slate-50'}>
                  <td className="p-3 font-mono font-extrabold text-slate-900">
                    {user.loginId}
                    {isSelf ? (
                      <span className="ml-1.5 rounded bg-indigo-100 px-1.5 py-0.5 font-sans text-[10px] text-indigo-800">
                        현재 로그인
                      </span>
                    ) : null}
                  </td>
                  <td className="p-3 text-sm font-extrabold text-slate-900">{user.name}</td>
                  <td className="p-3 text-center">
                    <span className={`rounded-lg border px-2.5 py-1 text-[11px] font-extrabold whitespace-nowrap ${meta.badgeCls}`}>
                      {meta.label}
                    </span>
                  </td>
                  <td className="p-3 font-semibold text-slate-600 tabular-nums">{user.phone || '-'}</td>
                  <td className="p-3 text-center">
                    <span
                      className={`rounded-full px-2 py-0.5 text-[11px] font-extrabold ${
                        user.active ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-700'
                      }`}
                    >
                      {user.active ? '사용중' : '사용정지'}
                    </span>
                  </td>
                  <td className="p-3 text-center font-semibold text-slate-500 tabular-nums">
                    {formatShortDateTime(user.createdAt)}
                  </td>
                  <td className="p-3 text-right">
                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => openEdit(user)}
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-extrabold text-slate-800 hover:bg-slate-200 disabled:opacity-50"
                      >
                        수정
                      </button>
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => void resetPassword(user)}
                        className="rounded-lg bg-slate-100 px-2.5 py-1.5 text-[11px] font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50"
                      >
                        비번초기화
                      </button>
                      {isSelf ? null : (
                        <button
                          type="button"
                          disabled={disabled}
                          onClick={() => void toggleActive(user)}
                          className={`rounded-lg px-2.5 py-1.5 text-[11px] font-extrabold whitespace-nowrap disabled:opacity-50 ${
                            user.active
                              ? 'border border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100'
                              : 'bg-emerald-600 text-white hover:bg-emerald-700'
                          }`}
                        >
                          {user.active ? '사용정지' : '활성화(복구)'}
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              )
            })
          )}
        </tbody>
      </table>
    </div>
  )

  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center gap-1 rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-extrabold text-slate-800 hover:bg-slate-100"
          >
            <ArrowLeft className="h-4 w-4" />
            접수 현황판
          </button>
          <div>
            <h1 className="text-xl font-extrabold text-slate-900">사용자 · 아이디(ID) 발급 및 권한 관리</h1>
            <p className="mt-0.5 text-xs font-medium text-slate-500">
              현장 실측자, 사무실 접수원, 총괄 관리자 역할을 지정해 아이디를 부여합니다.
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={openCreate}
          className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
        >
          <UserPlus className="h-4 w-4" />
          새 아이디 부여
        </button>
      </div>

      {error && editing === undefined ? (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-extrabold text-rose-800">
          {error}
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { label: '전체 발급 계정', ...countOf(), sub: `사용중 ${activeUsers.length}명`, tone: 'text-slate-900' },
          { label: '현장 실측자', ...countOf('FIELD'), sub: '모바일 실측 앱 전용', tone: 'text-indigo-700' },
          { label: '사무실 접수원', ...countOf('OFFICE'), sub: 'PC 접수·검수 전용', tone: 'text-emerald-700' },
          { label: '총괄 관리자', ...countOf('SUPER_ADMIN'), sub: '전체 메뉴 + ID 발급', tone: 'text-amber-700' },
        ].map((card) => (
          <div key={card.label} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
            <p className="text-xs font-bold text-slate-500">{card.label}</p>
            <p className={`mt-1 text-2xl font-extrabold tabular-nums ${card.tone}`}>
              {card.value}명
              {card.suspended > 0 ? (
                <span className="ml-1.5 inline-block rounded-full bg-rose-100 px-2 py-0.5 align-middle text-[11px] text-rose-700">정지 {card.suspended}명</span>
              ) : null}
            </p>
            <p className="mt-0.5 text-[11px] font-medium text-slate-400">{card.sub}</p>
          </div>
        ))}
      </div>

      {userTable(activeUsers, '사용중인 계정이 없습니다.')}

      {suspendedUsers.length > 0 ? (
        <section className="space-y-2 pt-2">
          <h2 className="text-sm font-extrabold text-slate-700">사용정지 계정 목록 ({suspendedUsers.length}명)</h2>
          {userTable(suspendedUsers, '')}
        </section>
      ) : null}

      {editing !== undefined ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/75 p-0 backdrop-blur-sm sm:items-center sm:p-4">
          <form
            onSubmit={saveUser}
            className="max-h-[92vh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {editing ? '사용자 정보 · 권한 수정' : '새 사용자 아이디(ID) 부여'}
              </h2>
              <button type="button" onClick={() => setEditing(undefined)} className="p-1.5 text-slate-400 hover:text-slate-700">
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-[11px] font-extrabold text-slate-600">부여할 역할</p>
              {ROLE_OPTIONS.map((option) => {
                const selected = form.role === option.code
                const locked = editing?.id === current?.id && option.code !== 'SUPER_ADMIN'
                const Icon = option.icon
                return (
                  <button
                    key={option.code}
                    type="button"
                    disabled={locked}
                    onClick={() => setForm((prev) => ({ ...prev, role: option.code }))}
                    className={`flex w-full items-start gap-2.5 rounded-xl border-2 p-3 text-left ${
                      selected ? 'border-indigo-600 bg-indigo-50/70' : 'border-slate-200 bg-white hover:bg-slate-50'
                    } ${locked ? 'cursor-not-allowed opacity-45' : ''}`}
                  >
                    <Icon className={`mt-0.5 h-4 w-4 shrink-0 ${selected ? 'text-indigo-700' : 'text-slate-400'}`} />
                    <span>
                      <span className="block text-xs font-extrabold text-slate-900">{option.title}</span>
                      <span className="mt-0.5 block text-[11px] text-slate-500">{option.desc}</span>
                    </span>
                  </button>
                )
              })}
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold text-slate-600">아이디 (영문·숫자)</span>
                <input
                  value={form.loginId}
                  disabled={Boolean(editing)}
                  onChange={(event) => setForm((prev) => ({ ...prev, loginId: event.target.value }))}
                  placeholder="예: field04"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-mono font-extrabold disabled:bg-slate-100"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold text-slate-600">사용자 이름</span>
                <input
                  value={form.name}
                  onChange={(event) => setForm((prev) => ({ ...prev, name: event.target.value }))}
                  placeholder="예: 홍길동"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-extrabold"
                />
              </label>
              <div className="col-span-2 block">
                <label htmlFor="adminUserPassword" className="mb-1 block text-[11px] font-extrabold text-slate-600">
                  {editing ? '비밀번호 (변경 시)' : '임시 비밀번호'}
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    id="adminUserPassword"
                    value={form.password}
                    onChange={(event) => setForm((prev) => ({ ...prev, password: event.target.value }))}
                    placeholder={editing ? '비워 두면 유지' : `${MIN_PASSWORD}자 이상 입력`}
                    className="min-w-0 flex-1 rounded-xl border border-slate-300 px-3 py-2.5 font-mono font-bold"
                  />
                  {!editing ? (
                    <button
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, password: generateTempPassword() }))}
                      className="flex shrink-0 items-center gap-1 rounded-xl border border-slate-300 bg-slate-100 px-3 py-2.5 text-[11px] font-extrabold whitespace-nowrap text-slate-800 hover:bg-slate-200"
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      새로 만들기
                    </button>
                  ) : null}
                </div>
                <span className="mt-1 block text-[10px] text-slate-500">
                  {editing ? `변경할 때만 ${MIN_PASSWORD}자 이상 입력` : `${MIN_PASSWORD}자 이상. 첫 로그인 때 본인이 새 비밀번호로 바꿉니다.`}
                </span>
              </div>
              <label className="col-span-2 block">
                <span className="mb-1 block text-[11px] font-extrabold text-slate-600">연락처</span>
                <input
                  value={form.phone}
                  onChange={(event) => setForm((prev) => ({ ...prev, phone: event.target.value }))}
                  placeholder="010-0000-0000"
                  className="w-full rounded-xl border border-slate-300 px-3 py-2.5 font-semibold"
                />
              </label>
            </div>

            {error ? (
              <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-extrabold text-rose-800">
                {error}
              </p>
            ) : null}

            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={() => setEditing(undefined)}
                className="min-h-[46px] flex-1 rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={busyId !== null}
                className="min-h-[46px] flex-1 rounded-xl bg-indigo-600 text-xs font-extrabold text-white shadow hover:bg-indigo-700 disabled:opacity-60"
              >
                {editing ? '변경 저장' : '아이디 발급 완료'}
              </button>
            </div>
          </form>
        </div>
      ) : null}

      {issuedTemp ? (
        <div
          role="dialog"
          aria-modal="true"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 p-4 backdrop-blur-sm"
        >
          <div className="w-full max-w-sm space-y-4 rounded-3xl bg-white p-5 shadow-2xl">
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-base font-extrabold text-slate-900">임시 비밀번호 안내</h2>
              <button
                type="button"
                aria-label="닫기"
                onClick={() => setIssuedTemp(null)}
                className="-m-1 p-1.5 text-slate-400 hover:text-slate-700"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50 p-3.5 text-center">
              <p className="select-all font-mono text-sm font-extrabold text-slate-900">
                아이디 {issuedTemp.loginId} / 임시 비밀번호 {issuedTemp.password}
              </p>
            </div>
            <p className="text-xs font-bold text-slate-700">
              사용자에게 전달하세요. 첫 로그인 때 새 비밀번호로 바꾸게 됩니다.
            </p>
            <p className="text-[11px] font-semibold text-rose-600">
              이 창을 닫으면 임시 비밀번호를 다시 확인할 수 없습니다.
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void copyTempPassword(issuedTemp)}
                className="flex min-h-[46px] flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 text-xs font-extrabold text-white shadow hover:bg-indigo-700"
              >
                <Copy className="h-4 w-4" />
                복사
              </button>
              <button
                type="button"
                onClick={() => setIssuedTemp(null)}
                className="min-h-[46px] flex-1 rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
              >
                닫기
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {toast ? (
        <div className="pointer-events-none fixed top-16 left-1/2 z-50 w-[92%] max-w-md -translate-x-1/2 rounded-xl bg-slate-900 px-4 py-3 text-center text-xs font-extrabold text-white shadow-xl">
          {toast}
        </div>
      ) : null}
    </main>
  )
}
