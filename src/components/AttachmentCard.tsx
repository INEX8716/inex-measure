import { Download } from 'lucide-react'
import { useState } from 'react'
import { formatShortDateTime } from '../lib/format.ts'
import { deletePhotos } from '../lib/offlineDb.ts'
import { getPhotoBlob } from '../lib/photo.ts'
import { toastError } from '../lib/toast.ts'
import { ROLE_META, isRole } from '../types/profile.ts'
import type { Photo } from '../types/measure.ts'
import { badgeOf, isImageName, mimeOf } from '../utils/attachments.ts'
import { downloadBlob } from '../utils/download.ts'
import { PhotoThumb, PhotoViewer } from './PhotoMarkupModal.tsx'

/** 올린 사람이 지정한 형식을 믿지 않고 확장자로 형식을 다시 정한다 */
async function safeBlob(photo: Photo): Promise<Blob> {
  return new Blob([await getPhotoBlob(photo)], { type: mimeOf(photo.file_name) })
}

async function downloadAttachment(photo: Photo): Promise<void> {
  try {
    downloadBlob(await safeBlob(photo), photo.file_name)
  } catch (error) {
    toastError(error)
  }
}

async function openPdf(photo: Photo): Promise<void> {
  const tab = window.open('', '_blank') // 내려받은 뒤에 열면 팝업으로 차단된다
  if (!tab) return downloadAttachment(photo)
  try {
    const url = URL.createObjectURL(await safeBlob(photo))
    tab.location.href = url
    setTimeout(() => URL.revokeObjectURL(url), 5 * 60_000)
  } catch (error) {
    tab.close()
    toastError(error)
  }
}

type Props = { photo: Photo; tag: string; editable: boolean }

/** 사진 또는 PDF·엑셀 등 첨부파일 한 건 */
export function AttachmentCard({ photo, tag, editable }: Props) {
  const [open, setOpen] = useState(false)
  const image = isImageName(photo.file_name)
  const badge = badgeOf(photo.file_name)
  const role = photo.uploader_role && isRole(photo.uploader_role) ? ROLE_META[photo.uploader_role].label : ''
  const button = 'flex flex-1 items-center justify-center gap-0.5 rounded-lg border px-1.5 py-1.5 text-[10px] font-extrabold whitespace-nowrap'

  return (
    <div className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white">
      {image ? (
        <PhotoThumb photo={photo} editable={editable} className="h-28 w-full" />
      ) : (
        <div className="flex h-28 w-full flex-col items-center justify-center gap-2 bg-slate-100 px-2">
          <span className={`rounded-lg px-3 py-1.5 text-sm font-extrabold text-white ${badge.tone}`}>{badge.label}</span>
          <span className="line-clamp-2 text-center text-[11px] font-extrabold break-all text-slate-800">{photo.file_name}</span>
        </div>
      )}
      <div className="flex-1 space-y-0.5 p-2">
        <p className="truncate text-[11px] font-extrabold text-slate-800">{tag}</p>
        <p className="text-[10px] font-semibold text-slate-500" title={role}>
          업로드: {photo.uploader_name || '-'} · {formatShortDateTime(photo.created_at)}
        </p>
      </div>
      <div className="flex flex-wrap gap-1 p-2 pt-0">
        {image ? (
          <button type="button" onClick={() => setOpen(true)} className={`${button} border-slate-300 bg-white text-slate-700`}>
            {editable ? '확대/마킹' : '확대'}
          </button>
        ) : null}
        {badge.label === 'PDF' ? (
          <button type="button" onClick={() => void openPdf(photo)} className={`${button} border-slate-300 bg-white text-slate-700`}>
            열기
          </button>
        ) : null}
        <button type="button" onClick={() => void downloadAttachment(photo)} className={`${button} border-sky-300 bg-sky-50 text-sky-800`}>
          <Download className="h-3 w-3" /> 다운로드
        </button>
        {!image && editable ? (
          <button
            type="button"
            onClick={() => {
              if (confirm(`'${photo.file_name}' 파일을 삭제할까요? 되돌릴 수 없습니다.`)) deletePhotos([photo]).catch(toastError)
            }}
            className={`${button} border-rose-200 bg-white text-rose-700`}
          >
            삭제
          </button>
        ) : null}
      </div>
      {open ? <PhotoViewer photo={photo} editable={editable} onClose={() => setOpen(false)} /> : null}
    </div>
  )
}
