import { Bell, FileSpreadsheet, PlusCircle, Search, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ApprovalButton, OriginBadge } from '../components/OriginBadge.tsx'
import { SiteModal } from '../components/SiteModal.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { TrashTable } from '../components/TrashTable.tsx'
import { assigneeNames, useFieldUsers } from '../lib/fieldUsers.ts'
import { formatShortDateTime } from '../lib/format.ts'
import type { NotificationsApi } from '../lib/notifications.ts'
import { downloadExcel, toggleLock } from '../lib/officeActions.ts'
import { siteTotals } from '../lib/siteModel.ts'
import { useBundles, useTrash } from '../lib/useLive.ts'
import { matchesOfficeFilter, OFFICE_FILTERS, type OfficeFilter } from '../utils/siteFilter.ts'

type OfficeBoardProps = {
  notifications: NotificationsApi
  onOpenDetail: (siteId: string) => void
}

export function OfficeBoard({ notifications, onOpenDetail }: OfficeBoardProps) {
  const bundles = useBundles()
  const trash = useTrash()
  const fieldUsers = useFieldUsers()
  const [showTrash, setShowTrash] = useState(false)
  const [filter, setFilter] = useState<OfficeFilter>('전체')
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>([])
  const [creating, setCreating] = useState(false)
  const [bellOpen, setBellOpen] = useState(false)
  const bellRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!bellOpen) return
    const onOutside = (event: MouseEvent | TouchEvent) => {
      if (bellRef.current && !bellRef.current.contains(event.target as Node)) setBellOpen(false)
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setBellOpen(false)
    }
    document.addEventListener('mousedown', onOutside)
    document.addEventListener('touchstart', onOutside)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('mousedown', onOutside)
      document.removeEventListener('touchstart', onOutside)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [bellOpen])

  const allBundles = bundles ?? []
  const q = search.trim().toLowerCase()
  const filtered = allBundles.filter(
    ({ site }) =>
      matchesOfficeFilter(site, filter) &&
      [site.site_name, site.builder, site.installer_name, ...assigneeNames(site.assignee_ids, fieldUsers)].some((v) =>
        (v ?? '').toLowerCase().includes(q),
      ),
  )
  // 화면에 보이는 현장만 일괄 대상이 된다
  const chosen = filtered.filter((b) => selected.includes(b.site.id))
  const allChecked = filtered.length > 0 && chosen.length === filtered.length
  const unread = notifications.unread.length

  const rowButton = 'rounded-lg border px-2.5 py-1.5 text-[11px] font-extrabold whitespace-nowrap'
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-extrabold text-slate-900">사무실 실측 접수 현황판</h1>
          <p className="mt-0.5 text-xs font-medium text-slate-500">현장 배포, 접수 잠금 제어, 다중 현장 일괄 엑셀 출력 및 접수 알림을 관리합니다.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div ref={bellRef} className="relative">
            <button
              type="button"
              aria-expanded={bellOpen}
              onClick={() => setBellOpen(!bellOpen)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3 py-2.5 text-xs font-extrabold text-slate-800 shadow-sm hover:bg-slate-100"
            >
              <Bell className={`h-4 w-4 ${unread ? 'text-rose-600' : 'text-slate-500'}`} />
              접수 알림
              {unread ? <span className="rounded-full bg-rose-600 px-1.5 py-0.5 text-[10px] text-white tabular-nums">{unread}</span> : null}
            </button>
            {bellOpen ? (
              <div className="absolute top-12 left-0 z-30 w-80 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl sm:right-0 sm:left-auto sm:w-96">
                <div className="flex items-center justify-between bg-slate-900 px-4 py-2.5 text-white">
                  <span className="text-xs font-extrabold">최근 실측 접수 알림</span>
                  <button
                    type="button"
                    onClick={() => void notifications.markRead(notifications.unread.map((n) => n.id))}
                    className="text-[11px] font-bold text-indigo-300 hover:underline"
                  >
                    모두 읽음
                  </button>
                </div>
                <div className="max-h-64 divide-y divide-slate-100 overflow-y-auto">
                  {notifications.items.length === 0 ? <p className="p-4 text-center text-xs font-bold text-slate-400">알림이 없습니다.</p> : null}
                  {notifications.items.map((n) => (
                    <button
                      key={n.id}
                      type="button"
                      onClick={() => {
                        if (!n.is_read) void notifications.markRead([n.id])
                        setBellOpen(false)
                        onOpenDetail(n.site_id)
                      }}
                      className={`block w-full p-3 text-left hover:bg-indigo-50 ${n.is_read ? '' : 'bg-rose-50'}`}
                    >
                      <span className="flex items-center justify-between gap-2">
                        <span className="text-xs font-extrabold text-slate-900">
                          {n.site_name} ({n.round}차)
                        </span>
                        <span className="text-[10px] font-bold text-slate-400 tabular-nums">{formatShortDateTime(n.created_at)}</span>
                      </span>
                      <span className="mt-0.5 block text-[11px] font-semibold text-slate-600">{n.message}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => void downloadExcel(chosen)}
            className="flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-emerald-700"
          >
            <FileSpreadsheet className="h-4 w-4" />
            선택 현장 일괄 엑셀 ({chosen.length})
          </button>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-extrabold text-white shadow-sm hover:bg-indigo-700"
          >
            <PlusCircle className="h-4 w-4" />새 현장 생성 및 배포
          </button>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
        <div className="no-scrollbar flex max-w-full items-center gap-1.5 overflow-x-auto">
          {OFFICE_FILTERS.map((f) => {
            const count = allBundles.filter(({ site }) => matchesOfficeFilter(site, f)).length
            return (
              <button
                key={f}
                type="button"
                onClick={() => {
                  setFilter(f)
                  setShowTrash(false)
                }}
                className={`shrink-0 rounded-xl px-3 py-1.5 text-xs font-extrabold whitespace-nowrap ${!showTrash && filter === f ? 'bg-slate-900 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
              >
                {f} ({count})
              </button>
            )
          })}
          <button
            type="button"
            onClick={() => setShowTrash(true)}
            className={`flex shrink-0 items-center gap-1 rounded-xl px-3 py-1.5 text-xs font-extrabold whitespace-nowrap ${showTrash ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'}`}
          >
            <Trash2 className="h-3.5 w-3.5" /> 휴지통 ({trash.length})
          </button>
        </div>
        <div className="relative w-full sm:w-72">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="현장명, 건설사, 시공자 검색..."
            className="w-full rounded-xl border border-slate-300 py-2 pr-3 pl-9 text-xs font-bold focus:border-indigo-500 focus:outline-none"
          />
        </div>
      </div>

      {showTrash ? <TrashTable bundles={trash} /> : null}
      <div className={`overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm ${showTrash ? 'hidden' : ''}`}>
        <table className="w-full min-w-[1040px] border-collapse text-left text-xs">
          <thead>
            <tr className="bg-slate-900 font-extrabold text-white">
              <th className="w-10 p-3 text-center">
                <input
                  type="checkbox"
                  aria-label="전체 선택"
                  checked={allChecked}
                  onChange={(e) => setSelected(e.target.checked ? filtered.map((b) => b.site.id) : [])}
                  className="h-4 w-4"
                />
              </th>
              <th className="p-3">상태 / 차수</th>
              <th className="p-3">배포구분</th>
              <th className="p-3">현장명 / 건설사</th>
              <th className="p-3">시공일 / 출하</th>
              <th className="p-3">담당 실측자</th>
              <th className="p-3">참여 실측자</th>
              <th className="p-3 text-right">총수량</th>
              <th className="p-3 text-right">관리 작업</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filtered.length === 0 ? (
              <tr>
                <td colSpan={9} className="px-4 py-16 text-center font-bold text-slate-400">
                  {!bundles ? '불러오는 중...' : bundles.length ? '조건에 맞는 현장이 없습니다.' : "'새 현장 생성 및 배포'로 첫 현장을 등록해 주세요."}
                </td>
              </tr>
            ) : null}
            {filtered.map((bundle) => {
              const { site } = bundle
              const t = siteTotals(bundle)
              const assignedIds = site.assignee_ids ?? []
              const assignedNames = assigneeNames(assignedIds, fieldUsers)
              return (
                <tr key={site.id} className="hover:bg-slate-50">
                  <td className="p-3 text-center">
                    <input
                      type="checkbox"
                      aria-label={`${site.site_name} 선택`}
                      checked={selected.includes(site.id)}
                      onChange={(e) => setSelected((s) => (e.target.checked ? [...s, site.id] : s.filter((id) => id !== site.id)))}
                      className="h-4 w-4"
                    />
                  </td>
                  <td className="p-3">
                    <StatusBadge site={site} />
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="flex items-center gap-1.5">
                      <OriginBadge site={site} />
                      <ApprovalButton site={site} />
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="text-sm font-extrabold text-slate-900">{site.site_name}</div>
                    <div className="text-[11px] text-slate-500">{[site.builder, site.address].filter(Boolean).join(' · ')}</div>
                  </td>
                  <td className="p-3 whitespace-nowrap">
                    <div className="font-bold text-slate-800 tabular-nums">{site.install_date ?? '-'}</div>
                    <div className="text-[11px] text-slate-500">{[site.ship_date, site.ship_method].filter(Boolean).join(' / ')}</div>
                  </td>
                  <td className="p-3 font-bold text-slate-800">
                    {assignedNames.length > 0 ? (
                      assignedNames.join(', ')
                    ) : assignedIds.length > 0 && fieldUsers === null ? (
                      <span className="text-[11px] text-slate-500">배정 {assignedIds.length}명</span>
                    ) : (
                      <span className="inline-block rounded-md bg-rose-100 px-2 py-0.5 text-[11px] font-extrabold whitespace-nowrap text-rose-700">
                        미배정
                      </span>
                    )}
                  </td>
                  <td className="p-3 font-bold text-slate-700">
                    {t.measurers.join(', ') || site.installer_name || '-'}
                    <div className="text-[10px] text-slate-400">
                      {t.unitCount}세대 · 사진 {t.totalPhotos}장
                    </div>
                  </td>
                  <td className="p-3 text-right whitespace-nowrap">
                    <div className="inline-flex items-center justify-end gap-1.5">
                      <span className="text-base font-extrabold text-indigo-700 tabular-nums">{t.totalQty}개</span>
                      {t.unverified > 0 ? (
                        <span className="rounded-md bg-amber-100 px-1.5 py-0.5 text-[10px] font-extrabold text-amber-900 tabular-nums">
                          미검토 {t.unverified}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="flex items-center justify-end gap-1.5">
                      <button type="button" onClick={() => onOpenDetail(site.id)} className={`${rowButton} border-slate-900 bg-slate-900 text-white`}>
                        상세검수
                      </button>
                      <button
                        type="button"
                        onClick={() => void toggleLock(site)}
                        className={`${rowButton} ${site.locked ? 'border-amber-300 bg-amber-100 text-amber-900' : 'border-rose-600 bg-rose-600 text-white'}`}
                      >
                        {site.locked ? '잠금해제' : '접수완료(잠금)'}
                      </button>
                      <button type="button" onClick={() => void downloadExcel([bundle])} className={`${rowButton} border-emerald-300 bg-emerald-50 text-emerald-800`}>
                        엑셀↓
                      </button>
                    </div>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {creating ? <SiteModal office onClose={() => setCreating(false)} /> : null}
    </main>
  )
}
