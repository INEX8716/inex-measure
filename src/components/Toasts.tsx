import { useSyncExternalStore } from 'react'
import { dismissUndo, subscribeToasts, toastSnapshot } from '../lib/toast.ts'

const TONES = {
  info: 'bg-slate-900 text-white',
  success: 'bg-emerald-600 text-white',
  warning: 'bg-amber-400 text-slate-950',
  error: 'bg-rose-600 text-white',
}

export function Toasts() {
  const { toasts, undo } = useSyncExternalStore(subscribeToasts, toastSnapshot)
  return (
    <>
      <div className="pointer-events-none fixed top-16 left-1/2 z-[70] flex w-[92%] max-w-md -translate-x-1/2 flex-col gap-2" role="status">
        {toasts.map((t) => (
          <div key={t.id} className={`pointer-events-auto flex items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-extrabold shadow-2xl ${TONES[t.tone]}`}>
            <span>{t.message}</span>
            {t.action ? (
              <button type="button" onClick={t.action.run} className="shrink-0 rounded-lg bg-white/20 px-2.5 py-1.5">
                {t.action.label}
              </button>
            ) : null}
          </div>
        ))}
      </div>
      {undo ? (
        <div className="fixed bottom-20 left-1/2 z-[70] flex w-[92%] max-w-md -translate-x-1/2 items-center justify-between gap-3 rounded-2xl border border-slate-700 bg-slate-950 px-4 py-3 text-white shadow-2xl">
          <span className="text-xs font-extrabold">{undo.label}</span>
          <button
            type="button"
            onClick={() => {
              dismissUndo()
              void undo.run()
            }}
            className="rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-slate-950 hover:bg-amber-300"
          >
            되돌리기
          </button>
        </div>
      ) : null}
    </>
  )
}
