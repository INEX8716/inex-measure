import { liveQuery } from 'dexie'
import { useCallback, useEffect, useRef, useState } from 'react'
import { localDb, type SheetDraft } from './offlineDb.ts'
import { toastError } from './toast.ts'

export type { SheetDraft }

/** 같은 대상을 다시 열면 같은 임시 저장을 이어 쓴다 */
export function draftId(siteId: string, target: { rowId?: string; unitName: string; multi?: boolean }): string {
  return `${siteId}:${target.rowId ? `row:${target.rowId}` : `${target.multi ? 'multi' : 'new'}:${target.unitName.replace(/\s+/g, '')}`}`
}

/** 이 현장에서 저장하지 않고 닫힌 입력. 최근 것이 먼저. */
export function useDrafts(siteId: string): SheetDraft[] {
  const [drafts, setDrafts] = useState<SheetDraft[]>([])
  useEffect(() => {
    const sub = liveQuery(() => localDb().drafts.where('site_id').equals(siteId).toArray()).subscribe({
      next: (list) => setDrafts(list.sort((a, b) => b.saved_at.localeCompare(a.saved_at))),
      error: (e) => console.error(e),
    })
    return () => sub.unsubscribe()
  }, [siteId])
  return drafts
}

export async function deleteDraft(id: string): Promise<void> {
  await localDb().drafts.delete(id)
}

const SAVE_DELAY_MS = 400

/**
 * 입력 중인 내용을 기기에 계속 임시 저장한다. draft가 null이면(아직 바꾼 것이 없으면) 저장하지 않는다.
 * 앱이 갑자기 꺼지거나, 뒤로가기·잠금으로 창이 닫혀도 남는다.
 * 저장을 마쳤거나 사용자가 버리기로 했을 때 돌려받은 함수를 부르면 임시 저장을 지우고 더 이상 저장하지 않는다.
 */
export function useDraftAutosave(id: string, draft: Omit<SheetDraft, 'id' | 'saved_at'> | null): () => Promise<void> {
  const latest = useRef(draft)
  const finished = useRef(false)
  const unsaved = useRef(false)
  // 값이 실제로 바뀐 렌더에서만 저장한다 (사진은 개수와 마지막 사진으로 비교)
  const key = draft ? JSON.stringify({ ...draft, photos: draft.photos.length }) : ''
  const lastPhoto = draft?.photos.at(-1)

  const flush = useCallback(() => {
    if (finished.current || !unsaved.current || !latest.current) return
    unsaved.current = false
    localDb()
      .drafts.put({ ...latest.current, id, saved_at: new Date().toISOString() })
      .catch(toastError)
  }, [id])

  useEffect(() => {
    latest.current = draft
  })

  useEffect(() => {
    if (!key) return
    unsaved.current = true
    const timer = window.setTimeout(flush, SAVE_DELAY_MS)
    return () => clearTimeout(timer)
  }, [key, lastPhoto, flush])

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === 'hidden') flush()
    }
    document.addEventListener('visibilitychange', onHide)
    window.addEventListener('pagehide', flush)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      window.removeEventListener('pagehide', flush)
      flush()
    }
  }, [flush])

  return useCallback(async () => {
    finished.current = true
    await localDb().drafts.delete(id)
  }, [id])
}
