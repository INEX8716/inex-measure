import { AlertTriangle, CloudOff, RefreshCw } from 'lucide-react'
import { useState } from 'react'
import { formatShortDateTime } from '../lib/format.ts'
import type { QueueEntry } from '../lib/offlineDb.ts'
import { discardFailed, syncNow, useSyncState } from '../lib/sync.ts'
import { toast, toastError } from '../lib/toast.ts'
import { useQueue } from '../lib/useLive.ts'
import { Modal, ModalButton } from './Modal.tsx'

const TABLE_LABEL = { sites: '현장', units: '동·호수', measurements: '실측 행', photos: '첨부파일' }
const KIND_LABEL = { insert: '추가', patch: '수정', delete: '삭제', upload: '업로드', removeFile: '파일 삭제' }
const describe = (e: QueueEntry) =>
  [TABLE_LABEL[e.table], KIND_LABEL[e.kind], e.payload.location ?? e.payload.name ?? e.payload.file_name].filter(Boolean).join(' · ')

/** 상단 동기화 버튼: 미전송 건수와 통신 상태를 항상 보여 준다 */
export function SyncButton() {
  const sync = useSyncState()
  const queue = useQueue()
  const [open, setOpen] = useState(false)
  const failed = queue.filter((e) => e.error)
  const tone = failed.length
    ? 'bg-rose-600 text-white'
    : !sync.online || sync.problem
      ? 'bg-amber-500 text-slate-950'
      : queue.length
        ? 'bg-sky-600 text-white'
        : 'bg-slate-800 text-emerald-300'
  const text = failed.length ? `확인 ${failed.length}` : !sync.online ? '오프라인' : sync.problem ? '재시도' : queue.length ? '' : '동기화'

  async function run() {
    if (failed.length || !navigator.onLine) return setOpen(true)
    await syncNow('full')
  }

  return (
    <>
      <button
        type="button"
        aria-label="동기화"
        title={sync.lastSyncedAt ? `마지막 동기화 ${formatShortDateTime(sync.lastSyncedAt)}` : '동기화 전'}
        onClick={() => void run()}
        className={`flex items-center gap-1 rounded-lg px-2 py-1.5 text-[11px] font-extrabold whitespace-nowrap ${tone}`}
      >
        {failed.length ? (
          <AlertTriangle className="h-3.5 w-3.5" />
        ) : !sync.online ? (
          <CloudOff className="h-3.5 w-3.5" />
        ) : (
          <RefreshCw className={`h-3.5 w-3.5 ${sync.syncing ? 'animate-spin' : ''}`} />
        )}
        {text}
        {queue.length && !failed.length ? <span className="tabular-nums">{queue.length}건 대기</span> : null}
      </button>
      {open ? (
        <Modal title="동기화 상태" onClose={() => setOpen(false)}>
          <p className="text-xs font-bold text-slate-600">
            {sync.online ? '온라인' : '오프라인'} · 대기 {queue.length}건
            {sync.lastSyncedAt ? ` · 마지막 동기화 ${formatShortDateTime(sync.lastSyncedAt)}` : ''}
          </p>
          <p className="text-[11px] text-slate-500">대기 중인 항목은 이 기기에 안전하게 저장되어 있으며, 인터넷이 연결되면 자동으로 전송됩니다.</p>
          {failed.length ? (
            <>
              <ul className="max-h-56 space-y-1.5 overflow-y-auto text-xs">
                {failed.map((e) => (
                  <li key={e.seq} className="rounded-xl border border-rose-200 bg-rose-50 p-2.5">
                    <span className="font-extrabold text-slate-900">{describe(e)}</span>
                    <span className="block text-[11px] font-bold text-rose-700">{e.error}</span>
                  </li>
                ))}
              </ul>
              <div className="flex gap-2">
                <ModalButton
                  tone="danger"
                  onClick={() => {
                    if (!confirm('서버에 반영되지 못한 내 변경을 버리고 서버 값으로 되돌릴까요? 복구할 수 없습니다.')) return
                    discardFailed().then(() => setOpen(false), toastError)
                  }}
                >
                  내 변경 버리기
                </ModalButton>
                <ModalButton
                  tone="primary"
                  onClick={() => {
                    if (!navigator.onLine) return toast('인터넷 연결을 확인해 주세요.', 'warning')
                    void syncNow('full')
                  }}
                >
                  다시 시도
                </ModalButton>
              </div>
            </>
          ) : null}
        </Modal>
      ) : null}
    </>
  )
}
