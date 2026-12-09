import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { useFieldUsers } from '../lib/fieldUsers.ts'
import { insertRows, patchRow } from '../lib/offlineDb.ts'
import { newUnits } from '../lib/measureActions.ts'
import { toast, toastError } from '../lib/toast.ts'
import { DEFAULT_OPTIONS, RECENT_FRAME_COLORS, SHIP_METHODS, type Site } from '../types/measure.ts'
import { OptionButtons } from './fields.tsx'
import { Modal, ModalButton } from './Modal.tsx'
import { UnitBatchEditor, useUnitBatch } from './UnitBatchEditor.tsx'

type SiteModalProps = {
  office: boolean
  site?: Site
  onClose: () => void
  onCreated?: (siteId: string) => void
}

function localToday(): string {
  const d = new Date()
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 10)
}

const TEXT_FIELDS = [
  { key: 'site_name', label: '현장명 *', placeholder: '예: 광교 자이', span: 'col-span-2 sm:col-span-1' },
  { key: 'builder', label: '건설사', placeholder: '예: GS건설', span: 'col-span-2 sm:col-span-1' },
  { key: 'address', label: '현장주소', placeholder: '도로명 주소 입력', span: 'col-span-2' },
  { key: 'installer_name', label: '시공자(대표)', placeholder: '', span: '' },
  { key: 'install_date', label: '시공일자', placeholder: '', span: '' },
  { key: 'manager_name', label: '담당자', placeholder: '', span: '' },
  { key: 'client_name', label: '발주처', placeholder: '', span: '' },
  { key: 'ship_date', label: '출하일', placeholder: '예: 12/05', span: '' },
] as const

/** 현장 생성·배포(사무실) / 긴급 임시등록(현장) / 정보·프리셋 수정 공용 */
export function SiteModal({ office, site, onClose, onCreated }: SiteModalProps) {
  const { profile } = useAuth()
  const readOnly = !office && !!site?.locked
  const [form, setForm] = useState(() => ({
    site_name: site?.site_name ?? '',
    builder: site?.builder ?? '',
    address: site?.address ?? '',
    installer_name: site?.installer_name ?? (office ? '' : (profile?.name ?? '')),
    install_date: site ? (site.install_date ?? '') : localToday(),
    manager_name: site?.manager_name ?? (office ? (profile?.name ?? '') : ''),
    client_name: site?.client_name ?? '',
    ship_date: site?.ship_date ?? '',
    ship_method: site?.ship_method ?? '3.용차',
    default_options: { ...DEFAULT_OPTIONS, ...site?.default_options },
    assignee_ids: site?.assignee_ids ? [...site.assignee_ids] : [],
  }))
  const batch = useUnitBatch()
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const setFrame = (frameColor: string) => set({ default_options: { ...form.default_options, frameColor } })

  async function save() {
    const { assignee_ids, ...baseForm } = form
    const values = { ...baseForm, install_date: form.install_date || null }
    for (const { key } of TEXT_FIELDS) if (key !== 'install_date') values[key] = values[key].trim()
    if (!values.site_name) return toast('현장명을 입력해 주세요.', 'warning')

    if (office) {
      if (site) {
        const prevIds = site.assignee_ids ?? []
        const removed = prevIds.some((id) => !assignee_ids.includes(id))
        if (
          removed &&
          !confirm(
            '빠진 실측자는 이 현장을 볼 수 없게 됩니다. 그 사람이 아직 보내지 못한 입력은 다시 지정될 때까지 전송되지 않습니다. 저장할까요?',
          )
        ) {
          return
        }
      } else if (assignee_ids.length === 0) {
        if (!confirm('담당 실측자를 지정하지 않으면 현장 앱에 보이지 않습니다. 그대로 만들까요?')) return
      }
    }

    const now = new Date().toISOString()
    try {
      if (site) {
        await patchRow('sites', site.id, office ? { ...values, assignee_ids, updated_at: now } : { ...values, updated_at: now })
        toast('현장 정보 및 기본 옵션이 저장되었습니다.', 'success')
      } else {
        const id = crypto.randomUUID()
        await insertRows('sites', [
          {
            id,
            ...values,
            assignee_ids: office ? assignee_ids : profile ? [profile.id] : [],
            origin_type: office ? '사무실배포' : '임시등록',
            status: '작성중',
            locked: false,
            submission_round: 0,
            last_submitted_at: null,
            office_memo: '',
            deduction_l: 0,
            deduction_h: 0,
            created_by: profile?.id ?? null,
            created_at: now,
            updated_at: now,
          },
        ])
        const units = newUnits(id, batch.result())
        if (units.length) await insertRows('units', units)
        toast(office ? `'${values.site_name}' 현장이 현장 앱에 배포되었습니다.` : `'${values.site_name}' 임시 현장이 등록되었습니다.`, 'success')
        onCreated?.(id)
      }
      onClose()
    } catch (error) {
      toastError(error)
    }
  }

  const input = 'mt-0.5 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 font-bold disabled:bg-slate-100'
  return (
    <Modal
      wide
      onClose={onClose}
      title={site ? '현장 기본 정보 · 방충망 프리셋 설정' : office ? '새 현장 생성 및 현장 앱 배포' : '긴급 임시 현장 등록'}
    >
      {!office && !site ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs font-bold text-amber-900">
          사무실 미배정 현장일 때만 임시 등록하세요. 사무실에서 정식 현장으로 승인할 수 있습니다.
        </p>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 text-xs">
        {TEXT_FIELDS.map(({ key, label, placeholder, span }) => (
          <label key={key} className={`font-extrabold text-slate-600 ${span}`}>
            {label}
            <input
              type={key === 'install_date' ? 'date' : 'text'}
              disabled={readOnly}
              value={form[key]}
              placeholder={placeholder}
              onChange={(e) => set({ [key]: e.target.value })}
              className={input}
            />
          </label>
        ))}
        <label className="font-extrabold text-slate-600">
          출하방법
          <select disabled={readOnly} value={form.ship_method} onChange={(e) => set({ ship_method: e.target.value })} className={input}>
            {SHIP_METHODS.map((m) => (
              <option key={m}>{m}</option>
            ))}
          </select>
        </label>
      </div>

      {office ? (
        <AssigneePicker
          initialIds={site?.assignee_ids ?? []}
          selected={form.assignee_ids}
          onChange={(assignee_ids) => set({ assignee_ids })}
        />
      ) : null}

      {!site ? <UnitBatchEditor batch={batch} /> : null}

      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
        <h4 className="font-extrabold text-slate-900">방충망 기본 옵션 프리셋 (새 실측 행에 자동 적용)</h4>
        <div>
          <label className="text-[10px] font-extrabold text-slate-500" htmlFor="siteFrameColor">
            프레임 색상코드
          </label>
          <div className="mt-0.5 flex flex-wrap gap-1.5">
            <input
              id="siteFrameColor"
              disabled={readOnly}
              value={form.default_options.frameColor}
              onChange={(e) => setFrame(e.target.value.toUpperCase())}
              className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-extrabold"
            />
            {RECENT_FRAME_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                disabled={readOnly}
                onClick={() => setFrame(c)}
                className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                  form.default_options.frameColor === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <OptionButtons columns disabled={readOnly} options={form.default_options} onChange={(default_options) => set({ default_options })} />
      </div>

      <div className="flex gap-2">
        <ModalButton onClick={onClose}>{readOnly ? '닫기' : '취소'}</ModalButton>
        {!readOnly ? (
          <ModalButton tone="primary" onClick={() => void save()}>
            {site ? '설정 저장' : office ? '현장 생성 및 배포' : '임시 현장 등록'}
          </ModalButton>
        ) : null}
      </div>
    </Modal>
  )
}

function AssigneePicker({
  initialIds,
  selected,
  onChange,
}: {
  initialIds: string[]
  selected: string[]
  onChange: (next: string[]) => void
}) {
  const users = useFieldUsers()
  const [timedOut, setTimedOut] = useState(() => !navigator.onLine)

  useEffect(() => {
    if (users !== null || timedOut) return
    const timer = window.setTimeout(() => setTimedOut(true), 3000)
    return () => clearTimeout(timer)
  }, [users, timedOut])

  const visible = users?.filter((u) => u.active || initialIds.includes(u.id) || selected.includes(u.id)) ?? []

  function toggle(id: string) {
    onChange(selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id])
  }

  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
      <div className="flex items-center justify-between gap-2">
        <h4 className="font-extrabold text-slate-900">담당 실측자</h4>
        <span className="text-[11px] font-bold text-slate-500">
          {selected.length > 0 ? `${selected.length}명 선택됨` : '미배정'}
        </span>
      </div>
      {users === null ? (
        <p className="text-[11px] font-bold text-slate-500">
          {timedOut ? '인터넷 연결 후 지정할 수 있습니다' : '실측자 목록을 불러오는 중...'}
        </p>
      ) : visible.length === 0 ? (
        <p className="text-[11px] font-bold text-slate-400">지정할 수 있는 현장 실측자가 없습니다.</p>
      ) : (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {visible.map((u) => {
            const checked = selected.includes(u.id)
            return (
              <label
                key={u.id}
                className={`flex cursor-pointer items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-bold ${
                  checked ? 'border-indigo-500 bg-indigo-50 text-indigo-950' : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-100'
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggle(u.id)}
                  className="h-4 w-4 shrink-0 accent-indigo-600"
                />
                <span className="min-w-0 truncate">
                  {u.name}
                  {!u.active ? <span className="ml-1 text-[10px] font-extrabold text-rose-600">(정지)</span> : null}
                </span>
              </label>
            )
          })}
        </div>
      )}
    </div>
  )
}
