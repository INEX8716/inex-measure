import { Camera, ChevronDown, ChevronLeft, ChevronRight, Image, Lock, Mic, Paperclip, Pencil, Pin, PlusCircle, Send, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { FilesModal } from '../components/field/FilesModal.tsx'
import { MultiSheet } from '../components/field/MultiSheet.tsx'
import { SingleSheet } from '../components/field/SingleSheet.tsx'
import { AddUnitModal, CopyUnitModal, RenameUnitModal, SubmitModal } from '../components/field/UnitModals.tsx'
import { UnitPicker } from '../components/field/UnitPicker.tsx'
import { VoiceModal } from '../components/field/VoiceModal.tsx'
import { PhotoThumb } from '../components/PhotoMarkupModal.tsx'
import { SiteModal } from '../components/SiteModal.tsx'
import { deleteDraft, draftId, useDrafts, type SheetDraft } from '../lib/drafts.ts'
import { addUnitPhoto, blankItem, confirmDeleteUnit } from '../lib/measureActions.ts'
import { patchRow } from '../lib/offlineDb.ts'
import { resizePhoto } from '../lib/photo.ts'
import { changedOptions, outOfLimit, sameName, sharedFiles, siteTotals, unitDocs, type SiteBundle, type UnitBundle } from '../lib/siteModel.ts'
import { toast, toastError } from '../lib/toast.ts'
import { speak } from '../lib/tts.ts'
import { DEFAULT_OPTIONS, UNIT_STATUSES, type Measurement, type Site, type UnitStatus } from '../types/measure.ts'
import type { Profile } from '../types/profile.ts'
import { isImageName } from '../utils/attachments.ts'
import { unitProgress } from '../utils/unitFilter.ts'
import type { VoiceResult } from '../utils/voiceParser.ts'

type Sheet =
  | { kind: 'voice' | 'options' | 'submit' | 'addUnit' | 'copyUnit' | 'files' | 'unitPicker' }
  | { kind: 'manual'; seq?: number }
  | { kind: 'renameUnit'; unit: UnitBundle }
  | { kind: 'edit'; rowId: string }
  | { kind: 'result'; result: VoiceResult }
  | { kind: 'draft'; draft: SheetDraft }

const DOT: Record<UnitStatus, string> = { 진행중: 'bg-sky-500', 실측완료: 'bg-emerald-500', 부재중: 'bg-amber-500' }

const lastUnitKey = (siteId: string) => `inex_last_unit_${siteId}`

export function FieldSite({ bundle, profile, onBack }: { bundle: SiteBundle; profile: Profile; onBack: () => void }) {
  const { site, units } = bundle
  const locked = site.locked
  // 오프라인에서 만든 호수는 동기화 때 id가 바뀔 수 있어 현장 안에서 유일한 이름으로 기억한다
  const [unitName, setUnitName] = useState(() => localStorage.getItem(lastUnitKey(site.id)))
  const [sheet, setSheet] = useState<Sheet | null>(null)
  const [mineOnly, setMineOnly] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const drafts = useDrafts(site.id)
  const latestDraft = drafts[0] ?? null

  const unit = units.find((u) => unitName && sameName(u.name, unitName)) ?? units[0] ?? null
  const unitIdx = unit ? units.findIndex((u) => u.id === unit.id) : -1
  const prevUnit = unitIdx > 0 ? units[unitIdx - 1] : null
  const nextUnit = unitIdx >= 0 && unitIdx < units.length - 1 ? units[unitIdx + 1] : null
  const progress = unitProgress(units)
  const lastUnitName = unit?.name ?? null
  const defaults = { ...DEFAULT_OPTIONS, ...site.default_options }
  const rows = unit?.measurements.filter((m) => !mineOnly || m.measurer_id === profile.id) ?? []
  const unitPhotos = unit?.photos.filter((p) => !p.measurement_id && isImageName(p.file_name)) ?? []
  const fileCount = sharedFiles(bundle).length + unitDocs(unit).length
  const totals = siteTotals(bundle)
  const close = () => setSheet(null)

  function selectUnit(name: string) {
    localStorage.setItem(lastUnitKey(site.id), name)
    setUnitName(name)
    setSheet(null)
  }

  function handleSavedNext(name: string) {
    selectUnit(name)
    setSheet({ kind: 'manual', seq: Date.now() })
  }

  function openDraft(draft: SheetDraft) {
    if (draft.kind === 'single' && draft.row_id) {
      const foundUnit = bundle.units.find((u) => u.measurements.some((m) => m.id === draft.row_id))
      const foundRow = foundUnit?.measurements.find((m) => m.id === draft.row_id)
      if (!foundRow) {
        deleteDraft(draft.id).catch(toastError)
        toast('원래 항목이 삭제되어 임시 저장을 지웠습니다.')
        return
      }
      if (foundUnit && foundUnit.name !== unit?.name) {
        localStorage.setItem(lastUnitKey(site.id), foundUnit.name)
        setUnitName(foundUnit.name)
      }
    }
    setSheet({ kind: 'draft', draft })
  }

  function openManual() {
    if (!unit) return
    const existing = drafts.find((d) => d.id === draftId(site.id, { unitName: unit.name }))
    if (existing) openDraft(existing)
    else setSheet({ kind: 'manual', seq: Date.now() })
  }

  async function uploadUnitPhoto(file: File | undefined) {
    if (!file || !unit) return
    try {
      await addUnitPhoto(site, unit, await resizePhoto(file), unitPhotos.length + 1, profile)
      toast('세대 전체 사진이 첨부되었습니다. 썸네일을 눌러 마킹할 수 있습니다.', 'success')
    } catch (error) {
      toastError(error)
    }
  }

  async function removeUnit(target: UnitBundle) {
    setDeleting(true)
    try {
      if (!(await confirmDeleteUnit(target))) return
      const next = units.find((u) => u.id !== target.id)
      if (next) selectUnit(next.name)
      toast(`'${target.name}'가 삭제되었습니다.`, 'success')
    } catch (error) {
      toastError(error)
    } finally {
      setDeleting(false)
    }
  }

  function onVoiceResult(result: VoiceResult) {
    const [first] = result.items
    if (!first) return toast('인식된 창문이 없습니다.', 'warning')
    speak(
      result.items.length === 1
        ? `${result.unitName}, ${first.location}, 가로 ${first.width_l}, 세로 ${first.height_h}, ${first.quantity}개`
        : `${result.unitName}, 총 ${result.items.length}개 창문이 인식되었습니다.`,
    )
    setSheet({ kind: 'result', result })
  }

  const headerButton = 'min-h-[44px] rounded-xl px-2.5 text-xs font-extrabold whitespace-nowrap disabled:bg-slate-700 disabled:text-slate-400'
  const navButton =
    'flex min-h-[44px] shrink-0 items-center justify-center gap-0.5 rounded-xl border border-slate-200 bg-slate-100 px-2 text-xs font-extrabold whitespace-nowrap text-slate-800 disabled:opacity-40'
  const action = 'flex min-h-[48px] items-center justify-center gap-1.5 rounded-2xl text-xs font-extrabold disabled:opacity-40'

  return (
    <>
      <div className="flex shrink-0 items-center justify-between gap-2 bg-slate-900 px-3 py-2 text-white">
        <button type="button" onClick={onBack} className="flex min-h-[44px] min-w-0 items-center gap-1 text-xs font-extrabold text-slate-200">
          <ChevronLeft className="h-5 w-5 shrink-0" />
          <span className="truncate">{site.site_name}</span>
        </button>
        <div className="flex shrink-0 items-center gap-1.5">
          <button type="button" onClick={() => setSheet({ kind: 'options' })} className={`${headerButton} border border-slate-700 bg-slate-800`}>
            {locked ? '옵션보기' : '옵션설정'}
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => setSheet({ kind: 'submit' })}
            className={`${headerButton} flex items-center gap-1 bg-emerald-500 text-slate-950`}
          >
            <Send className="h-3.5 w-3.5" />
            {site.submission_round > 0 ? '수정 재전송' : '사무실 전송'}
          </button>
        </div>
      </div>

      {locked ? (
        <div className="flex shrink-0 items-center gap-2 bg-rose-600 px-3.5 py-2 text-xs font-extrabold text-white">
          <Lock className="h-4 w-4 shrink-0" />
          사무실 접수완료(잠금) 상태입니다. 수정하려면 사무실에 잠금 해제를 요청하세요.
        </div>
      ) : null}
      {site.office_memo ? (
        <div className="flex shrink-0 items-start gap-2 border-b border-amber-300 bg-amber-100 px-3.5 py-2 text-xs font-extrabold text-amber-950">
          <Pin className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
          사무실 메모: {site.office_memo}
        </div>
      ) : null}

      {latestDraft ? (
        <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-extrabold text-amber-950">
          <span className="min-w-0 truncate">
            저장하지 않은 입력 {drafts.length}건 ({latestDraft.target.unitName})
          </span>
          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={() => openDraft(latestDraft)}
              className="min-h-[44px] rounded-xl bg-amber-500 px-3 text-xs font-extrabold whitespace-nowrap text-slate-950 hover:bg-amber-600"
            >
              이어서 입력
            </button>
            <button
              type="button"
              onClick={() => {
                if (!confirm(`'${latestDraft.target.unitName}'의 임시 저장 내용을 버릴까요?`)) return
                deleteDraft(latestDraft.id).catch(toastError)
              }}
              className="min-h-[44px] rounded-xl border border-amber-300 bg-white px-3 text-xs font-extrabold whitespace-nowrap text-amber-900 hover:bg-amber-100"
            >
              버리기
            </button>
          </div>
        </div>
      ) : null}

      <div className="shrink-0 border-b border-slate-200 bg-white px-2.5 py-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!prevUnit}
            onClick={() => prevUnit && selectUnit(prevUnit.name)}
            className={navButton}
          >
            <ChevronLeft className="h-4 w-4" /> 이전
          </button>
          <button
            type="button"
            disabled={units.length === 0}
            onClick={() => setSheet({ kind: 'unitPicker' })}
            className="flex min-h-[44px] min-w-0 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-900 bg-slate-900 px-2.5 text-xs font-extrabold text-white disabled:opacity-40"
          >
            {unit ? <span className={`h-2 w-2 shrink-0 rounded-full ${DOT[unit.status]}`} /> : null}
            <span className="truncate">{unit ? unit.name : '호수 없음'}</span>
            {unit ? <span className="shrink-0 text-xs tabular-nums opacity-80">({unit.measurements.length}건)</span> : null}
            <ChevronDown className="h-4 w-4 shrink-0" />
          </button>
          <button
            type="button"
            disabled={!nextUnit}
            onClick={() => nextUnit && selectUnit(nextUnit.name)}
            className={navButton}
          >
            다음 <ChevronRight className="h-4 w-4" />
          </button>
          {!locked ? (
            <button
              type="button"
              onClick={() => setSheet({ kind: 'addUnit' })}
              className="min-h-[44px] shrink-0 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 text-xs font-extrabold whitespace-nowrap text-indigo-700"
            >
              + 호수
            </button>
          ) : null}
        </div>
        <p className="mt-1.5 text-center text-xs font-bold text-slate-500 tabular-nums">
          실측완료 {progress.done} / 전체 {progress.total} · 부재 {progress.absent}
        </p>
      </div>

      {unit ? (
        <UnitBar
          unit={unit}
          locked={locked}
          mineOnly={mineOnly}
          canCopy={totals.totalRows > 0}
          onToggleMine={() => setMineOnly(!mineOnly)}
          deleting={deleting}
          onRename={() => setSheet({ kind: 'renameUnit', unit })}
          onDelete={() => void removeUnit(unit)}
          onCopy={() => setSheet({ kind: 'copyUnit' })}
          onPhoto={(file) => void uploadUnitPhoto(file)}
          fileCount={fileCount}
          onFiles={() => setSheet({ kind: 'files' })}
        />
      ) : (
        <button
          type="button"
          onClick={() => setSheet({ kind: 'files' })}
          className="flex min-h-[44px] shrink-0 items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-3 py-2 text-xs font-extrabold text-indigo-700"
        >
          <Paperclip className="h-4 w-4" /> 현장 첨부파일 ({fileCount})
        </button>
      )}

      <div className="flex-1 space-y-2.5 overflow-y-auto p-3 pb-28">
        {rows.length === 0 ? (
          <div className="space-y-2 rounded-2xl border-2 border-dashed border-slate-300 bg-white p-7 text-center">
            <p className="text-xs font-extrabold text-slate-600">
              {unit ? '등록된 창문 실측 항목이 없습니다.' : "먼저 '+ 호수'를 눌러 동·호수를 추가하세요."}
            </p>
            {!locked ? (
              <p className="text-xs text-slate-400">
                하단 <b>음성 입력</b>으로 여러 창문을 한 번에 말하거나 <b>수기 추가</b>를 눌러 입력해 보세요.
              </p>
            ) : null}
          </div>
        ) : (
          rows.map((m, i) => (
            <RowCard
              key={m.id}
              no={i + 1}
              row={m}
              site={site}
              photoCount={unit!.photos.filter((p) => p.measurement_id === m.id).length}
              onOpen={() => setSheet({ kind: 'edit', rowId: m.id })}
            />
          ))
        )}
        <p className="pt-2 text-center text-xs font-bold text-slate-400">
          현장 전체: {totals.unitCount}세대 · 총 {totals.totalQty}개 · 미검토 {totals.unverified}건
        </p>
      </div>

      <div className="absolute inset-x-0 bottom-0 flex items-center gap-2.5 border-t border-slate-200 bg-white px-3 pt-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] shadow-lg">
        <button
          type="button"
          disabled={locked || !unit}
          onClick={openManual}
          className={`${action} flex-1 border-2 border-slate-300 bg-white text-slate-900`}
        >
          <PlusCircle className="h-4 w-4" /> 수기 추가
        </button>
        <button type="button" disabled={locked} onClick={() => setSheet({ kind: 'voice' })} className={`${action} flex-[1.35] bg-indigo-600 text-white shadow-lg`}>
          <Mic className="h-4 w-4" /> 음성 자유 입력 (AI)
        </button>
      </div>

      <FieldSheets
        sheet={sheet}
        bundle={bundle}
        unit={unit}
        defaults={defaults}
        lastUnitName={lastUnitName}
        profile={profile}
        close={close}
        selectUnit={selectUnit}
        onSavedNext={handleSavedNext}
        openVoice={() => setSheet({ kind: 'voice' })}
        onVoiceResult={onVoiceResult}
      />
    </>
  )
}

type FieldSheetsProps = {
  sheet: Sheet | null
  bundle: SiteBundle
  unit: UnitBundle | null
  defaults: Site['default_options']
  lastUnitName: string | null
  profile: Profile
  close: () => void
  selectUnit: (name: string) => void
  onSavedNext: (name: string) => void
  openVoice: () => void
  onVoiceResult: (r: VoiceResult) => void
}

function FieldSheets({ sheet, bundle, unit, defaults, lastUnitName, profile, close, selectUnit, onSavedNext, openVoice, onVoiceResult }: FieldSheetsProps) {
  if (!sheet) return null
  // 입력·조회 창은 잠금이어도 그대로 열어 각 창이 잠금을 처리한다
  if (bundle.site.locked && !['options', 'edit', 'files', 'manual', 'result', 'draft', 'unitPicker'].includes(sheet.kind)) return null

  switch (sheet.kind) {
    case 'options':
      return <SiteModal office={false} site={bundle.site} onClose={close} />
    case 'files':
      return <FilesModal bundle={bundle} unit={unit} profile={profile} onClose={close} />
    case 'submit':
      return <SubmitModal bundle={bundle} profile={profile} onClose={close} />
    case 'addUnit':
      return <AddUnitModal bundle={bundle} baseName={lastUnitName} onClose={close} onUnit={selectUnit} />
    case 'renameUnit':
      return <RenameUnitModal unit={sheet.unit} onClose={close} onUnit={selectUnit} />
    case 'copyUnit':
      return <CopyUnitModal bundle={bundle} profile={profile} currentName={lastUnitName} onClose={close} onUnit={selectUnit} />
    case 'voice':
      return <VoiceModal defaultOptions={defaults} lastUnitName={lastUnitName} onClose={close} onResult={onVoiceResult} />
    case 'unitPicker':
      return <UnitPicker units={bundle.units} current={unit} onPick={selectUnit} onClose={close} />
    case 'manual': {
      if (!unit) return null
      const blank = blankItem(defaults, unit.measurements.map((m) => m.location))
      return (
        <SingleSheet
          key={`manual-${unit.id}-${sheet.seq ?? 0}`}
          bundle={bundle}
          target={{ unitName: unit.name, badge: `현재 호수 입력 → ${unit.name}`, tone: 'slate' }}
          initial={blank}
          profile={profile}
          onClose={close}
          onSaved={selectUnit}
          onSavedNext={onSavedNext}
        />
      )
    }
    case 'edit': {
      const row = unit?.measurements.find((m) => m.id === sheet.rowId)
      if (!unit || !row) return null
      const { location, width_l, height_h, quantity, options, pis, rope, remarks } = row
      return (
        <SingleSheet
          key={row.id}
          bundle={bundle}
          row={row}
          target={{ unitName: unit.name, badge: `${unit.name} 항목 상세`, tone: 'slate' }}
          initial={{
            location,
            width_l,
            height_h,
            quantity,
            options: { ...defaults, ...options },
            pis: pis ?? '',
            rope: rope ?? '',
            remarks: remarks ?? '',
          }}
          profile={profile}
          onClose={close}
          onSaved={selectUnit}
        />
      )
    }
    case 'result': {
      const { result } = sheet
      const shared = { bundle, profile, onClose: close, onSaved: selectUnit, onRetryVoice: openVoice }
      return result.items.length === 1 ? (
        <SingleSheet {...shared} target={result} initial={result.items[0]} rawText={result.rawText} onSavedNext={onSavedNext} />
      ) : (
        <MultiSheet {...shared} result={result} />
      )
    }
    case 'draft': {
      const { draft } = sheet
      if (draft.kind === 'multi') {
        return (
          <MultiSheet
            key={`draft-${draft.id}`}
            bundle={bundle}
            result={{ ...draft.target, rawText: draft.rawText, items: draft.items, source: 'local' }}
            profile={profile}
            onClose={close}
            onSaved={selectUnit}
            onRetryVoice={openVoice}
          />
        )
      }
      if (draft.row_id) {
        const row = bundle.units.flatMap((u) => u.measurements).find((m) => m.id === draft.row_id)
        if (!row) return null
        const initial = draft.items[0] ?? {
          location: row.location,
          width_l: row.width_l,
          height_h: row.height_h,
          quantity: row.quantity,
          options: { ...defaults, ...row.options },
          pis: row.pis ?? '',
          rope: row.rope ?? '',
          remarks: row.remarks ?? '',
        }
        return (
          <SingleSheet
            key={`draft-${draft.id}`}
            bundle={bundle}
            row={row}
            target={draft.target}
            initial={initial}
            rawText={draft.rawText || undefined}
            restoredPhotos={draft.photos}
            profile={profile}
            onClose={close}
            onSaved={selectUnit}
          />
        )
      }
      const initial = draft.items[0] ?? blankItem(defaults, unit?.measurements.map((m) => m.location) ?? [])
      return (
        <SingleSheet
          key={`draft-${draft.id}`}
          bundle={bundle}
          target={draft.target}
          initial={initial}
          rawText={draft.rawText || undefined}
          restoredPhotos={draft.photos}
          profile={profile}
          onClose={close}
          onSaved={selectUnit}
          onSavedNext={onSavedNext}
          onRetryVoice={draft.rawText ? openVoice : undefined}
        />
      )
    }
  }
}

type UnitBarProps = {
  unit: UnitBundle
  locked: boolean
  mineOnly: boolean
  canCopy: boolean
  deleting: boolean
  onRename: () => void
  onDelete: () => void
  onToggleMine: () => void
  onCopy: () => void
  onPhoto: (file: File | undefined) => void
  fileCount: number
  onFiles: () => void
}

function UnitBar({ unit, locked, mineOnly, canCopy, deleting, onRename, onDelete, onToggleMine, onCopy, onPhoto, fileCount, onFiles }: UnitBarProps) {
  const photos = unit.photos.filter((p) => !p.measurement_id && isImageName(p.file_name))
  const qty = unit.measurements.reduce((s, m) => s + m.quantity, 0)
  const chip = 'min-h-[44px] rounded-xl border px-2.5 text-xs font-extrabold whitespace-nowrap'
  return (
    <div className="shrink-0 space-y-2 border-b border-slate-200 bg-slate-100 px-3 py-2">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="flex min-w-0 items-center gap-1">
          <span className="truncate text-xs font-extrabold text-slate-900">{unit.name}</span>
          <span className="shrink-0 text-xs font-extrabold whitespace-nowrap text-indigo-700 tabular-nums">총 {qty}개</span>
          {!locked ? (
            <span className="flex shrink-0 items-center">
              <button
                type="button"
                aria-label="호수명 수정"
                onClick={onRename}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-slate-600"
              >
                <Pencil className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="호수 삭제"
                disabled={deleting}
                onClick={onDelete}
                className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-xl text-rose-600 disabled:opacity-40"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <select
            aria-label="세대 상태"
            disabled={locked}
            value={unit.status}
            onChange={(e) => patchRow('units', unit.id, { status: e.target.value as UnitStatus }).catch(toastError)}
            className={`${chip} border-slate-300 bg-white disabled:opacity-60`}
          >
            {UNIT_STATUSES.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <button type="button" disabled={locked || !canCopy} onClick={onCopy} className={`${chip} border-slate-300 bg-white text-slate-800 disabled:opacity-50`}>
            이전호수 복사
          </button>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <div className="no-scrollbar flex min-w-0 items-center gap-1.5 overflow-x-auto">
          <label
            className={`${chip} flex shrink-0 items-center gap-1 ${locked ? 'border-slate-300 bg-slate-200 text-slate-400' : 'cursor-pointer border-indigo-200 bg-white text-indigo-700'}`}
          >
            <Camera className="h-4 w-4" /> 세대사진({photos.length})
            <input
              type="file"
              accept="image/*"
              disabled={locked}
              className="sr-only"
              onChange={(e) => {
                onPhoto(e.target.files?.[0])
                e.target.value = ''
              }}
            />
          </label>
          <button type="button" onClick={onFiles} className={`${chip} flex shrink-0 items-center gap-1 border-indigo-200 bg-white text-indigo-700`}>
            <Paperclip className="h-4 w-4" /> 파일첨부({fileCount})
          </button>
          {photos.map((p) => (
            <PhotoThumb key={p.id} photo={p} editable={!locked} className="h-11 w-11 shrink-0 rounded-xl border-2 border-indigo-400" />
          ))}
        </div>
        <button
          type="button"
          onClick={onToggleMine}
          className={`${chip} shrink-0 ${mineOnly ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-300 bg-white text-slate-600'}`}
        >
          {mineOnly ? '내 입력만' : '전체 실측자'}
        </button>
      </div>
    </div>
  )
}

type RowCardProps = { no: number; row: Measurement; site: Site; photoCount: number; onOpen: () => void }

function RowCard({ no, row: m, site, photoCount, onOpen }: RowCardProps) {
  const diffs = changedOptions({ ...site.default_options, ...m.options }, site.default_options)
  const warn = outOfLimit(m.width_l, m.height_h)
  const border = !m.is_verified ? 'border-amber-400 bg-amber-50' : warn ? 'border-rose-400 bg-white' : 'border-slate-200 bg-white'
  return (
    <button type="button" onClick={onOpen} className={`block w-full space-y-1.5 rounded-2xl border-2 p-3 text-left shadow-sm active:scale-[0.99] ${border}`}>
      <div className="flex flex-nowrap items-center justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5">
          <span className="shrink-0 text-xs font-extrabold text-slate-400 tabular-nums">#{no}</span>
          <span className="truncate text-sm font-extrabold text-slate-900">{m.location}</span>
          {!m.is_verified ? (
            <span className="shrink-0 rounded bg-amber-400 px-1.5 py-0.5 text-xs font-extrabold whitespace-nowrap text-slate-950">미검토</span>
          ) : null}
        </div>
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span className={`text-sm font-extrabold tabular-nums ${warn ? 'text-rose-600' : 'text-slate-900'}`}>
            {m.width_l} × {m.height_h}
          </span>
          <span className="shrink-0 rounded-lg bg-indigo-600 px-2 py-0.5 text-xs font-extrabold whitespace-nowrap text-white tabular-nums">{m.quantity}개</span>
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 text-xs">
        <span className={`truncate font-bold ${diffs.length ? 'text-indigo-700' : 'text-slate-400'}`}>
          {diffs.length ? `★변경: ${diffs.join(' · ')}` : '현장 기본옵션 동일'}
        </span>
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
          <span className="text-xs font-bold text-slate-400">{m.measurer_name}</span>
          {photoCount > 0 ? (
            <span className="flex items-center gap-0.5 rounded bg-sky-100 px-1.5 py-0.5 text-xs font-extrabold text-sky-800">
              <Image className="h-3.5 w-3.5" />
              {photoCount}
            </span>
          ) : null}
        </div>
      </div>
      {m.remarks ? <div className="truncate rounded-lg bg-rose-50 px-2 py-1 text-xs font-bold text-rose-700">비고: {m.remarks}</div> : null}
    </button>
  )
}
