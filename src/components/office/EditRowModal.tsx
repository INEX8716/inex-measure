import { useState } from 'react'
import { officeUpdateRow, type OfficePatch } from '../../lib/officeActions.ts'
import { changedOptions, outOfLimit } from '../../lib/siteModel.ts'
import { toast, toastError } from '../../lib/toast.ts'
import {
  DEFAULT_OPTIONS,
  LIMIT_H,
  LIMIT_L,
  QUICK_REMARKS,
  RECENT_FRAME_COLORS,
  type Measurement,
  type ScreenOptions,
  type Site,
} from '../../types/measure.ts'
import { NumberInput, OptionButtons } from '../fields.tsx'
import { Modal, ModalButton } from '../Modal.tsx'

type EditRowModalProps = {
  site: Site
  unitName: string
  row: Measurement
  onClose: () => void
  onSaved: () => void
}

const OPTION_KEYS: (keyof ScreenOptions)[] = [
  'capColor',
  'frameColor',
  'capType',
  'installPos',
  'handleType',
  'lockType',
  'openDir',
  'oldNew',
  'frameSide',
]

export function EditRowModal({ site, unitName, row, onClose, onSaved }: EditRowModalProps) {
  const initialOptions: ScreenOptions = { ...DEFAULT_OPTIONS, ...site.default_options, ...row.options }
  const [location, setLocation] = useState(row.location)
  const [widthL, setWidthL] = useState(row.width_l)
  const [heightH, setHeightH] = useState(row.height_h)
  const [quantity, setQuantity] = useState(row.quantity)
  const [options, setOptions] = useState<ScreenOptions>(initialOptions)
  const [pis, setPis] = useState(row.pis ?? '')
  const [rope, setRope] = useState(row.rope ?? '')
  const [remarks, setRemarks] = useState(row.remarks ?? '')
  const [markVerified, setMarkVerified] = useState(false)
  const [saving, setSaving] = useState(false)

  const diffs = changedOptions(options, site.default_options)
  const limitWarn = (widthL || heightH) && outOfLimit(widthL, heightH)

  async function save() {
    const trimmedLocation = location.trim()
    if (!trimmedLocation) {
      toast('위치를 입력해 주세요.', 'warning')
      return
    }
    if (widthL < 1 || heightH < 1 || quantity < 1) {
      toast('가로(L), 세로(H), 수량은 1 이상으로 입력해 주세요.', 'warning')
      return
    }

    const patch: OfficePatch = {}
    if (trimmedLocation !== row.location) patch.location = trimmedLocation
    if (widthL !== row.width_l) patch.width_l = widthL
    if (heightH !== row.height_h) patch.height_h = heightH
    if (quantity !== row.quantity) patch.quantity = quantity

    const optionPatch: Partial<ScreenOptions> = {}
    for (const key of OPTION_KEYS) {
      const nextVal = key === 'frameColor' ? options.frameColor.trim().toUpperCase() : options[key]
      if (nextVal !== initialOptions[key]) optionPatch[key] = nextVal
    }
    if (Object.keys(optionPatch).length > 0) patch.options = optionPatch

    const trimmedPis = pis.trim()
    if (trimmedPis !== (row.pis ?? '')) patch.pis = trimmedPis
    const trimmedRope = rope.trim()
    if (trimmedRope !== (row.rope ?? '')) patch.rope = trimmedRope
    const trimmedRemarks = remarks.trim()
    if (trimmedRemarks !== (row.remarks ?? '')) patch.remarks = trimmedRemarks
    if (!row.is_verified && markVerified) patch.is_verified = true

    if (Object.keys(patch).length === 0) {
      onClose()
      return
    }

    setSaving(true)
    try {
      await officeUpdateRow(row, patch)
      onSaved()
      onClose()
    } catch (error) {
      setSaving(false)
      toastError(error)
    }
  }

  const label = 'mb-1 block text-[11px] font-extrabold text-slate-600'
  const input = 'w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-xs font-bold focus:border-indigo-500 focus:outline-none'
  const numInput =
    'w-full rounded-xl border-2 border-indigo-200 bg-white px-3 py-2 text-center text-base font-extrabold tabular-nums focus:border-indigo-600 focus:outline-none'

  return (
    <Modal wide onClose={onClose} title={`실측 행 수정 · ${unitName}`}>
      {limitWarn ? (
        <div className="rounded-xl border border-rose-300 bg-rose-50 px-3 py-2 text-xs font-extrabold text-rose-800">
          ⚠ 제작 한계 규격 주의: 허용 범위 L {LIMIT_L.min}~{LIMIT_L.max}mm / H {LIMIT_H.min}~{LIMIT_H.max}mm
        </div>
      ) : null}

      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
        <label className="col-span-2">
          <span className={label}>위치 (방/창호명) *</span>
          <input value={location} onChange={(e) => setLocation(e.target.value)} className={input} />
        </label>
        <div>
          <span className={label}>가로 L (mm) *</span>
          <NumberInput label="가로 L" value={widthL} onChange={setWidthL} className={numInput} />
        </div>
        <div>
          <span className={label}>세로 H (mm) *</span>
          <NumberInput label="세로 H" value={heightH} onChange={setHeightH} className={numInput} />
        </div>
        <div className="col-span-2 sm:col-span-1">
          <span className={label}>수량 (개) *</span>
          <NumberInput label="수량" value={quantity} onChange={setQuantity} className={numInput} />
        </div>
        <label className="col-span-2 sm:col-span-1">
          <span className={label}>피스</span>
          <input value={pis} onChange={(e) => setPis(e.target.value)} placeholder="예: 4x25" className={input} />
        </label>
        <label className="col-span-2">
          <span className={label}>로프 사이즈</span>
          <input value={rope} onChange={(e) => setRope(e.target.value)} placeholder="사이즈 기입" className={input} />
        </label>
      </div>

      <div className="space-y-2.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
        <div className="flex flex-wrap items-center justify-between gap-1">
          <h4 className="font-extrabold text-slate-900">방충망 옵션</h4>
          <span className={`text-[11px] font-bold ${diffs.length ? 'text-indigo-700' : 'text-slate-400'}`}>
            {diffs.length ? `기본과 다름: ${diffs.join(' · ')}` : '현장 기본옵션 동일'}
          </span>
        </div>
        <div>
          <label htmlFor="editRowFrameColor" className="text-[10px] font-extrabold text-slate-500">
            프레임 색상코드
          </label>
          <div className="mt-0.5 flex flex-wrap gap-1.5">
            <input
              id="editRowFrameColor"
              value={options.frameColor}
              onChange={(e) => setOptions({ ...options, frameColor: e.target.value.toUpperCase() })}
              className="w-32 rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-extrabold"
            />
            {RECENT_FRAME_COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => setOptions({ ...options, frameColor: c })}
                className={`rounded-lg border px-2 py-1 text-[10px] font-extrabold ${
                  options.frameColor === c ? 'border-slate-900 bg-slate-900 text-white' : 'border-slate-300 bg-white text-slate-600'
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>
        <OptionButtons columns options={options} onChange={setOptions} />
      </div>

      <div>
        <label>
          <span className={label}>특기사항 (비고)</span>
          <input value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="제작·시공 특기사항 입력" className={input} />
        </label>
        <div className="mt-1.5 flex flex-wrap gap-1">
          {QUICK_REMARKS.map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => !remarks.includes(r) && setRemarks(remarks ? `${remarks}, ${r}` : r)}
              className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-indigo-100"
            >
              + {r}
            </button>
          ))}
        </div>
      </div>

      {!row.is_verified ? (
        <label className="flex cursor-pointer items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2.5 text-xs font-extrabold text-amber-950">
          <input
            type="checkbox"
            checked={markVerified}
            onChange={(e) => setMarkVerified(e.target.checked)}
            className="h-4 w-4 accent-amber-600"
          />
          검토 완료로 표시
        </label>
      ) : null}

      <div className="flex gap-2 pt-1">
        <ModalButton onClick={onClose}>취소</ModalButton>
        <ModalButton tone="primary" disabled={saving} onClick={() => void save()}>
          {saving ? '저장 중...' : '수정 저장'}
        </ModalButton>
      </div>
    </Modal>
  )
}
