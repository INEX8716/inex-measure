import type { Site } from '../types/measure.ts'

export const OFFICE_FILTERS = ['전체', '작성중', '접수대기', '수정허용', '접수완료(잠금)'] as const
export type OfficeFilter = (typeof OFFICE_FILTERS)[number]

export function matchesOfficeFilter(site: Pick<Site, 'locked' | 'status'>, filter: OfficeFilter): boolean {
  if (filter === '전체') return true
  if (filter === '접수완료(잠금)') return site.locked
  return !site.locked && site.status === filter
}
