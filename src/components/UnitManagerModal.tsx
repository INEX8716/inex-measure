import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { addUnits, confirmDeleteUnit, renameUnit } from '../lib/measureActions.ts'
import type { SiteBundle, UnitBundle } from '../lib/siteModel.ts'
import { toast, toastError } from '../lib/toast.ts'
import { Modal, ModalButton } from './Modal.tsx'
import { UnitBatchEditor, useUnitBatch } from './UnitBatchEditor.tsx'

export function UnitManagerModal({ bundle, onClose }: { bundle: SiteBundle; onClose: () => void }) {
  const { site, units } = bundle
  const batch = useUnitBatch(units.map((u) => u.name))
  const [busy, setBusy] = useState(false)
  const pending = batch.result()

  async function add() {
    setBusy(true)
    try {
      const count = await addUnits(site.id, pending)
      batch.reset()
      toast(`${count}세대를 등록했습니다.`, 'success')
    } catch (error) {
      toastError(error)
    } finally {
      setBusy(false)
    }
  }

  function close() {
    if (pending.length && !confirm(`아직 등록하지 않은 ${pending.length}세대가 있습니다. 그대로 닫을까요?`)) return
    onClose()
  }

  return (
    <Modal wide title={`세대 명단 관리 · ${site.site_name}`} onClose={close}>
      <UnitBatchEditor batch={batch} />
      <div className="flex">
        <ModalButton tone="primary" disabled={busy || !pending.length} onClick={() => void add()}>
          {pending.length ? `${pending.length}세대 등록하기` : '추가할 세대를 위에서 만들어 주세요'}
        </ModalButton>
      </div>
      <section className="space-y-2">
        <h4 className="text-xs font-extrabold text-slate-900">등록된 세대 ({units.length}세대)</h4>
        <ul className="max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-2xl border border-slate-200">
          {units.map((u) => (
            <UnitRow key={u.id} unit={u} />
          ))}
        </ul>
      </section>
    </Modal>
  )
}

function UnitRow({ unit }: { unit: UnitBundle }) {
  const [draft, setDraft] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const changed = draft !== null && draft.trim() !== unit.name

  async function save() {
    if (!changed) return
    try {
      const name = await renameUnit(unit, draft)
      setDraft(null)
      toast(`'${unit.name}' → '${name}' 변경되었습니다.`, 'success')
    } catch (error) {
      toastError(error)
    }
  }

  async function remove() {
    setBusy(true)
    try {
      if (await confirmDeleteUnit(unit)) toast(`'${unit.name}'가 삭제되었습니다.`, 'success')
    } catch (error) {
      toastError(error)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="flex items-center gap-2 px-3 py-1.5 text-xs">
      <input
        aria-label={`${unit.name} 이름`}
        value={draft ?? unit.name}
        onChange={(e) => setDraft(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.nativeEvent.isComposing) void save()
          if (e.key === 'Escape') setDraft(null)
        }}
        className={`min-w-0 flex-1 rounded-lg border px-2 py-1.5 font-extrabold ${changed ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}
      />
      {changed ? (
        <button type="button" onClick={() => void save()} className="shrink-0 rounded-lg bg-indigo-600 px-2.5 py-1.5 font-extrabold text-white">
          저장
        </button>
      ) : null}
      <span className="w-14 shrink-0 text-right font-bold text-slate-400 tabular-nums">실측 {unit.measurements.length}</span>
      <button
        type="button"
        disabled={busy}
        onClick={() => void remove()}
        className="flex shrink-0 items-center gap-1 rounded-lg border border-rose-200 px-2 py-1.5 font-extrabold text-rose-700 hover:bg-rose-50 disabled:opacity-50"
      >
        <Trash2 className="h-3.5 w-3.5" /> {busy ? '확인 중' : '삭제'}
      </button>
    </li>
  )
}
