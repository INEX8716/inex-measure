import { useState } from 'react'
import { useAuth } from '../auth/AuthProvider.tsx'
import { insertRows, patchRow } from '../lib/offlineDb.ts'
import { normalizeName, sameName } from '../lib/siteModel.ts'
import { toast, toastError } from '../lib/toast.ts'
import { DEFAULT_OPTIONS, RECENT_FRAME_COLORS, SHIP_METHODS, type Site, type Unit } from '../types/measure.ts'
import { OptionButtons } from './fields.tsx'
import { Modal, ModalButton } from './Modal.tsx'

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
  }))
  const [unitText, setUnitText] = useState('')
  const set = (patch: Partial<typeof form>) => setForm((f) => ({ ...f, ...patch }))
  const setFrame = (frameColor: string) => set({ default_options: { ...form.default_options, frameColor } })

  async function save() {
    const values = { ...form, install_date: form.install_date || null }
    for (const { key } of TEXT_FIELDS) if (key !== 'install_date') values[key] = values[key].trim()
    if (!values.site_name) return toast('현장명을 입력해 주세요.', 'warning')

    const now = new Date().toISOString()
    try {
      if (site) {
        await patchRow('sites', site.id, { ...values, updated_at: now })
        toast('현장 정보 및 기본 옵션이 저장되었습니다.', 'success')
      } else {
        const id = crypto.randomUUID()
        const names: string[] = []
        for (const raw of unitText.split(/[,\n]/)) {
          const name = normalizeName(raw)
          if (name && !names.some((n) => sameName(n, name))) names.push(name)
        }
        await insertRows('sites', [
          {
            id,
            ...values,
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
        const units: Unit[] = names.map((name, i) => ({
          id: crypto.randomUUID(),
          site_id: id,
          name,
          status: '진행중',
          sort_order: i,
          created_at: now,
        }))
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
        {!site ? (
          <label className="col-span-2 font-extrabold text-slate-600">
            사전 등록 동·호수 명단 (쉼표 또는 줄바꿈으로 구분)
            <textarea
              rows={2}
              value={unitText}
              onChange={(e) => setUnitText(e.target.value)}
              placeholder="예: 101동 501호, 101동 502호, 101동 503호"
              className={input}
            />
          </label>
        ) : null}
      </div>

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
