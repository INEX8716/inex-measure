import type { Site } from '../types/measure.ts'

export function StatusBadge({ site }: { site: Site }) {
  const tone = site.locked
    ? 'bg-rose-100 text-rose-800'
    : site.status === '수정허용'
      ? 'bg-amber-100 text-amber-900'
      : site.status === '접수대기'
        ? 'bg-emerald-100 text-emerald-800'
        : 'bg-slate-200 text-slate-700'
  return (
    <span className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold whitespace-nowrap ${tone}`}>
      {site.locked ? '접수완료·잠금' : site.status}
      {site.submission_round > 0 ? ` (${site.submission_round}차)` : ''}
    </span>
  )
}
