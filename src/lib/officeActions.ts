import { deletePhotos, forgetSite, localDb } from './offlineDb.ts'
import { callRpc, sb } from './supabase.ts'
import { PHOTO_BUCKET, pullLatest, syncNow } from './sync.ts'
import { dismissUndo, toast, toastError } from './toast.ts'
import { siteTotals, type SiteBundle } from './siteModel.ts'
import { loadBundles } from './useLive.ts'
import type { DraftItem, Measurement, ScreenOptions, Site } from '../types/measure.ts'

export async function toggleLock(site: Site): Promise<void> {
  const lock = !site.locked
  try {
    if (lock) {
      const rows = await localDb().measurements.where('site_id').equals(site.id).toArray()
      const unverified = rows.filter((m) => !m.is_verified).length
      const warning = unverified ? `\n\n⚠ 복사 후 확인하지 않은 미검토 치수가 ${unverified}건 있습니다.` : ''
      if (!confirm(`'${site.site_name}' 현장을 접수완료(잠금) 처리할까요?\n현장 앱이 읽기전용이 되고 신규·수정 표시가 초기화됩니다.${warning}`)) return
    }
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

/** 서버에 바로 반영하고 결과를 받아 온다 (오프라인 큐를 거치지 않음) */
async function updateSite(site: Site, patch: Partial<Site>): Promise<void> {
  const { data, error } = await sb()
    .from('sites')
    .update({ ...patch, updated_at: new Date().toISOString() })
    .eq('id', site.id)
    .select('id')
  if (error?.code === '23514' || error?.code === 'PGRST204') throw new Error('DB 업데이트가 필요합니다. 안내받은 SQL을 Supabase SQL Editor에서 실행해 주세요.')
  if (error) throw new Error(isNetworkError(error.message) ? OFFLINE : error.message)
  if (!data.length) throw new Error('현장을 찾을 수 없거나 권한이 없습니다.')
  await syncNow('full')
}

export async function setSiteApproval(site: Site, approve: boolean): Promise<void> {
  if (!approve && !confirm(`'${site.site_name}' 현장의 정식승인을 취소하고 임시등록으로 되돌릴까요?`)) return
  try {
    await syncNow('flush')
    await updateSite(site, { origin_type: approve ? '현장등록(승인)' : '임시등록' })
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

async function siteCounts(siteId: string): Promise<string> {
  await syncNow('full') // 확인창에 최신 건수를 보여 준다
  const db = localDb()
  const [units, rows, files] = await Promise.all([
    db.units.where('site_id').equals(siteId).count(),
    db.measurements.where('site_id').equals(siteId).count(),
    db.photos.where('site_id').equals(siteId).count(),
  ])
  return `세대 ${units}개, 실측 ${rows}건, 첨부파일 ${files}개`
}

/** 확인을 받고 현장을 휴지통으로 옮긴다. 옮겼으면 true. */
export async function trashSite(site: Site): Promise<boolean> {
  try {
    if (!navigator.onLine) throw new Error(OFFLINE)
    const counts = await siteCounts(site.id)
    if (!confirm(`현장 '${site.site_name}' (${counts})을 휴지통으로 옮길까요?\n휴지통에서 다시 복구할 수 있습니다.`)) return false
    await updateSite(site, { deleted_at: new Date().toISOString() })
    dismissUndo()
    toast(`'${site.site_name}' 현장을 휴지통으로 옮겼습니다.`, 'success')
    return true
  } catch (error) {
    toastError(error)
    return false
  }
}

export async function restoreSite(site: Site): Promise<void> {
  try {
    await updateSite(site, { deleted_at: null })
    toast(`'${site.site_name}' 현장을 복구했습니다.`, 'success')
  } catch (error) {
    toastError(error)
  }
}

/** 휴지통의 현장을 사진·첨부파일까지 영구 삭제한다 */
export async function purgeSite(site: Site): Promise<void> {
  try {
    if (!navigator.onLine) throw new Error(OFFLINE)
    const counts = await siteCounts(site.id)
    const latest = await localDb().sites.get(site.id)
    if (!latest?.deleted_at) throw new Error('다른 사람이 이미 복구했거나 삭제한 현장입니다.')
    if (!confirm(`현장 '${site.site_name}'과 연결된 ${counts}가 영구 삭제됩니다. 복구할 수 없습니다. 삭제하시겠습니까?`)) return
    await removeSitePhotos(site.id)
    const { data, error } = await sb().from('sites').delete().eq('id', site.id).select('id')
    if (error) throw new Error(isNetworkError(error.message) ? OFFLINE : error.message)
    if (!data.length) throw new Error('이미 삭제되었거나 삭제할 권한이 없는 현장입니다.')
    await forgetSite(site.id)
    await syncNow('full')
    toast('현장이 영구 삭제되었습니다.', 'success')
  } catch (error) {
    toastError(error)
  }
}

/** 확인을 받고 현장의 첨부파일을 모두 삭제한다 */
export async function deleteAllFiles(site: Site): Promise<void> {
  try {
    if (navigator.onLine) await syncNow('full')
    const photos = await localDb().photos.where('site_id').equals(site.id).toArray()
    if (!photos.length) return toast('삭제할 첨부파일이 없습니다.', 'warning')
    if (!confirm(`'${site.site_name}' 현장의 첨부파일 ${photos.length}개(사진·문서)를 모두 삭제할까요? 되돌릴 수 없습니다.`)) return
    dismissUndo()
    await deletePhotos(photos)
    toast(`첨부파일 ${photos.length}개를 삭제했습니다.`, 'success')
  } catch (error) {
    toastError(error)
  }
}

export type OfficePatch = Partial<Omit<DraftItem, 'options'> & { options: Partial<ScreenOptions>; is_verified: boolean }>

/** 사무실이 실측 행을 고친다. 바뀐 항목마다 수정 이력이 남는다. 실패하면 throw. */
export async function officeUpdateRow(row: Measurement, patch: OfficePatch): Promise<void> {
  // 아직 서버에 안 올라간 행일 수 있으므로 먼저 보낸다
  await syncNow('flush')
  await callRpc('office_update_measurement', { p_id: row.id, p_patch: patch })
  await syncNow('full')
  toast('사무실 직접 수정 완료 · 이력 기록됨')
}

export async function downloadExcel(bundles: SiteBundle[]): Promise<void> {
  if (!bundles.length) return toast('일괄 다운로드할 현장을 1개 이상 선택해 주세요.', 'warning')
  try {
    if (!(await pullLatest()) && !confirm('서버의 최신 치수를 확인하지 못했습니다.\n이 기기에 저장된 값은 예전 값일 수 있습니다. 그래도 엑셀을 받을까요?')) return
    // 방금 받은 값으로 다시 만든다
    const ids = bundles.map((b) => b.site.id)
    const latest = await loadBundles()
    bundles = ids.flatMap((id) => latest.find((b) => b.site.id === id) ?? [])
    if (bundles.length < ids.length) return toast('삭제된 현장이 포함되어 있습니다. 다시 선택해 주세요.', 'warning')
    const warnings = bundles.flatMap((b) => {
      const { unverified, unsent } = siteTotals(b)
      const parts = [unverified ? `미검토 ${unverified}건` : '', unsent ? `현장에서 아직 전송하지 않은 행 ${unsent}건` : ''].filter(Boolean)
      return parts.length ? `- ${b.site.site_name}: ${parts.join(', ')}` : []
    })
    if (warnings.length && !confirm(`확인되지 않은 치수가 포함되어 있습니다.\n${warnings.join('\n')}\n\n그래도 엑셀을 받을까요?`)) return
    const { exportExcel } = await import('../utils/excelExport.ts')
    await exportExcel(bundles)
    toast(bundles.length === 1 ? `'${bundles[0].site.site_name}' 엑셀이 다운로드되었습니다.` : `${bundles.length}개 현장 통합 엑셀이 다운로드되었습니다.`, 'success')
  } catch (error) {
    console.error(error)
    toast('엑셀 생성 중 오류가 발생했습니다.', 'error')
  }
}
