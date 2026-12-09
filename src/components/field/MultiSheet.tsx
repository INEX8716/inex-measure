import { Lock } from 'lucide-react'
import { useState } from 'react'
import { draftId, useDraftAutosave } from '../../lib/drafts.ts'
import { addItems } from '../../lib/measureActions.ts'
import { changedOptions, sameName, validationWarnings, type SiteBundle } from '../../lib/siteModel.ts'
import { toast, toastError } from '../../lib/toast.ts'
import type { DraftItem } from '../../types/measure.ts'
import type { Profile } from '../../types/profile.ts'
import type { UnitTarget, VoiceResult } from '../../utils/voiceParser.ts'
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
  const { site } = bundle
  const locked = site.locked
  const [items, setItems] = useState(() => result.items.map((item, key) => ({ key, item })))
  const [saving, setSaving] = useState(false)
  const unit = bundle.units.find((u) => sameName(u.name, result.unitName)) ?? null

  const id = draftId(site.id, { unitName: result.unitName, multi: true })
  const target: UnitTarget = { unitName: result.unitName, badge: result.badge, tone: result.tone }
  const dirty = items.length > 0
  const finish = useDraftAutosave(
    id,
    dirty
      ? {
          site_id: site.id,
          kind: 'multi',
          row_id: null,
          target,
          items: items.map((x) => x.item),
          photos: [],
          rawText: result.rawText,
        }
      : null,
  )

  const set = (key: number, patch: Partial<DraftItem>) =>
    setItems((list) => list.map((x) => (x.key === key ? { ...x, item: { ...x.item, ...patch } } : x)))

  function handleBack() {
    if (dirty) toast('입력하던 내용은 임시 저장되었습니다.')
    onClose()
  }

  async function handleCancel() {
    if (locked) {
      handleBack()
      return
    }
    if (dirty) {
      if (!confirm('입력한 내용을 버릴까요?')) return
      await finish()
    }
    onClose()
  }

  async function handleRetryVoice() {
    await finish()
    onRetryVoice()
  }

  async function save() {
    if (locked) return
    // 치수가 빠진 항목을 조용히 버리지 않고 사용자가 채우거나 제거하게 한다
    if (items.some(({ item }) => !item.location.trim() || item.width_l <= 0 || item.height_h <= 0 || item.quantity < 1)) {
      return toast('치수나 수량이 빠진 항목이 있습니다. 입력하거나 제거해 주세요.', 'warning')
    }
    setSaving(true)
    try {
      const saved = await addItems(site, result.unitName, items.map((x) => x.item), profile, { rawText: result.rawText })
      await finish()
      onSaved(saved.name)
    } catch (error) {
      setSaving(false)
      toastError(error)
    }
  }

  const input =
    'mt-0.5 min-h-[44px] w-full rounded-xl border-2 border-slate-300 bg-white px-2.5 py-2 text-base font-extrabold tabular-nums disabled:bg-slate-100'
  return (
    <Modal title={`다중 창문 파싱 검수 (${items.length}건)`} onClose={() => void handleCancel()} onBack={handleBack}>
      {locked ? (
        <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 px-3 py-2.5 text-xs font-extrabold text-rose-800">
          <Lock className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>사무실이 접수완료(잠금)했습니다. 입력한 내용은 이 기기에 보관되며 잠금이 풀리면 이어서 저장할 수 있습니다.</span>
        </div>
      ) : null}

      <div className="space-y-1.5 rounded-xl bg-slate-100 p-2.5 text-xs font-bold text-slate-700">
        <div>🎤 원문: "{result.rawText}"</div>
        <RuleBadge tone={result.tone}>{result.badge}</RuleBadge>
      </div>

      {items.map(({ key, item }, idx) => {
        const diffs = changedOptions(item.options, site.default_options)
        return (
          <div key={key} className="space-y-2 rounded-2xl border-2 border-slate-200 bg-slate-50/50 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-extrabold text-indigo-700">항목 #{idx + 1}</span>
              {!locked ? (
                <button
                  type="button"
                  onClick={() => (items.length > 1 ? setItems((l) => l.filter((x) => x.key !== key)) : void handleCancel())}
                  className="-my-2 flex min-h-[44px] items-center px-3 text-xs font-extrabold text-rose-600"
                >
                  제거
                </button>
              ) : null}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs font-bold text-slate-600">
              <label>
                위치
                <input disabled={locked} value={item.location} onChange={(e) => set(key, { location: e.target.value })} className={`${input} text-slate-900`} />
              </label>
              <label>
                수량
                <NumberInput
                  label="수량"
                  disabled={locked}
                  value={item.quantity}
                  onChange={(quantity) => set(key, { quantity })}
                  className={`${input} text-slate-900`}
                />
              </label>
              <label>
                가로 L (mm)
                <NumberInput
                  label="가로 L"
                  disabled={locked}
                  value={item.width_l}
                  onChange={(width_l) => set(key, { width_l })}
                  className={`${input} text-slate-900`}
                />
              </label>
              <label>
                세로 H (mm)
                <NumberInput
                  label="세로 H"
                  disabled={locked}
                  value={item.height_h}
                  onChange={(height_h) => set(key, { height_h })}
                  className={`${input} text-slate-900`}
                />
              </label>
            </div>
            <div className={`text-xs font-bold ${diffs.length ? 'text-indigo-700' : 'text-slate-400'}`}>
              {diffs.length ? `★변경옵션: ${diffs.join(' · ')}` : '현장 기본옵션 동일'}
              {item.remarks ? <span className="block text-rose-700">비고: {item.remarks}</span> : null}
            </div>
            <WarningList warnings={validationWarnings(unit, item)} />
          </div>
        )
      })}

      <div className="flex gap-2">
        {locked ? (
          <ModalButton onClick={handleBack}>닫기</ModalButton>
        ) : (
          <>
            <ModalButton onClick={() => void handleRetryVoice()}>재녹음</ModalButton>
            <ModalButton tone="primary" disabled={saving} onClick={() => void save()}>
              전체 확정 저장 ({items.length}건)
            </ModalButton>
          </>
        )}
      </div>
    </Modal>
  )
}
