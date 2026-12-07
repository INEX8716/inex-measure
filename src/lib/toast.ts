type Tone = 'info' | 'success' | 'warning' | 'error'
type Toast = { id: number; message: string; tone: Tone; action?: { label: string; run: () => void } }
type Undo = { label: string; run: () => Promise<void> }
type Snapshot = { toasts: Toast[]; undo: Undo | null }

const UNDO_MS = 6000
let snapshot: Snapshot = { toasts: [], undo: null }
let nextId = 1
let undoTimer = 0
const listeners = new Set<() => void>()

function set(patch: Partial<Snapshot>) {
  snapshot = { ...snapshot, ...patch }
  for (const fn of listeners) fn()
}

export const toastSnapshot = () => snapshot
export function subscribeToasts(fn: () => void) {
  listeners.add(fn)
  return () => listeners.delete(fn)
}

/** action이 있으면 누를 때까지 남는다 */
export function toast(message: string, tone: Tone = 'info', action?: Toast['action']): void {
  const id = nextId++
  set({ toasts: [...snapshot.toasts, { id, message, tone, action }] })
  if (!action) setTimeout(() => set({ toasts: snapshot.toasts.filter((t) => t.id !== id) }), 3500)
}

export function toastError(error: unknown, fallback = '처리에 실패했습니다.'): void {
  console.error(error)
  toast(error instanceof Error && error.message ? error.message : fallback, 'error')
}

export function dismissUndo(): void {
  clearTimeout(undoTimer)
  set({ undo: null })
}

export function showUndo(label: string, run: () => Promise<void>): void {
  clearTimeout(undoTimer)
  set({
    undo: {
      label,
      run: async () => {
        try {
          await run()
          toast('방금 작업을 되돌렸습니다.')
        } catch (error) {
          toastError(error, '되돌리기에 실패했습니다.')
        }
      },
    },
  })
  undoTimer = window.setTimeout(() => set({ undo: null }), UNDO_MS)
}
