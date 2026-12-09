import { KeyRound, WifiOff, X } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { toast } from '../lib/toast.ts'
import { MIN_PASSWORD, passwordProblem } from '../utils/password.ts'

type PasswordChangeModalProps = {
  forced: boolean
  onClose: () => void
}

export function PasswordChangeModal({ forced, onClose }: PasswordChangeModalProps) {
  const { profile, changePassword } = useAuth()
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [online, setOnline] = useState(() => navigator.onLine)

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine)
    window.addEventListener('online', syncOnline)
    window.addEventListener('offline', syncOnline)
    return () => {
      window.removeEventListener('online', syncOnline)
      window.removeEventListener('offline', syncOnline)
    }
  }, [])

  const problem = next ? passwordProblem(next, profile?.loginId ?? '') : null
  const mismatch = confirmPw.length > 0 && next !== confirmPw

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')

    if (!forced && !current) {
      setError('현재 비밀번호를 입력해 주세요.')
      return
    }
    const nextProblem = passwordProblem(next, profile?.loginId ?? '')
    if (nextProblem) {
      setError(nextProblem)
      return
    }
    if (next !== confirmPw) {
      setError('새 비밀번호가 서로 다릅니다.')
      return
    }

    setSaving(true)
    try {
      await changePassword(next, forced ? undefined : current)
      toast('비밀번호를 바꿨습니다.', 'success')
      onClose()
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : '비밀번호를 바꾸지 못했습니다.')
    } finally {
      setSaving(false)
    }
  }

  const inputCls =
    'w-full rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-sm font-bold focus:border-indigo-600 focus:outline-none disabled:bg-slate-100'

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-end justify-center bg-slate-900/75 backdrop-blur-sm sm:items-center sm:p-4"
    >
      <form
        onSubmit={handleSubmit}
        className="max-h-[92dvh] w-full max-w-md space-y-4 overflow-y-auto rounded-t-3xl bg-white p-5 shadow-2xl sm:rounded-3xl"
      >
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-indigo-100 text-indigo-700">
              <KeyRound className="h-4 w-4" />
            </span>
            <h3 className="text-base font-extrabold text-slate-900">
              {forced ? '비밀번호를 바꿔 주세요' : '비밀번호 변경'}
            </h3>
          </div>
          {!forced ? (
            <button
              type="button"
              onClick={onClose}
              aria-label="닫기"
              className="-m-1 p-1.5 text-slate-400 hover:text-slate-700"
            >
              <X className="h-5 w-5" />
            </button>
          ) : null}
        </div>

        {forced ? (
          <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-bold text-amber-950">
            관리자가 정한 임시 비밀번호로 로그인했습니다. 본인만 아는 비밀번호로 바꿔야 계속 사용할 수 있습니다.
          </p>
        ) : null}

        {forced && !online ? (
          <div className="space-y-3">
            <div className="flex items-center gap-2 rounded-xl border border-slate-300 bg-slate-100 px-3.5 py-3 text-xs font-extrabold text-slate-700">
              <WifiOff className="h-4 w-4 shrink-0 text-slate-500" />
              <span>인터넷이 연결되면 바꿔 주세요</span>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[46px] w-full rounded-xl bg-slate-900 text-xs font-extrabold text-white hover:bg-slate-800"
            >
              나중에
            </button>
          </div>
        ) : (
          <>
            <div className="space-y-3 text-xs">
              {!forced ? (
                <label className="block">
                  <span className="mb-1 block text-[11px] font-extrabold text-slate-600">현재 비밀번호</span>
                  <input
                    type="password"
                    autoComplete="current-password"
                    required
                    value={current}
                    onChange={(e) => setCurrent(e.target.value)}
                    className={inputCls}
                  />
                </label>
              ) : null}

              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold text-slate-600">새 비밀번호</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={next}
                  onChange={(e) => setNext(e.target.value)}
                  placeholder={`${MIN_PASSWORD}자 이상 입력`}
                  className={inputCls}
                />
                {problem ? (
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">{problem}</span>
                ) : next ? (
                  <span className="mt-1 block text-[11px] font-bold text-emerald-700">사용할 수 있는 비밀번호입니다.</span>
                ) : (
                  <span className="mt-1 block text-[11px] font-medium text-slate-500">
                    {MIN_PASSWORD}자 이상, 추측하기 어려운 비밀번호로 입력해 주세요.
                  </span>
                )}
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-extrabold text-slate-600">새 비밀번호 확인</span>
                <input
                  type="password"
                  autoComplete="new-password"
                  required
                  value={confirmPw}
                  onChange={(e) => setConfirmPw(e.target.value)}
                  className={inputCls}
                />
                {mismatch ? (
                  <span className="mt-1 block text-[11px] font-bold text-rose-600">새 비밀번호가 서로 다릅니다</span>
                ) : null}
              </label>
            </div>

            {error ? (
              <p role="alert" className="rounded-xl border border-rose-300 bg-rose-50 px-3.5 py-2.5 text-xs font-extrabold text-rose-800">
                {error}
              </p>
            ) : null}

            <div className="flex gap-2 pt-1">
              {!forced ? (
                <button
                  type="button"
                  onClick={onClose}
                  className="min-h-[46px] flex-1 rounded-xl bg-slate-100 text-xs font-extrabold text-slate-700 hover:bg-slate-200"
                >
                  취소
                </button>
              ) : null}
              <button
                type="submit"
                disabled={saving}
                className="min-h-[46px] flex-[1.5] rounded-xl bg-indigo-600 text-xs font-extrabold text-white shadow hover:bg-indigo-700 disabled:opacity-60"
              >
                {saving ? '변경 중...' : '비밀번호 변경'}
              </button>
            </div>
          </>
        )}
      </form>
    </div>
  )
}
