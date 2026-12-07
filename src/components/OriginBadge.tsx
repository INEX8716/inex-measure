import { setSiteApproval } from '../lib/officeActions.ts'
import type { Site } from '../types/measure.ts'

const TONES: Record<Site['origin_type'], string> = {
  사무실배포: 'bg-indigo-100 text-indigo-800',
  임시등록: 'bg-amber-100 text-amber-800',
  '현장등록(승인)': 'bg-emerald-100 text-emerald-800',
}

export function OriginBadge({ site }: { site: Site }) {
  return <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${TONES[site.origin_type]}`}>{site.origin_type}</span>
}

/** 사무실 전용: 임시등록 현장의 정식승인 / 승인취소 */
export function ApprovalButton({ site }: { site: Site }) {
  if (site.origin_type === '사무실배포') return null
  const approve = site.origin_type === '임시등록'
  return (
    <button
      type="button"
      onClick={() => void setSiteApproval(site, approve)}
      className={`rounded-md border px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap ${
        approve ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-100'
      }`}
    >
      {approve ? '정식승인' : '승인취소'}
    </button>
  )
}
