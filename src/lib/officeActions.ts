import { callRpc } from './supabase.ts'
import { syncNow } from './sync.ts'
import { toast, toastError } from './toast.ts'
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
