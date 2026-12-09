import { Download } from 'lucide-react'
import { useState } from 'react'
import { promptInstall, useInstallMode } from '../lib/appInstall.ts'
import { Modal } from './Modal.tsx'

export function InstallButton({ variant }: { variant: 'login' | 'header' }) {
  const mode = useInstallMode()
  const [open, setOpen] = useState(false)

  if (mode === 'hidden') return null

  function handleClick() {
    if (mode === 'prompt') {
      void promptInstall()
      return
    }
    setOpen(true)
  }

  return (
    <>
      <button
        type="button"
        aria-label="앱 설치"
        title={variant === 'header' ? '앱 설치' : undefined}
        onClick={handleClick}
        className={
          variant === 'login'
            ? 'flex min-h-[46px] w-full items-center justify-center gap-2 rounded-2xl border border-indigo-600 bg-white text-sm font-extrabold text-indigo-600 hover:bg-indigo-50'
            : 'hidden shrink-0 sm:flex items-center gap-1 rounded-lg border border-indigo-600 bg-indigo-600 px-2 py-1.5 text-xs font-extrabold whitespace-nowrap text-white hover:border-indigo-500 hover:bg-indigo-500'
        }
      >
        <Download className={variant === 'login' ? 'h-4 w-4' : 'h-3.5 w-3.5'} />
        <span className={variant === 'header' ? 'hidden lg:inline' : undefined}>앱 설치</span>
      </button>

      {open && (mode === 'ios' || mode === 'inapp') ? (
        <Modal title="앱 설치 방법" onClose={() => setOpen(false)}>
          {mode === 'ios' ? (
            <div className="space-y-3 text-slate-700">
              <ol className="space-y-2 text-sm font-medium text-slate-700">
                <li>1. 브라우저의 공유 버튼을 누릅니다.</li>
                <li>2. '홈 화면에 추가'를 누릅니다.</li>
                <li>3. 홈 화면의 '현장실측' 아이콘으로 실행합니다.</li>
              </ol>
              <p className="rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-sm font-bold text-amber-900">
                설치한 앱에서는 다시 로그인해야 합니다. 동기화 대기 항목이 있으면 먼저 전송해 주세요.
              </p>
            </div>
          ) : (
            <div className="space-y-3 text-slate-700">
              <p className="text-sm leading-relaxed text-slate-700">
                지금 화면에서는 앱을 설치할 수 없습니다. 메뉴에서 '다른 브라우저로 열기'를 누르거나, Chrome 또는
                Safari에서 아래 주소로 접속해 주세요.
              </p>
              <p className="select-all break-all rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-sm font-bold text-slate-900">
                {window.location.origin}
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="min-h-[46px] w-full rounded-xl bg-slate-100 text-sm font-extrabold text-slate-700 hover:bg-slate-200"
          >
            닫기
          </button>
        </Modal>
      ) : null}
    </>
  )
}
