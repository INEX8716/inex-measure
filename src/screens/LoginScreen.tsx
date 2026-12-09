import { useState, type FormEvent } from 'react'
import { AlertCircle, LogIn, ShieldCheck } from 'lucide-react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { InstallButton } from '../components/InstallButton.tsx'

export function LoginScreen() {
  const { login } = useAuth()
  const [loginId, setLoginId] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      await login(loginId, password)
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '로그인에 실패했습니다.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <main className="flex flex-1 items-center justify-center p-4">
      <div className="w-full max-w-md overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-2xl">
        <div className="space-y-1.5 bg-slate-950 p-6 text-center text-white">
          <div className="inline-flex items-center gap-2 rounded-full border border-indigo-500/40 bg-indigo-600/20 px-3 py-1 text-xs font-extrabold text-indigo-300">
            <ShieldCheck className="h-3.5 w-3.5" />
            INEX 현장실측 통합 시스템
          </div>
          <h1 className="pt-1 text-xl font-extrabold tracking-tight">아이디 로그인</h1>
          <p className="text-xs text-slate-400">
            관리자가 부여한 아이디의 역할(현장 실측자 / 사무실 접수원 / 총괄 관리자)에 따라 전용 화면으로 연결됩니다.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4 p-6">
          {error ? (
            <div className="flex items-center gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-extrabold text-rose-800">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div>
            <label htmlFor="loginId" className="mb-1 block text-xs font-extrabold text-slate-700">
              아이디
            </label>
            <input
              id="loginId"
              type="text"
              required
              autoComplete="username"
              placeholder="예: admin, office01, field01"
              value={loginId}
              onChange={(event) => setLoginId(event.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-3 text-sm font-bold focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <div>
            <label htmlFor="password" className="mb-1 block text-xs font-extrabold text-slate-700">
              비밀번호
            </label>
            <input
              id="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="w-full rounded-xl border-2 border-slate-300 px-3.5 py-3 text-sm font-bold focus:border-indigo-600 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl bg-indigo-600 text-sm font-extrabold text-white shadow-lg shadow-indigo-500/25 hover:bg-indigo-700 disabled:opacity-60"
          >
            <LogIn className="h-4 w-4" />
            {submitting ? '로그인 중...' : '로그인'}
          </button>

          <InstallButton variant="login" />

          <p className="pt-2 text-center text-[11px] font-semibold text-slate-400">
            영문 아이디만 입력합니다. 계정 발급은 총괄 관리자의 ID·권한 관리에서 진행합니다.
          </p>
        </form>
      </div>
    </main>
  )
}
