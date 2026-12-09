import { X } from 'lucide-react'
import type { ReactNode } from 'react'
import type { Warning } from '../lib/siteModel.ts'
import { useBackClose } from '../lib/useBackClose.ts'

type ModalProps = {
  title: ReactNode
  onClose: () => void
  onBack?: () => void
  children: ReactNode
  /** sheet: 모바일에서 아래에서 올라오는 시트 / dialog: 가운데 작은 창 */
  variant?: 'sheet' | 'dialog'
  wide?: boolean
}

export function Modal({ title, onClose, onBack, children, variant = 'sheet', wide }: ModalProps) {
  useBackClose(onBack ?? onClose)
  const sheet = variant === 'sheet'
  return (
    <div
      role="dialog"
      aria-modal="true"
      className={`fixed inset-0 z-50 flex justify-center bg-slate-900/75 backdrop-blur-sm ${sheet ? 'items-end sm:items-center sm:p-4' : 'items-center p-4'}`}
    >
      <div
        className={`max-h-[92dvh] w-full space-y-3.5 overflow-y-auto bg-white p-5 shadow-2xl ${sheet ? 'rounded-t-3xl sm:rounded-3xl' : 'rounded-3xl'} ${wide ? 'max-w-xl' : sheet ? 'max-w-md' : 'max-w-sm'}`}
      >
        <div className="flex items-start justify-between gap-2">
          <h3 className="text-base font-extrabold text-slate-900">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="-mt-2 -mr-2 flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 hover:text-slate-700"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        {children}
      </div>
    </div>
  )
}

type ModalButtonProps = {
  onClick: () => void
  children: ReactNode
  tone?: 'plain' | 'primary' | 'green' | 'danger'
  disabled?: boolean
}

const BUTTON_TONES = {
  plain: 'flex-1 bg-slate-100 text-slate-700',
  primary: 'flex-[1.5] bg-indigo-600 text-white shadow hover:bg-indigo-700',
  green: 'flex-[1.5] bg-emerald-600 text-white shadow hover:bg-emerald-700',
  danger: 'border border-rose-200 bg-rose-50 px-4 text-rose-700 hover:bg-rose-100',
}

export function ModalButton({ onClick, children, tone = 'plain', disabled }: ModalButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`min-h-[46px] rounded-xl px-2.5 text-xs font-extrabold disabled:opacity-50 ${BUTTON_TONES[tone]}`}
    >
      {children}
    </button>
  )
}

export function WarningList({ warnings }: { warnings: Warning[] }) {
  return warnings.map((w) => (
    <div
      key={w.text}
      className={`rounded-xl border px-3 py-2 text-xs font-extrabold ${
        w.tone === 'red' ? 'border-rose-300 bg-rose-100 text-rose-800' : 'border-amber-300 bg-amber-100 text-amber-900'
      }`}
    >
      ⚠ {w.text}
    </div>
  ))
}

const BADGE_TONES = {
  emerald: 'border-emerald-300 bg-emerald-100 text-emerald-900',
  indigo: 'border-indigo-300 bg-indigo-100 text-indigo-900',
  slate: 'border-slate-300 bg-slate-200 text-slate-800',
}

export function RuleBadge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span className={`inline-block rounded-lg border px-2 py-0.5 text-xs font-extrabold ${BADGE_TONES[tone]}`}>
      {children}
    </span>
  )
}
