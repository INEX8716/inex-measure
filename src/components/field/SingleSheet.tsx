import { Camera, X } from 'lucide-react'
import { useState } from 'react'
import { addItems, removeItem, updateItem } from '../../lib/measureActions.ts'
import { resizePhoto, useBlobUrl } from '../../lib/photo.ts'
import { changedOptions, sameName, validationWarnings, type SiteBundle, type UnitBundle } from '../../lib/siteModel.ts'
import { toast, toastError } from '../../lib/toast.ts'
import { QUICK_REMARKS, type DraftItem, type Measurement } from '../../types/measure.ts'
import type { Profile } from '../../types/profile.ts'
import type { UnitTarget } from '../../utils/voiceParser.ts'
import { NumberInput, OptionButtons } from '../fields.tsx'
import { Modal, ModalButton, RuleBadge, WarningList } from '../Modal.tsx'
import { PhotoMarkupModal, PhotoThumb } from '../PhotoMarkupModal.tsx'

const MAX_PHOTOS = 5

type SingleSheetProps = {
  bundle: SiteBundle
  target: UnitTarget
  /** 있으면 수정, 없으면 신규 */
  row?: Measurement
  initial: DraftItem
  rawText?: string
  profile: Profile
  onClose: () => void
  onSaved: (unitName: string) => void
  onRetryVoice?: () => void
}

export function SingleSheet({ bundle, target, row, initial, rawText, profile, onClose, onSaved, onRetryVoice }: SingleSheetProps) {
  const { site } = bundle
  const locked = site.locked
  const unit: UnitBundle | null =
    (row ? bundle.units.find((u) => u.id === row.unit_id) : bundle.units.find((u) => sameName(u.name, target.unitName))) ?? null
  const [item, setItem] = useState<DraftItem>(initial)
  const [expanded, setExpanded] = useState(false)
  const [drafts, setDrafts] = useState<Blob[]>([])
  const [saving, setSaving] = useState(false)
  const set = (patch: Partial<DraftItem>) => setItem((it) => ({ ...it, ...patch }))

  const diffs = changedOptions(item.options, site.default_options)
  const saved = row && unit ? unit.photos.filter((p) => p.measurement_id === row.id) : []
  const photoCount = saved.length + drafts.length
  const o = item.options

  async function addPhoto(file: File | undefined) {
    if (!file) return
    try {
      const blob = await resizePhoto(file)
      setDrafts((d) => [...d, blob])
    } catch (error) {
      toastError(error)
    }
  }

  async function save() {
    if (!item.location.trim() || item.width_l <= 0 || item.height_h <= 0 || item.quantity < 1) {
      return toast('위치와 가로(L)·세로(H) 치수, 수량을 정확히 입력해 주세요.', 'warning')
    }
    setSaving(true)
    try {
      if (row && unit) {
        await updateItem(site, unit, row, { ...item, location: item.location.trim() }, drafts, profile)
        onSaved(unit.name)
      } else {
        const savedUnit = await addItems(site, target.unitName, [item], profile, { rawText, photos: drafts })
        onSaved(savedUnit.name)
      }
    } catch (error) {
      setSaving(false)
      toastError(error)
    }
  }

  const label = 'mb-1 block text-[11px] font-extrabold text-slate-600'
  const small = 'w-full rounded-xl border border-slate-300 px-2.5 py-2 text-base font-bold disabled:bg-slate-100 sm:text-xs'
  const big =
    'w-full rounded-xl border-2 border-indigo-300 px-3 py-2.5 text-center text-xl font-extrabold tabular-nums focus:border-indigo-600 focus:outline-none disabled:bg-slate-100'
  const step = 'h-10 w-10 shrink-0 rounded-xl bg-slate-200 text-base font-extrabold disabled:opacity-40'

  return (
    <Modal
      onClose={onClose}
      title={
        <>
          {row ? '실측 항목 상세 · 수정' : '실측 항목 확인 · 추가'}
          <span className="mt-1 block">
            <RuleBadge tone={target.tone}>{target.badge}</RuleBadge>
          </span>
        </>
      }
    >
      {rawText ? (
        <div className="flex items-center justify-between gap-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2.5 text-[11px] font-bold text-indigo-900">
          <span className="line-clamp-2">🎤 "{rawText}"</span>
          <button type="button" onClick={onRetryVoice} className="shrink-0 text-indigo-700 underline">
            재녹음
          </button>
        </div>
      ) : null}

      <WarningList warnings={validationWarnings(unit, item, row?.id)} />

      <div className="grid grid-cols-2 gap-2.5">
        <label>
          <span className={label}>위치 (방/창호명)</span>
          <input
            disabled={locked}
            value={item.location}
            onChange={(e) => set({ location: e.target.value })}
            className="w-full rounded-xl border border-slate-300 px-3 py-2.5 text-base font-extrabold disabled:bg-slate-100"
          />
        </label>
        <div>
          <span className={label}>수량 (개)</span>
          <div className="flex items-center gap-1.5">
            <button type="button" aria-label="수량 감소" disabled={locked} onClick={() => set({ quantity: Math.max(1, item.quantity - 1) })} className={step}>
              -
            </button>
            <NumberInput
              label="수량"
              disabled={locked}
              value={item.quantity}
              onChange={(quantity) => set({ quantity })}
              className="w-full min-w-0 rounded-xl border border-slate-300 py-2 text-center text-base font-extrabold tabular-nums disabled:bg-slate-100"
            />
            <button type="button" aria-label="수량 증가" disabled={locked} onClick={() => set({ quantity: item.quantity + 1 })} className={step}>
              +
            </button>
          </div>
        </div>
        <div>
          <span className={label}>규격 L (가로 mm)</span>
          <NumberInput label="가로 L" disabled={locked} value={item.width_l} onChange={(width_l) => set({ width_l })} className={big} />
        </div>
        <div>
          <span className={label}>규격 H (세로 mm)</span>
          <NumberInput label="세로 H" disabled={locked} value={item.height_h} onChange={(height_h) => set({ height_h })} className={big} />
        </div>
      </div>

      <div className="space-y-2 rounded-2xl border border-slate-200 bg-slate-50 p-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-extrabold text-slate-800">
            방충망 옵션{' '}
            {diffs.length ? <span className="text-indigo-700">({diffs.length}개 변경)</span> : <span className="font-semibold text-slate-400">(기본 동일)</span>}
          </span>
          <button type="button" onClick={() => setExpanded(!expanded)} className="text-xs font-extrabold text-indigo-600">
            {expanded ? '접기 ▲' : '옵션 변경 ▼'}
          </button>
        </div>
        {expanded ? (
          <div className="space-y-2 text-xs">
            <label className="block text-[10px] font-extrabold text-slate-500">
              프레임 색상코드
              <input
                disabled={locked}
                value={o.frameColor}
                onChange={(e) => set({ options: { ...o, frameColor: e.target.value.toUpperCase() } })}
                className="mt-0.5 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-base font-extrabold text-slate-900 sm:text-xs"
              />
            </label>
            <OptionButtons disabled={locked} options={o} onChange={(options) => set({ options })} />
          </div>
        ) : (
          <p className="text-[11px] font-bold text-slate-600">
            캡:{o.capColor} · 색상:{o.frameColor} · {o.capType} · {o.installPos} · {o.handleType} · {o.lockType} · {o.openDir} · {o.oldNew} · {o.frameSide}
          </p>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <label>
          <span className={label}>피스</span>
          <input disabled={locked} value={item.pis} placeholder="예: 4x25" onChange={(e) => set({ pis: e.target.value })} className={small} />
        </label>
        <label>
          <span className={label}>로프 사이즈</span>
          <input disabled={locked} value={item.rope} placeholder="사이즈 기입" onChange={(e) => set({ rope: e.target.value })} className={small} />
        </label>
      </div>

      <div>
        <label>
          <span className={label}>특기사항 (비고)</span>
          <input disabled={locked} value={item.remarks} placeholder="제작·시공 특기사항 입력" onChange={(e) => set({ remarks: e.target.value })} className={small} />
        </label>
        {!locked ? (
          <div className="mt-1.5 flex flex-wrap gap-1">
            {QUICK_REMARKS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => !item.remarks.includes(r) && set({ remarks: item.remarks ? `${item.remarks}, ${r}` : r })}
                className="rounded-md bg-slate-100 px-2 py-1 text-[10px] font-bold text-slate-700 hover:bg-indigo-100"
              >
                + {r}
              </button>
            ))}
          </div>
        ) : null}
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-extrabold text-slate-600">
            창문 현장사진 ({photoCount}/{MAX_PHOTOS}) · 누르면 마킹
          </span>
          {!locked && photoCount < MAX_PHOTOS ? (
            <label className="flex cursor-pointer items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1.5 text-[11px] font-extrabold text-indigo-700">
              <Camera className="h-3.5 w-3.5" /> 촬영/첨부
              <input
                type="file"
                accept="image/*"
                className="sr-only"
                onChange={(e) => {
                  void addPhoto(e.target.files?.[0])
                  e.target.value = ''
                }}
              />
            </label>
          ) : null}
        </div>
        {photoCount ? (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {saved.map((p) => (
              <PhotoThumb key={p.id} photo={p} editable={!locked} className="h-16 w-16 shrink-0 rounded-xl border-2 border-indigo-300" />
            ))}
            {drafts.map((blob, i) => (
              <DraftThumb
                key={i}
                blob={blob}
                onReplace={(next) => setDrafts((d) => d.map((b, j) => (j === i ? next : b)))}
                onRemove={() => setDrafts((d) => d.filter((_, j) => j !== i))}
              />
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex gap-2 pt-1">
        {row && !locked ? (
          <ModalButton
            tone="danger"
            onClick={() => {
              removeItem(row).catch(toastError)
              onClose()
            }}
          >
            삭제
          </ModalButton>
        ) : null}
        <ModalButton onClick={onClose}>{locked ? '닫기' : '취소'}</ModalButton>
        {!locked ? (
          <ModalButton tone="primary" disabled={saving} onClick={() => void save()}>
            확정 및 저장
          </ModalButton>
        ) : null}
      </div>
    </Modal>
  )
}

function DraftThumb({ blob, onReplace, onRemove }: { blob: Blob; onReplace: (b: Blob) => void; onRemove: () => void }) {
  const url = useBlobUrl(blob)
  const [open, setOpen] = useState(false)
  return (
    <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-xl border-2 border-dashed border-indigo-300">
      <button type="button" aria-label="저장 전 사진 마킹" onClick={() => setOpen(true)} className="h-full w-full">
        {url ? <img src={url} alt="" className="h-full w-full object-cover" /> : null}
      </button>
      <button type="button" aria-label="사진 제거" onClick={onRemove} className="absolute top-0.5 right-0.5 rounded-full bg-rose-600 p-0.5 text-white">
        <X className="h-3.5 w-3.5" />
      </button>
      {open ? <PhotoMarkupModal load={async () => blob} fileName="저장 전 사진" onClose={() => setOpen(false)} onSave={onReplace} /> : null}
    </div>
  )
}
