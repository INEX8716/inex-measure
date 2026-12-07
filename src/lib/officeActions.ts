import { forgetSite, localDb } from './offlineDb.ts'
import { callRpc, sb } from './supabase.ts'
import { PHOTO_BUCKET, syncNow } from './sync.ts'
import { dismissUndo, toast, toastError } from './toast.ts'
import type { SiteBundle } from './siteModel.ts'
import type { Site } from '../types/measure.ts'

export async function toggleLock(site: Site): Promise<void> {
  const lock = !site.locked
  if (lock && !confirm(`'${site.site_name}' 현장을 접수완료(잠금) 처리할까요?\n현장 앱이 읽기전용이 되고 신규·수정 표시가 초기화됩니다.`)) return
  try {
    await syncNow('flush')
    await callRpc('set_site_lock', { p_site_id: site.id, p_locked: lock })
    await syncNow('full')
    toast(
      lock
        ? `'${site.site_name}' 접수완료 처리! 현장 앱 입력이 잠금(읽기전용)되었습니다.`
        : `'${site.site_name}' 잠금이 해제되었습니다. 재전송 시 변경 행이 강조 표시됩니다.`,
      lock ? 'success' : 'warning',
    )
  } catch (error) {
    toastError(error)
  }
}

const OFFLINE = '인터넷 연결을 확인해 주세요.'
const isNetworkError = (message: string) => !navigator.onLine || /fetch|network/i.test(message)

export async function setSiteApproval(site: Site, approve: boolean): Promise<void> {
  if (!approve && !confirm(`'${site.site_name}' 현장의 정식승인을 취소하고 임시등록으로 되돌릴까요?`)) return
  try {
    await syncNow('flush')
    const { data, error } = await sb()
      .from('sites')
      .update({ origin_type: approve ? '현장등록(승인)' : '임시등록', updated_at: new Date().toISOString() })
      .eq('id', site.id)
      .select('id')
    if (error?.code === '23514') throw new Error('DB 업데이트가 필요합니다. 20261208090000_site_origin.sql을 SQL Editor에서 실행해 주세요.')
    if (error) throw new Error(isNetworkError(error.message) ? OFFLINE : error.message)
    if (!data.length) throw new Error('현장을 찾을 수 없거나 권한이 없습니다.')
    await syncNow('full')
    toast(
      approve ? `'${site.site_name}' 현장이 정식승인되었습니다.` : `'${site.site_name}' 현장이 임시등록으로 되돌려졌습니다.`,
      approve ? 'success' : 'warning',
    )
  } catch (error) {
    toastError(error)
  }
}

/** DB에 기록이 없는 파일(되돌리기용으로 남은 사진 등)까지 현장 폴더를 통째로 비운다 */
async function removeSitePhotos(siteId: string): Promise<void> {
  const bucket = sb().storage.from(PHOTO_BUCKET)
  for (;;) {
    const { data: files, error } = await bucket.list(siteId, { limit: 1000 })
    if (error) throw new Error(isNetworkError(error.message) ? OFFLINE : `사진 목록을 불러오지 못했습니다: ${error.message}`)
    if (!files.length) return
    const removed = await bucket.remove(files.map((f) => `${siteId}/${f.name}`))
    if (removed.error) throw new Error(isNetworkError(removed.error.message) ? OFFLINE : `사진을 삭제하지 못했습니다: ${removed.error.message}`)
    // 권한이 없으면 오류 없이 0건이 지워진다
    if (!removed.data.length) throw new Error('사진을 삭제할 권한이 없어 현장을 삭제하지 않았습니다.')
  }
}

/** 확인을 받고 현장을 영구 삭제한다. 삭제했으면 true. */
export async function deleteSite(site: Site): Promise<boolean> {
  try {
    if (!navigator.onLine) throw new Error(OFFLINE)
    await syncNow('full') // 확인창에 최신 건수를 보여 준다
    const db = localDb()
    const [units, rows, photos] = await Promise.all([
      db.units.where('site_id').equals(site.id).count(),
      db.measurements.where('site_id').equals(site.id).count(),
      db.photos.where('site_id').equals(site.id).count(),
    ])
    if (!confirm(`현장 '${site.site_name}'과 연결된 세대 ${units}개, 실측 ${rows}건, 사진 ${photos}장이 영구 삭제됩니다. 삭제하시겠습니까?`)) return false

    await removeSitePhotos(site.id)
    const { data, error } = await sb().from('sites').delete().eq('id', site.id).select('id')
    if (error) throw new Error(isNetworkError(error.message) ? OFFLINE : error.message)
    if (!data.length) throw new Error('이미 삭제되었거나 삭제할 권한이 없는 현장입니다.')
    dismissUndo()
    await forgetSite(site.id)
    await syncNow('full')
    toast('현장이 삭제되었습니다.', 'success')
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

export async function downloadExcel(bundles: SiteBundle[]): Promise<void> {
  if (!bundles.length) return toast('일괄 다운로드할 현장을 1개 이상 선택해 주세요.', 'warning')
  try {
    const { exportExcel } = await import('../utils/excelExport.ts')
    await exportExcel(bundles)
    toast(bundles.length === 1 ? `'${bundles[0].site.site_name}' 엑셀이 다운로드되었습니다.` : `${bundles.length}개 현장 통합 엑셀이 다운로드되었습니다.`, 'success')
  } catch (error) {
    console.error(error)
    toast('엑셀 생성 중 오류가 발생했습니다.', 'error')
  }
}
