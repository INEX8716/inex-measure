import { Download, Hand, Pencil, Trash2, X, ZoomIn, ZoomOut } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { canvasToJpeg, getPhotoBlob, loadImage, usePhotoUrl } from '../lib/photo.ts'
import { deletePhotos, replacePhotoBlob } from '../lib/offlineDb.ts'
import { usePhotoCanvas } from '../lib/usePhotoCanvas.ts'
import { useBackClose } from '../lib/useBackClose.ts'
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

/** 대화면 사진 보기: 휠·핀치 확대, 화면 이동, 빨간 펜 마킹 */
export function PhotoMarkupModal({ load, fileName, onClose, onSave, onDelete }: MarkupProps) {
  useBackClose(onClose)
  const { canvasRef, areaRef, view, mode, setMode, dirty, panning, setImage, clear, ...zoom } = usePhotoCanvas(!!onSave)
  const loadRef = useRef(load)
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving' | string>('loading')

  useEffect(() => {
    let active = true
    loadRef
      .current()
      .then(loadImage)
      .then(
        (img) => {
          if (!active) return
          setImage(img)
          setStatus('ready')
        },
        (e: Error) => active && setStatus(e.message),
      )
    return () => {
      active = false
    }
  }, [setImage])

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

  const button = 'min-h-[44px] rounded-xl px-3 py-2 text-xs font-extrabold disabled:opacity-40'
  const tool = 'flex min-h-[44px] min-w-[44px] items-center justify-center gap-1 rounded-lg px-2.5 text-xs font-extrabold whitespace-nowrap disabled:opacity-40'
  const ready = status === 'ready' || status === 'saving'
  return createPortal(
    <div role="dialog" aria-modal="true" className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/90">
      <div className="flex h-[90dvh] w-[95vw] max-w-5xl flex-col overflow-hidden rounded-3xl border border-slate-700 bg-slate-900 text-white shadow-2xl">
        <div className="flex items-center justify-between gap-2 border-b border-slate-800 px-4 py-2">
          <div className="min-w-0">
            <h3 className="text-sm font-extrabold">사진 보기{onSave ? ' · 손글씨 마킹' : ''}</h3>
            <p className="truncate text-xs text-slate-400">{fileName}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="닫기"
            className="flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-xl text-slate-400 hover:text-white"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 px-3 py-2">
          {onSave ? (
            <div className="flex rounded-xl bg-slate-800 p-0.5">
              <button type="button" aria-pressed={mode === 'pen'} onClick={() => setMode('pen')} className={`${tool} ${mode === 'pen' ? 'bg-rose-600' : 'text-slate-300'}`}>
                <Pencil className="h-4 w-4" /> 펜 마킹
              </button>
              <button type="button" aria-pressed={mode === 'pan'} onClick={() => setMode('pan')} className={`${tool} ${mode === 'pan' ? 'bg-indigo-600' : 'text-slate-300'}`}>
                <Hand className="h-4 w-4" /> 화면 이동
              </button>
            </div>
          ) : null}
          <div className="ml-auto flex items-center gap-1">
            <button type="button" aria-label="축소" disabled={!zoom.canZoomOut} onClick={zoom.zoomOut} className={`${tool} bg-slate-800`}>
              <ZoomOut className="h-4 w-4" />
            </button>
            <button type="button" title="100%로 초기화" onClick={zoom.resetView} className={`${tool} w-14 bg-slate-800 tabular-nums`}>
              {Math.round(view.scale * 100)}%
            </button>
            <button type="button" aria-label="확대" disabled={!zoom.canZoomIn} onClick={zoom.zoomIn} className={`${tool} bg-slate-800`}>
              <ZoomIn className="h-4 w-4" />
            </button>
          </div>
        </div>
        <div
          ref={areaRef}
          {...(status === 'ready' ? zoom.areaHandlers : {})}
          className={`relative min-h-0 flex-1 touch-none overflow-hidden bg-black select-none ${panning ? 'cursor-grabbing' : mode === 'pan' ? 'cursor-grab' : 'cursor-crosshair'}`}
        >
          {ready ? null : (
            <p className="absolute inset-0 flex items-center justify-center text-xs font-bold text-slate-400">
              {status === 'loading' ? '사진 불러오는 중...' : status}
            </p>
          )}
          <canvas
            ref={canvasRef}
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
            className={`pointer-events-none absolute inset-0 m-auto max-h-full max-w-full ${view.smooth ? 'transition-transform duration-100' : ''} ${ready ? '' : 'invisible'}`}
          />
        </div>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-800 p-2.5">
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
              <button type="button" onClick={clear} disabled={!dirty} className={`${button} bg-slate-800`}>
                지우기
              </button>
              <button type="button" onClick={() => void save()} disabled={!dirty || status !== 'ready'} className={`${button} bg-rose-600`}>
                마킹 저장
              </button>
            </div>
          ) : null}
        </div>
      </div>
    </div>,
    document.body,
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
