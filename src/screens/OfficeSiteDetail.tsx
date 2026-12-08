import { ArrowLeft, FileSpreadsheet, Images, Lock, LockOpen, Pin, Trash2 } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { AttachmentCard } from '../components/AttachmentCard.tsx'
import { FileInputButton } from '../components/FileInputButton.tsx'
import { ApprovalButton, OriginBadge } from '../components/OriginBadge.tsx'
import { SiteModal } from '../components/SiteModal.tsx'
import { StatusBadge } from '../components/StatusBadge.tsx'
import { UnitManagerModal } from '../components/UnitManagerModal.tsx'
import { formatShortDateTime } from '../lib/format.ts'
import { patchRow } from '../lib/offlineDb.ts'
import { deleteAllFiles, downloadExcel, toggleLock, trashSite } from '../lib/officeActions.ts'
import { getPhotoBlob } from '../lib/photo.ts'
import { aggregateRows, siteTotals, type SiteBundle } from '../lib/siteModel.ts'
import { callRpc, sb } from '../lib/supabase.ts'
import { syncNow } from '../lib/sync.ts'
import { toast, toastError } from '../lib/toast.ts'
import { useBundles } from '../lib/useLive.ts'
import type { EditLog, Measurement, Site } from '../types/measure.ts'
import { isImageName, MAX_FILE_MB } from '../utils/attachments.ts'

type Tab = 'aggregate' | 'detail' | 'logs'

export function OfficeSiteDetail({ siteId, onBack }: { siteId: string; onBack: () => void }) {
  const bundles = useBundles()
  const bundle = bundles?.find((b) => b.site.id === siteId)
  return (
    <main className="mx-auto w-full max-w-7xl flex-1 space-y-4 p-3 sm:p-6">
      {bundle ? (
        <Detail key={siteId} bundle={bundle} onBack={onBack} />
      ) : (
        <div className="py-20 text-center text-sm font-bold text-slate-500">
          {bundles ? '현장을 찾을 수 없습니다.' : '불러오는 중...'}
          <button type="button" onClick={onBack} className="mx-auto mt-4 block rounded-xl bg-slate-900 px-4 py-2.5 text-xs font-extrabold text-white">
            목록으로
          </button>
        </div>
      )}
    </main>
  )
}

function Detail({ bundle, onBack }: { bundle: SiteBundle; onBack: () => void }) {
  const { site } = bundle
  const { profile } = useAuth()
  const [tab, setTab] = useState<Tab>('aggregate')
  const [measurer, setMeasurer] = useState('전체')
  const [editing, setEditing] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [managingUnits, setManagingUnits] = useState(false)
  const [logs, setLogs] = useState<EditLog[] | null>(null)
  const totals = siteTotals(bundle)
  const { grandTotal } = aggregateRows(bundle, measurer)

  const loadLogs = useCallback(async () => {
    const { data, error } = await sb().from('edit_logs').select('*').eq('site_id', site.id).order('created_at', { ascending: false })
    if (!error) setLogs(data as EditLog[])
  }, [site.id])
  useEffect(() => void loadLogs(), [loadLogs])

  async function downloadPhotos() {
    if (!bundle.photos.length) return toast('다운로드할 첨부파일이 없습니다.', 'warning')
    try {
      const { exportPhotosZip } = await import('../utils/excelExport.ts')
      const { saved, failed } = await exportPhotosZip(bundle, getPhotoBlob)
      toast(`첨부파일 ${saved}개를 ZIP으로 받았습니다.${failed ? ` ${failed}개는 받지 못했습니다.` : ''}`, failed ? 'warning' : 'success')
    } catch (error) {
      toastError(error)
    }
  }

  async function remove() {
    setDeleting(true)
    if (await trashSite(site)) onBack()
    else setDeleting(false)
  }

  const button = 'flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-extrabold whitespace-nowrap'
  const tabs: [Tab, string][] = [
    ['aggregate', `제작·발주 집계표 (총 ${grandTotal}개)`],
    ['detail', `동·호수별 실측 상세 (${totals.totalRows}행)`],
    ['logs', `사무실 수정 이력 (${logs?.length ?? '-'})`],
  ]

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <button type="button" onClick={onBack} className={`${button} border-slate-300 bg-white hover:bg-slate-100`}>
            <ArrowLeft className="h-4 w-4" /> 목록으로
          </button>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-xl font-extrabold text-slate-900">{site.site_name}</h1>
              <StatusBadge site={site} />
              <OriginBadge site={site} />
              <ApprovalButton site={site} />
            </div>
            <p className="text-xs font-medium text-slate-500">
              {[site.builder, site.address, `출하: ${site.ship_date || '-'} (${site.ship_method})`].filter(Boolean).join(' · ')}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setEditing(true)} className={`${button} border-slate-300 bg-white hover:bg-slate-100`}>
            현장·옵션 수정
          </button>
          <button type="button" onClick={() => setManagingUnits(true)} className={`${button} border-indigo-300 bg-indigo-50 text-indigo-800 hover:bg-indigo-100`}>
            세대 명단 관리 ({totals.unitCount}세대)
          </button>
          <button
            type="button"
            onClick={() => void toggleLock(site)}
            className={`${button} ${site.locked ? 'border-amber-500 bg-amber-400 text-slate-950' : 'border-rose-600 bg-rose-600 text-white'}`}
          >
            {site.locked ? <LockOpen className="h-4 w-4" /> : <Lock className="h-4 w-4" />}
            {site.locked ? '현장 수정 잠금 해제' : '접수완료 (현장 잠금)'}
          </button>
          <button type="button" onClick={() => void downloadPhotos()} className={`${button} border-sky-600 bg-sky-600 text-white`}>
            <Images className="h-4 w-4" /> 첨부파일 ZIP ({bundle.photos.length})
          </button>
          <button type="button" onClick={() => void downloadExcel([bundle])} className={`${button} border-emerald-600 bg-emerald-600 text-white`}>
            <FileSpreadsheet className="h-4 w-4" /> 엑셀(.xlsx) 다운로드
          </button>
          <button
            type="button"
            disabled={deleting}
            onClick={() => void remove()}
            className={`${button} border-rose-300 bg-white text-rose-700 hover:bg-rose-50 disabled:opacity-50`}
          >
            <Trash2 className="h-4 w-4" /> {deleting ? '처리 중' : '삭제'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-3">
        <MemoBox key={site.office_memo} site={site} />
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-xs">
          <div className="flex items-center gap-1.5 font-extrabold text-slate-600">
            공제(mm):
            {(
              [
                ['deduction_l', 'L'],
                ['deduction_h', 'H'],
              ] as const
            ).map(([key, name]) => (
              <label key={key} className="flex items-center gap-1">
                {name}
                <CommitInput
                  numeric
                  value={String(site[key])}
                  onCommit={(v) => patchRow('sites', site.id, { [key]: Number(v) || 0, updated_at: new Date().toISOString() })}
                  className="w-14 rounded-lg border border-slate-300 px-2 py-1 text-center font-extrabold tabular-nums"
                />
              </label>
            ))}
          </div>
          <select
            aria-label="실측자 필터"
            value={measurer}
            onChange={(e) => setMeasurer(e.target.value)}
            className="rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1 font-extrabold"
          >
            <option value="전체">전체 실측자</option>
            {totals.measurers.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 border-b border-slate-300 pb-2" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={`rounded-xl px-3.5 py-2 text-xs font-extrabold ${
              tab === id ? 'bg-slate-900 text-white shadow-sm' : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'aggregate' ? <AggregateTable bundle={bundle} measurer={measurer} /> : null}
      {tab === 'detail' ? <DetailTable bundle={bundle} measurer={measurer} onEdited={() => void loadLogs()} /> : null}
      {tab === 'logs' ? <LogList logs={logs} /> : null}

      <section className="space-y-2.5 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-xs font-extrabold text-slate-800">
            현장 첨부파일 (사진 · PDF · 엑셀) {bundle.photos.length}개
            <span className="ml-1.5 font-semibold text-slate-400">파일당 최대 {MAX_FILE_MB}MB</span>
          </h3>
          <div className="flex flex-wrap gap-2">
            {profile ? (
              <FileInputButton site={site} unit={null} profile={profile} className={`${button} border-indigo-600 bg-indigo-600 text-white`}>
                파일 첨부 (PDF/엑셀/사진)
              </FileInputButton>
            ) : null}
            {bundle.photos.length ? (
              <button type="button" onClick={() => void deleteAllFiles(site)} className={`${button} border-rose-600 bg-rose-600 text-white`}>
                <Trash2 className="h-4 w-4" /> 첨부파일 전체 삭제
              </button>
            ) : null}
          </div>
        </div>
        {bundle.photos.length === 0 ? (
          <p className="text-xs font-semibold text-slate-400">첨부된 파일이 없습니다. 여기에 올린 파일은 현장 앱의 [파일첨부]에서 볼 수 있습니다.</p>
        ) : (
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
            {bundle.photos.map((p) => {
              const unit = bundle.units.find((u) => u.id === p.unit_id)
              const row = unit?.measurements.find((m) => m.id === p.measurement_id)
              const tag = unit ? `${unit.name} ${row ? row.location : isImageName(p.file_name) ? '(세대전체)' : '(문서)'}` : '현장 공용'
              return <AttachmentCard key={p.id} photo={p} tag={tag} editable />
            })}
          </div>
        )}
      </section>
      {managingUnits ? <UnitManagerModal bundle={bundle} onClose={() => setManagingUnits(false)} /> : null}
      {editing ? <SiteModal office site={site} onClose={() => setEditing(false)} /> : null}
    </>
  )
}

function MemoBox({ site }: { site: Site }) {
  const [memo, setMemo] = useState(site.office_memo ?? '')
  async function save() {
    try {
      await patchRow('sites', site.id, { office_memo: memo.trim(), updated_at: new Date().toISOString() })
      toast('현장 앱 상단에 표시될 사무실 메모를 전달했습니다.', 'success')
    } catch (error) {
      toastError(error)
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-3 lg:col-span-2">
      <label htmlFor="officeMemo" className="flex items-center gap-1 text-xs font-extrabold whitespace-nowrap text-amber-950">
        <Pin className="h-4 w-4 text-amber-700" /> 현장 전달 메모:
      </label>
      <input
        id="officeMemo"
        value={memo}
        onChange={(e) => setMemo(e.target.value)}
        placeholder="현장 앱 상단에 고정 표시될 메모 입력 (예: 502호 거실 재실측 바람)"
        className="min-w-[200px] flex-1 rounded-xl border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold"
      />
      <button type="button" onClick={() => void save()} className="rounded-xl bg-amber-500 px-3 py-1.5 text-xs font-extrabold whitespace-nowrap text-slate-950">
        메모 전달
      </button>
    </div>
  )
}

type CommitInputProps = { value: string; onCommit: (v: string) => Promise<unknown>; className: string; numeric?: boolean; label?: string }

/** 포커스를 벗어나거나 Enter를 누를 때 저장. 실패하거나 Esc면 원래 값으로 돌아간다. */
function CommitInput({ value, onCommit, className, numeric, label }: CommitInputProps) {
  const [draft, setDraft] = useState<string | null>(null)
  async function commit() {
    if (draft === null) return
    const next = draft.trim()
    if (next !== value) {
      try {
        await onCommit(next)
      } catch (error) {
        toastError(error)
      }
    }
    setDraft(null)
  }
  return (
    <input
      aria-label={label}
      inputMode={numeric ? 'numeric' : undefined}
      value={draft ?? value}
      onChange={(e) => setDraft(numeric ? e.target.value.replace(/\D/g, '').slice(0, 5) : e.target.value)}
      onBlur={() => void commit()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' && !e.nativeEvent.isComposing) e.currentTarget.blur()
        if (e.key === 'Escape') setDraft(null)
      }}
      className={className}
    />
  )
}

function AggregateTable({ bundle, measurer }: { bundle: SiteBundle; measurer: string }) {
  const { rows, groups, grandTotal } = aggregateRows(bundle, measurer)
  const th = 'border border-slate-700 p-2.5'
  const td = 'border border-slate-200 p-2'
  const heads = ['No', '특기사항', '캡색', '색상', '총수량', '규격 L', '규격 H', '수량', '캡타입', '내/외/고정', '돌기/스틱', '체결', '개폐', '피스/로프', '구/신', '3면/4면']
  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <table className="w-full min-w-[1050px] border-collapse text-center text-xs">
        <thead>
          <tr className="bg-slate-900 font-extrabold text-white">
            {heads.map((h) => (
              <th key={h} className={th}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => {
            const group = groups.get(r.groupKey)!
            return (
              <tr key={i} className={r.hasDiff ? 'bg-amber-50' : ''}>
                <td className={`${td} font-bold text-slate-500 tabular-nums`}>{i + 1}</td>
                <td className={`${td} text-left font-bold text-rose-700`}>{r.remarks}</td>
                <td className={`${td} font-extrabold`}>{r.options.capColor}</td>
                <td className={`${td} font-mono font-bold`}>{r.options.frameColor}</td>
                {rows[i - 1]?.groupKey !== r.groupKey ? (
                  <td rowSpan={group.count} className="border border-slate-300 bg-indigo-50 p-2 text-base font-extrabold text-indigo-800 tabular-nums">
                    {group.total}
                  </td>
                ) : null}
                <td className={`${td} font-extrabold tabular-nums`}>{r.widthL}</td>
                <td className={`${td} font-extrabold tabular-nums`}>{r.heightH}</td>
                <td className={`${td} font-extrabold text-indigo-700 tabular-nums`}>{r.quantity}</td>
                <td className={td}>{r.options.capType}</td>
                <td className={td}>{r.options.installPos}</td>
                <td className={td}>{r.options.handleType}</td>
                <td className={td}>{r.options.lockType}</td>
                <td className={`${td} bg-amber-50`}>{r.options.openDir}</td>
                <td className={td}>{[r.pis, r.rope].filter(Boolean).join(' / ')}</td>
                <td className={`${td} bg-yellow-50 font-bold`}>{r.options.oldNew}</td>
                <td className={`${td} bg-yellow-50 font-bold`}>{r.options.frameSide}</td>
              </tr>
            )
          })}
          <tr className="bg-slate-100 font-extrabold">
            <td colSpan={4} className="border border-slate-300 p-2.5 text-right">
              전체 합계
            </td>
            <td className="border border-slate-300 p-2.5 text-base text-indigo-900 tabular-nums">{grandTotal}</td>
            <td colSpan={2} className="border border-slate-300" />
            <td className="border border-slate-300 p-2.5 text-base text-indigo-900 tabular-nums">{grandTotal}</td>
            <td colSpan={8} className="border border-slate-300" />
          </tr>
        </tbody>
      </table>
    </div>
  )
}

type EditField = 'width_l' | 'height_h' | 'quantity' | 'remarks'

function DetailTable({ bundle, measurer, onEdited }: { bundle: SiteBundle; measurer: string; onEdited: () => void }) {
  const rows = bundle.units.flatMap((unit) =>
    unit.measurements.filter((m) => measurer === '전체' || m.measurer_name === measurer).map((row) => ({ unit, row })),
  )

  async function edit(row: Measurement, field: EditField, value: string) {
    // 아직 서버에 안 올라간 행일 수 있으므로 먼저 보낸다
    await syncNow('flush')
    await callRpc('office_edit_measurement', { p_id: row.id, p_field: field, p_value: value })
    await syncNow('full')
    toast('사무실 직접 수정 완료 · 이력 기록됨')
    onEdited()
  }

  const cell = (row: Measurement, field: EditField, label: string, width: string) => (
    <CommitInput
      numeric={field !== 'remarks'}
      label={`${row.location} ${label}`}
      value={String(row[field] ?? '')}
      onCommit={(v) => edit(row, field, v)}
      className={`${width} rounded-lg border border-slate-300 bg-white px-2 py-1 font-bold ${field === 'remarks' ? '' : 'text-center tabular-nums'}`}
    />
  )

  return (
    <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white shadow-sm">
      <p className="border-b border-indigo-200 bg-indigo-50 px-4 py-2.5 text-[11px] font-extrabold text-indigo-950">
        * 잠금을 풀지 않고도 치수·수량·특기사항을 바로 수정할 수 있으며, 모든 수정 내역은 [수정 이력] 탭에 자동 기록됩니다.
      </p>
      <table className="w-full min-w-[1000px] border-collapse text-left text-xs">
        <thead>
          <tr className="bg-slate-900 font-extrabold text-white">
            {['동·호수', '위치', '차수/변경', 'L (mm)', 'H (mm)', '수량', '캡/색상', '특기사항', '실측자 / 시각'].map((h) => (
              <th key={h} className="p-2.5">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200">
          {rows.map(({ unit, row }) => (
            <tr key={row.id} className={row.diff_status === 'new' ? 'bg-emerald-50' : row.diff_status === 'modified' ? 'bg-amber-50' : ''}>
              <td className="p-2.5 font-extrabold whitespace-nowrap">
                {unit.name} <span className="text-[10px] font-bold text-slate-400">({unit.status})</span>
              </td>
              <td className="p-2.5 font-bold">{row.location}</td>
              <td className="p-2.5 text-[10px] font-extrabold whitespace-nowrap">
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">{row.submission_round ? `${row.submission_round}차` : '미전송'}</span>
                {row.diff_status === 'new' ? <span className="ml-1 rounded bg-emerald-600 px-1.5 py-0.5 text-white">신규</span> : null}
                {row.diff_status === 'modified' ? <span className="ml-1 rounded bg-amber-500 px-1.5 py-0.5 text-slate-950">수정</span> : null}
                {row.diff_status === 'modified' && row.prev_snapshot ? (
                  <div className="mt-0.5 text-amber-800">
                    이전: {row.prev_snapshot.width_l}×{row.prev_snapshot.height_h} ({row.prev_snapshot.quantity}개)
                    {(row.prev_snapshot.remarks ?? '') !== (row.remarks ?? '') ? ` 비고: ${row.prev_snapshot.remarks || '없음'}` : ''}
                  </div>
                ) : null}
              </td>
              <td className="p-2">{cell(row, 'width_l', '가로', 'w-20')}</td>
              <td className="p-2">{cell(row, 'height_h', '세로', 'w-20')}</td>
              <td className="p-2">{cell(row, 'quantity', '수량', 'w-14')}</td>
              <td className="p-2.5 font-mono font-bold whitespace-nowrap">
                {row.options.capColor} / {row.options.frameColor}
              </td>
              <td className="p-2">{cell(row, 'remarks', '특기사항', 'w-full min-w-[160px]')}</td>
              <td className="p-2.5 whitespace-nowrap">
                <div className="font-extrabold text-slate-800">{row.measurer_name}</div>
                <div className="text-[10px] text-slate-400 tabular-nums">{formatShortDateTime(row.updated_at)}</div>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? <p className="p-8 text-center text-xs font-bold text-slate-400">표시할 실측 데이터가 없습니다.</p> : null}
    </div>
  )
}

function LogList({ logs }: { logs: EditLog[] | null }) {
  return (
    <div className="divide-y divide-slate-200 rounded-2xl border border-slate-200 bg-white p-4 text-xs shadow-sm">
      {!logs?.length ? (
        <p className="py-6 text-center font-bold text-slate-400">{logs ? '아직 사무실 직접 수정 이력이 없습니다.' : '이력을 불러오지 못했습니다.'}</p>
      ) : null}
      {logs?.map((l) => (
        <div key={l.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
          <div>
            <span className="font-extrabold text-slate-900">
              {l.unit_name} · {l.location}
            </span>
            <span className="mx-1.5 rounded bg-indigo-100 px-2 py-0.5 text-[10px] font-extrabold text-indigo-800">{l.field_name}</span>
            <span className="text-slate-500 line-through">{l.old_value || '(빈값)'}</span>
            <span className="mx-1 font-extrabold text-indigo-700">→ {l.new_value || '(빈값)'}</span>
          </div>
          <div className="text-[11px] font-bold text-slate-500">
            {l.editor_name} · {formatShortDateTime(l.created_at)}
          </div>
        </div>
      ))}
    </div>
  )
}
