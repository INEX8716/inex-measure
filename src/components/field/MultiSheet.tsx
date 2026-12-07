import { useState } from 'react'
import { addItems } from '../../lib/measureActions.ts'
import { changedOptions, sameName, validationWarnings, type SiteBundle } from '../../lib/siteModel.ts'
import { toast, toastError } from '../../lib/toast.ts'
import type { DraftItem } from '../../types/measure.ts'
import type { Profile } from '../../types/profile.ts'
import type { VoiceResult } from '../../utils/voiceParser.ts'
import { NumberInput } from '../fields.tsx'
import { Modal, ModalButton, RuleBadge, WarningList } from '../Modal.tsx'

type MultiSheetProps = {
  bundle: SiteBundle
  result: VoiceResult
  profile: Profile
  onClose: () => void
  onSaved: (unitName: string) => void
  onRetryVoice: () => void
}

export function MultiSheet({ bundle, result, profile, onClose, onSaved, onRetryVoice }: MultiSheetProps) {
  const [items, setItems] = useState(() => result.items.map((item, key) => ({ key, item })))
  const [saving, setSaving] = useState(false)
  const unit = bundle.units.find((u) => sameName(u.name, result.unitName)) ?? null

  const set = (key: number, patch: Partial<DraftItem>) =>
    setItems((list) => list.map((x) => (x.key === key ? { ...x, item: { ...x.item, ...patch } } : x)))

  async function save() {
    // 치수가 빠진 항목을 조용히 버리지 않고 사용자가 채우거나 제거하게 한다
    if (items.some(({ item }) => !item.location.trim() || item.width_l <= 0 || item.height_h <= 0 || item.quantity < 1)) {
      return toast('치수나 수량이 빠진 항목이 있습니다. 입력하거나 제거해 주세요.', 'warning')
    }
    setSaving(true)
    try {
      const saved = await addItems(bundle.site, result.unitName, items.map((x) => x.item), profile, { rawText: result.rawText })
      onSaved(saved.name)
    } catch (error) {
      setSaving(false)
      toastError(error)
    }
  }

  const input = 'w-full rounded-lg border-2 border-slate-300 bg-white px-2 py-1.5 text-base font-extrabold tabular-nums'
  return (
    <Modal title={`다중 창문 파싱 검수 (${items.length}건)`} onClose={onClose}>
      <div className="space-y-1.5 rounded-xl bg-slate-100 p-2.5 text-[11px] font-bold text-slate-700">
        <div>🎤 원문: "{result.rawText}"</div>
        <RuleBadge tone={result.tone}>{result.badge}</RuleBadge>
      </div>

      {items.map(({ key, item }, idx) => {
        const diffs = changedOptions(item.options, bundle.site.default_options)
        return (
          <div key={key} className="space-y-2 rounded-2xl border-2 border-slate-200 bg-slate-50/50 p-3">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold text-indigo-700">항목 #{idx + 1}</span>
              <button
                type="button"
                onClick={() => (items.length > 1 ? setItems((l) => l.filter((x) => x.key !== key)) : onClose())}
                className="p-1 text-[11px] font-bold text-rose-600"
              >
                제거
              </button>
            </div>
            <div className="grid grid-cols-2 gap-1.5 text-[10px] font-bold text-slate-500">
              <label>
                위치
                <input value={item.location} onChange={(e) => set(key, { location: e.target.value })} className={`${input} text-slate-900`} />
              </label>
              <label>
                수량
                <NumberInput label="수량" value={item.quantity} onChange={(quantity) => set(key, { quantity })} className={`${input} text-slate-900`} />
              </label>
              <label>
                가로 L (mm)
                <NumberInput label="가로 L" value={item.width_l} onChange={(width_l) => set(key, { width_l })} className={`${input} text-slate-900`} />
              </label>
              <label>
                세로 H (mm)
                <NumberInput label="세로 H" value={item.height_h} onChange={(height_h) => set(key, { height_h })} className={`${input} text-slate-900`} />
              </label>
            </div>
            <div className={`text-[11px] font-bold ${diffs.length ? 'text-indigo-700' : 'text-slate-400'}`}>
              {diffs.length ? `★변경옵션: ${diffs.join(' · ')}` : '현장 기본옵션 동일'}
              {item.remarks ? <span className="block text-rose-700">비고: {item.remarks}</span> : null}
            </div>
            <WarningList warnings={validationWarnings(unit, item)} />
          </div>
        )
      })}

      <div className="flex gap-2">
        <ModalButton onClick={onRetryVoice}>재녹음</ModalButton>
        <ModalButton tone="primary" disabled={saving} onClick={() => void save()}>
          전체 확정 저장 ({items.length}건)
        </ModalButton>
      </div>
    </Modal>
  )
}
