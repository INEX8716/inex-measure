import { RotateCw } from 'lucide-react'
import { useState } from 'react'
import { checkForUpdate } from '../lib/appUpdate.ts'

export function VersionButton() {
  const [busy, setBusy] = useState(false)
  return (
    <button
      type="button"
      aria-label="업데이트 확인"
      title={`업데이트 확인 (빌드 ${__BUILD_TIME__})`}
      disabled={busy}
      onClick={() => {
        setBusy(true)
        void checkForUpdate().finally(() => setBusy(false))
      }}
      className="flex shrink-0 items-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1.5 text-[11px] font-extrabold whitespace-nowrap text-slate-300 hover:text-white"
    >
      <span className="tabular-nums">v{__APP_VERSION__}</span>
      <RotateCw className={`h-3 w-3 ${busy ? 'animate-spin' : ''}`} />
      <span className="hidden lg:inline">업데이트 확인</span>
    </button>
  )
}
