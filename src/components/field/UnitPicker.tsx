import { Search } from 'lucide-react'
import { useState } from 'react'
import type { UnitBundle } from '../../lib/siteModel.ts'
import type { UnitStatus } from '../../types/measure.ts'
import { filterUnits, listDongs } from '../../utils/unitFilter.ts'
import { Modal } from '../Modal.tsx'

const DOT: Record<UnitStatus, string> = { 진행중: 'bg-sky-500', 실측완료: 'bg-emerald-500', 부재중: 'bg-amber-500' }

type UnitPickerProps = {
  units: UnitBundle[]
  current: UnitBundle | null
  onPick: (name: string) => void
  onClose: () => void
}

export function UnitPicker({ units, current, onPick, onClose }: UnitPickerProps) {
  const [query, setQuery] = useState('')
  const [dong, setDong] = useState<string | null>(null)
  const [todoOnly, setTodoOnly] = useState(false)

  const dongs = listDongs(units)
  const activeDong = dong && dongs.includes(dong) ? dong : null
  const filtered = filterUnits(units, { dong: activeDong, query, todoOnly })

  return (
    <Modal title={`호수 선택 (${filtered.length}/${units.length})`} onClose={onClose}>
      <div className="space-y-2.5">
        <div className="flex items-center gap-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="호수 검색"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="예: 503, 101-503"
              className="min-h-[44px] w-full rounded-xl border-2 border-slate-300 bg-white py-2 pr-3 pl-9 text-base font-bold text-slate-900 placeholder-slate-400 focus:border-indigo-600 focus:outline-none sm:text-xs"
            />
          </div>
          <button
            type="button"
            aria-pressed={todoOnly}
            onClick={() => setTodoOnly(!todoOnly)}
            className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-extrabold whitespace-nowrap ${
              todoOnly ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-700'
            }`}
          >
            미완료만
          </button>
        </div>

        {dongs.length > 0 ? (
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto pb-0.5">
            <button
              type="button"
              aria-pressed={activeDong === null}
              onClick={() => setDong(null)}
              className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-extrabold whitespace-nowrap ${
                activeDong === null ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-100 text-slate-700'
              }`}
            >
              전체
            </button>
            {dongs.map((d) => (
              <button
                key={d}
                type="button"
                aria-pressed={activeDong === d}
                onClick={() => setDong(d)}
                className={`min-h-[44px] shrink-0 rounded-xl border px-3 text-xs font-extrabold whitespace-nowrap ${
                  activeDong === d ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-200 bg-slate-100 text-slate-700'
                }`}
              >
                {d}
              </button>
            ))}
          </div>
        ) : null}

        {filtered.length === 0 ? (
          <p className="rounded-2xl border border-slate-200 bg-slate-50 py-10 text-center text-xs font-bold text-slate-400">
            찾는 호수가 없습니다.
          </p>
        ) : (
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {filtered.map((u) => {
              const selected = current?.id === u.id
              return (
                <button
                  key={u.id}
                  type="button"
                  onClick={() => onPick(u.name)}
                  className={`flex min-h-[48px] items-center justify-between gap-1.5 rounded-xl border-2 px-3 py-2 text-left text-xs font-extrabold ${
                    selected
                      ? 'border-slate-900 bg-slate-900 text-white'
                      : 'border-slate-200 bg-white text-slate-800 hover:border-indigo-300'
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[u.status]}`} />
                    <span className="truncate">{u.name}</span>
                  </span>
                  <span className={`shrink-0 text-xs tabular-nums ${selected ? 'text-slate-300' : 'text-slate-500'}`}>
                    {u.measurements.length}건
                  </span>
                </button>
              )
            })}
          </div>
        )}
      </div>
    </Modal>
  )
}
