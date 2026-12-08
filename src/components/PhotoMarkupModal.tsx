import { Download, Trash2, X } from 'lucide-react'
import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import { canvasToJpeg, getPhotoBlob, loadImage, usePhotoUrl } from '../lib/photo.ts'
import { deletePhotos, replacePhotoBlob } from '../lib/offlineDb.ts'
import { toast, toastError } from '../lib/toast.ts'
import type { Photo } from '../types/measure.ts'
import { downloadBlob } from '../utils/download.ts'

type MarkupProps = {
  load: () => Promise<Blob>
  fileName: string
  onClose: () => void
  /** 없으면 보기 전용 */
  onSave?: (blob: Blob) => Promise<void> | void
  onDelete?: () => void
}

/** 사진 확대 + 손가락/마우스 빨간 마킹 */
export function PhotoMarkupModal({ load, fileName, onClose, onSave, onDelete }: MarkupProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const loadRef = useRef(load)
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | string>('loading')
  const [dirty, setDirty] = useState(false)

  const redraw = useCallback(() => {
    const canvas = canvasRef.current
    const img = imageRef.current
    if (!canvas || !img) return
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0)
    ctx.strokeStyle = '#ef4444'
    ctx.lineWidth = Math.max(4, Math.round(img.naturalWidth / 120))
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    setDirty(false)
  }, [])

  useEffect(() => {
    let active = true
    loadRef
      .current()
      .then(loadImage)
      .then(
        (img) => {
          if (!active) return
          imageRef.current = img
          redraw()
          setStatus('ready')
        },
        (e: Error) => active && setStatus(e.message),
      )
    return () => {
      active = false
    }
  }, [redraw])

  const point = (e: PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    return [
      (e.clientX - rect.left) * (e.currentTarget.width / rect.width),
      (e.clientY - rect.top) * (e.currentTarget.height / rect.height),
    ] as const
  }
  const start = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!onSave || status !== 'ready') return
    e.currentTarget.setPointerCapture(e.pointerId)
    const ctx = e.currentTarget.getContext('2d')!
    ctx.beginPath()
    ctx.moveTo(...point(e))
    setDirty(true)
  }
  const move = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!e.currentTarget.hasPointerCapture(e.pointerId)) return
    const ctx = e.currentTarget.getContext('2d')!
    ctx.lineTo(...point(e))
    ctx.stroke()
  }

  async function save() {
    if (!onSave || !canvasRef.current) return
    setStatus('saving')
    try {
      await onSave(await canvasToJpeg(canvasRef.current, 0.85))
      toast('사진 마킹이 저장되었습니다.', 'success')
      onClose()
    } catch (error) {
      setStatus('ready')
      toastError(error)
    }
  }

  /** 마킹한 내용이 있으면 보이는 그대로, 없으면 저장된 사진을 받는다 */
  async function download() {
    try {
      const blob = dirty && canvasRef.current ? await canvasToJpeg(canvasRef.current, 0.95) : await load()
      downloadBlob(blob, /\.\w+$/.test(fileName) ? fileName : `${fileName}.jpg`)
    } catch (error) {
      toastError(error)
    }
  }

  const button = 'rounded-xl px-3 py-2 text-xs font-extrabold disabled:opacity-40'
  return (
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/90 p-3">
      <div className="flex max-h-[94dvh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-3">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold">사진 보기{onSave ? ' · 손글씨 마킹' : ''}</h3>
            <p className="truncate text-[11px] text-slate-400">{fileName}</p>
          </div>
          <button type="button" onClick={onClose} aria-label="닫기" className="p-1.5 text-slate-400 hover:text-white">
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex min-h-40 flex-1 items-center justify-center overflow-hidden bg-black p-3">
          {status === 'ready' || status === 'saving' ? null : (
            <p className="text-xs font-bold text-slate-400">{status === 'loading' ? '사진 불러오는 중...' : status}</p>
          )}
          <canvas
            ref={canvasRef}
            onPointerDown={start}
            onPointerMove={move}
            className={`max-h-[62dvh] max-w-full touch-none rounded-xl ${onSave ? 'cursor-crosshair' : ''} ${status === 'ready' || status === 'saving' ? '' : 'hidden'}`}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 p-3.5">
          <div className="flex flex-wrap gap-2">
            {onDelete ? (
              <button type="button" onClick={onDelete} className={`${button} flex items-center gap-1 bg-slate-800 text-rose-300`}>
                <Trash2 className="h-4 w-4" /> 이 파일 삭제
              </button>
            ) : null}
            <button type="button" onClick={() => void download()} disabled={status !== 'ready'} className={`${button} flex items-center gap-1 bg-sky-700`}>
              <Download className="h-4 w-4" /> 원본/마킹 이미지 다운로드
            </button>
          </div>
          {onSave ? (
            <div className="flex shrink-0 gap-2">
              <button type="button" onClick={redraw} disabled={!dirty} className={`${button} bg-slate-800`}>
                지우기
              </button>
              <button type="button" onClick={() => void save()} disabled={!dirty || status !== 'ready'} className={`${button} bg-rose-600`}>
                마킹 저장
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  )
}

export function PhotoViewer({ photo, editable, onClose }: { photo: Photo; editable: boolean; onClose: () => void }) {
  return (
    <PhotoMarkupModal
      load={() => getPhotoBlob(photo)}
      fileName={photo.file_name}
      onClose={onClose}
      onSave={editable ? (blob) => replacePhotoBlob(photo, blob) : undefined}
      onDelete={
        editable
          ? () => {
              if (!confirm('이 사진을 삭제할까요? 되돌릴 수 없습니다.')) return
              onClose()
              deletePhotos([photo]).catch(toastError)
            }
          : undefined
      }
    />
  )
}

/** 이미 저장된 사진의 썸네일. 누르면 마킹 창이 열리고 저장 즉시 덮어쓴다. */
export function PhotoThumb({ photo, className, editable }: { photo: Photo; className: string; editable: boolean }) {
  const url = usePhotoUrl(photo)
  const [open, setOpen] = useState(false)
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} aria-label={photo.file_name} className={`overflow-hidden bg-slate-200 ${className}`}>
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      </button>
      {open ? <PhotoViewer photo={photo} editable={editable} onClose={() => setOpen(false)} /> : null}
    </>
  )
}
