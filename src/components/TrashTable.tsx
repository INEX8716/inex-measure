import { useState } from 'react'
import { formatShortDateTime } from '../lib/format.ts'
import { purgeSite, restoreSite } from '../lib/officeActions.ts'
import type { SiteBundle } from '../lib/siteModel.ts'

export function TrashTable({ bundles }: { bundles: SiteBundle[] }) {
  const [busy, setBusy] = useState(false)
  async function run(work: Promise<void>) {
    setBusy(true)
    await work
    setBusy(false)
  }
  const button = 'rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold whitespace-nowrap disabled:opacity-50'
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[640px] border-collapse text-left text-xs">
        <thead>
          <tr className="bg-slate-900 font-extrabold text-white">
            <th className="p-3">현장명</th>
            <th className="p-3">건설사</th>
            <th className="p-3">삭제일시</th>
            <th className="p-3 text-right">관리 작업</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {bundles.length === 0 ? (
            <tr>
              <td colSpan={4} className="px-4 py-16 text-center font-bold text-slate-400">
                휴지통이 비어 있습니다.
              </td>
            </tr>
          ) : null}
          {bundles.map(({ site }) => (
            <tr key={site.id} className="hover:bg-slate-50">
              <td className="p-3 text-sm font-extrabold text-slate-900">{site.site_name}</td>
              <td className="p-3 font-bold text-slate-600">{site.builder || '-'}</td>
              <td className="p-3 font-bold text-slate-600 tabular-nums">{formatShortDateTime(site.deleted_at ?? '')}</td>
              <td className="p-3">
                <div className="flex justify-end gap-1.5">
                  <button type="button" disabled={busy} onClick={() => void run(restoreSite(site))} className={`${button} border-emerald-600 bg-emerald-600 text-white`}>
                    복구
                  </button>
                  <button type="button" disabled={busy} onClick={() => void run(purgeSite(site))} className={`${button} border-rose-300 bg-white text-rose-700 hover:bg-rose-50`}>
                    영구 삭제
                  </button>
                </div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
