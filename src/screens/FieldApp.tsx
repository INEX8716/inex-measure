import { Pin, Plus, Search } from 'lucide-react'
import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { SiteModal } from '../components/SiteModal.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { siteTotals, type SiteBundle } from '../lib/siteModel.ts'
import { useBundles } from '../lib/useLive.ts'
import { FieldSite } from './FieldSite.tsx'

type FieldAppProps = {
  siteId?: string
  onOpen: (siteId: string) => void
  onBack: () => void
}

export function FieldApp({ siteId, onOpen, onBack }: FieldAppProps) {
  const { profile } = useAuth()
  const bundles = useBundles()
  const bundle = bundles?.find((b) => b.site.id === siteId)
  return (
    <main className="flex min-h-0 flex-1 justify-center sm:py-4">
      <section className="relative flex w-full max-w-[430px] flex-col overflow-hidden bg-slate-50 sm:rounded-[28px] sm:border-[6px] sm:border-slate-800 sm:shadow-2xl">
        {!bundles || !profile ? (
          <p className="p-10 text-center text-xs font-bold text-slate-400">불러오는 중...</p>
        ) : bundle ? (
          <FieldSite key={bundle.site.id} bundle={bundle} profile={profile} onBack={onBack} />
        ) : (
          <SiteList bundles={bundles} measurer={profile.name} onOpen={onOpen} />
        )}
      </section>
    </main>
  )
}

const FILTERS = ['전체', '진행중', '잠금완료'] as const

function SiteList({ bundles, measurer, onOpen }: { bundles: SiteBundle[]; measurer: string; onOpen: (id: string) => void }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState<(typeof FILTERS)[number]>('전체')
  const [creating, setCreating] = useState(false)
  const q = search.trim().toLowerCase()
  const filtered = bundles.filter(
    ({ site }) =>
      (filter === '전체' || site.locked === (filter === '잠금완료')) &&
      [site.site_name, site.builder, site.address].some((v) => (v ?? '').toLowerCase().includes(q)),
  )

  return (
    <>
      <div className="space-y-3 bg-slate-900 px-4 pt-4 pb-3 text-white">
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-extrabold text-indigo-300">현장 실측자: {measurer}</p>
            <h1 className="text-lg font-extrabold tracking-tight">배정 · 실측 현장 목록</h1>
          </div>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex items-center gap-1 rounded-xl border border-amber-400/50 bg-amber-500/20 px-2.5 py-2 text-[11px] font-extrabold whitespace-nowrap text-amber-200"
          >
            <Plus className="h-3.5 w-3.5" /> 긴급 임시현장
          </button>
        </div>
        <div className="relative">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="현장명, 건설사, 주소 검색..."
            className="w-full rounded-xl border border-slate-700 bg-slate-800 py-2.5 pr-3 pl-9 text-base font-bold text-white placeholder-slate-400 focus:border-indigo-400 focus:outline-none sm:text-xs"
          />
        </div>
        <div className="flex gap-1.5">
          {FILTERS.map((f) => (
            <button
              key={f}
              type="button"
              onClick={() => setFilter(f)}
              className={`flex-1 rounded-lg py-2 text-xs font-extrabold ${filter === f ? 'bg-indigo-600 text-white' : 'bg-slate-800 text-slate-300'}`}
            >
              {f}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 space-y-3 overflow-y-auto p-3.5 pb-8">
        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-white p-8 text-center text-xs font-bold text-slate-400">
            {bundles.length ? '조건에 맞는 현장이 없습니다.' : '배정된 현장이 없습니다. 사무실에서 현장을 배포하면 표시됩니다.'}
          </p>
        ) : (
          filtered.map((b) => <SiteCard key={b.site.id} bundle={b} onOpen={() => onOpen(b.site.id)} />)
        )}
      </div>
      {creating ? <SiteModal office={false} onClose={() => setCreating(false)} onCreated={onOpen} /> : null}
    </>
  )
}

function SiteCard({ bundle, onOpen }: { bundle: SiteBundle; onOpen: () => void }) {
  const { site } = bundle
  const t = siteTotals(bundle)
  const o = site.default_options
  return (
    <button
      type="button"
      onClick={onOpen}
      className={`block w-full space-y-2 rounded-2xl border-2 p-3.5 text-left shadow-sm active:scale-[0.99] ${site.locked ? 'border-slate-300 bg-slate-50' : 'border-slate-200 bg-white'}`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span
            className={`rounded-md px-2 py-0.5 text-[10px] font-extrabold ${
              site.origin_type === '임시등록' ? 'border border-amber-300 bg-amber-100 text-amber-800' : 'bg-indigo-100 text-indigo-800'
            }`}
          >
            {site.origin_type}
          </span>
          <StatusBadge site={site} />
        </div>
        <span className="shrink-0 text-[11px] font-bold text-slate-500 tabular-nums">{site.install_date}</span>
      </div>
      <div>
        <h2 className="text-base leading-tight font-extrabold text-slate-900">{site.site_name}</h2>
        <p className="mt-0.5 truncate text-[11px] font-semibold text-slate-500">
          {[site.builder, site.address].filter(Boolean).join(' · ')}
        </p>
      </div>
      {site.office_memo ? (
        <div className="flex items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] font-bold text-amber-900">
          <Pin className="h-3.5 w-3.5 shrink-0 text-amber-600" />
          <span className="truncate">{site.office_memo}</span>
        </div>
      ) : null}
      <div className="flex items-center justify-between gap-2 border-t border-slate-100 pt-1.5 text-[11px]">
        <span className="font-extrabold whitespace-nowrap text-slate-700 tabular-nums">
          {t.unitCount}세대 · <span className="text-indigo-700">{t.totalQty}개</span> · 사진 {t.totalPhotos}장
        </span>
        <span className="truncate font-semibold text-slate-400">
          {o.capColor}/{o.capType}/{o.lockType}/{o.openDir}
        </span>
      </div>
    </button>
  )
}
