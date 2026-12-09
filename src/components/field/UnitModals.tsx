import { useState } from 'react'
import { copyUnit, ensureUnit, renameUnit } from '../../lib/measureActions.ts'
import { siteTotals, suggestNextUnitName, type SiteBundle } from '../../lib/siteModel.ts'
import { callRpc } from '../../lib/supabase.ts'
import { pendingForSite, syncNow } from '../../lib/sync.ts'
import { toast, toastError } from '../../lib/toast.ts'
import type { Unit } from '../../types/measure.ts'
import type { Profile } from '../../types/profile.ts'
import { Modal, ModalButton } from '../Modal.tsx'

const input =
  'mt-1 min-h-[44px] w-full rounded-xl border-2 border-slate-300 px-3.5 py-2.5 text-base font-extrabold text-slate-900 focus:border-indigo-600 focus:outline-none'

type Props = { bundle: SiteBundle; onClose: () => void; onUnit: (unitName: string) => void }

export function AddUnitModal({ bundle, baseName, onClose, onUnit }: Props & { baseName: string | null }) {
  const [name, setName] = useState(baseName ? suggestNextUnitName(baseName) : '101동 101호')

  async function add() {
    if (!name.trim()) return toast('호수명을 입력해 주세요.', 'warning')
    try {
      const { unit, created } = await ensureUnit(bundle.site.id, name)
      toast(created ? `'${unit.name}'가 추가되었습니다.` : `이미 등록된 '${unit.name}'로 이동했습니다.`, created ? 'success' : 'info')
      onUnit(unit.name)
    } catch (error) {
      toastError(error)
    }
  }

  return (
    <Modal variant="dialog" title="새 동·호수 추가" onClose={onClose}>
      <label className="block text-xs font-extrabold text-slate-600">
        동·호수(구역명)
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <div className="flex gap-2">
        <ModalButton onClick={onClose}>취소</ModalButton>
        <ModalButton tone="primary" onClick={() => void add()}>
          추가
        </ModalButton>
      </div>
    </Modal>
  )
}

export function RenameUnitModal({ unit, onClose, onUnit }: { unit: Unit } & Omit<Props, 'bundle'>) {
  const [name, setName] = useState(unit.name)

  async function save() {
    try {
      const saved = await renameUnit(unit, name)
      toast(`호수명이 '${saved}'로 저장되었습니다.`, 'success')
      onUnit(saved)
    } catch (error) {
      toastError(error)
    }
  }

  return (
    <Modal variant="dialog" title="호수명 수정" onClose={onClose}>
      <label className="block text-xs font-extrabold text-slate-600">
        동·호수(구역명)
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <p className="text-xs text-slate-500">입력해 둔 실측 항목과 사진은 그대로 유지됩니다.</p>
      <div className="flex gap-2">
        <ModalButton onClick={onClose}>취소</ModalButton>
        <ModalButton tone="primary" onClick={() => void save()}>
          저장
        </ModalButton>
      </div>
    </Modal>
  )
}

export function CopyUnitModal({ bundle, profile, currentName, onClose, onUnit }: Props & { profile: Profile; currentName: string | null }) {
  const sources = bundle.units.filter((u) => u.measurements.length > 0)
  const current = bundle.units.find((u) => u.name === currentName)
  const [sourceId, setSourceId] = useState((sources.filter((u) => u !== current).at(-1) ?? sources.at(-1))?.id ?? '')
  const source = sources.find((u) => u.id === sourceId)
  // 지금 보고 있는 호수가 비어 있으면 그 호수로, 아니면 다음 호수로 복사
  const [name, setName] = useState(current && current.measurements.length === 0 ? current.name : suggestNextUnitName(source?.name ?? ''))

  async function copy() {
    if (!source || !name.trim()) return
    try {
      const unit = await copyUnit(bundle.site, source.measurements, name, profile)
      onUnit(unit.name)
    } catch (error) {
      toastError(error)
    }
  }

  return (
    <Modal variant="dialog" title="이전 호수 데이터 복사" onClose={onClose}>
      <p className="text-xs text-slate-500">
        동일 평형 세대의 창문 목록을 통째로 복제합니다. 사진은 복제되지 않으며, 복제된 행은 <b>미검토</b>로 표시됩니다.
      </p>
      <label className="block text-xs font-extrabold text-slate-600">
        복사할 원본 호수
        <select value={sourceId} onChange={(e) => setSourceId(e.target.value)} className={input}>
          {sources.map((u) => (
            <option key={u.id} value={u.id}>
              {u.name} ({u.measurements.length}개 항목)
            </option>
          ))}
        </select>
      </label>
      <label className="block text-xs font-extrabold text-slate-600">
        복사 대상 호수명
        <input value={name} onChange={(e) => setName(e.target.value)} className={input} />
      </label>
      <div className="flex gap-2">
        <ModalButton onClick={onClose}>취소</ModalButton>
        <ModalButton tone="primary" onClick={() => void copy()}>
          복사 실행
        </ModalButton>
      </div>
    </Modal>
  )
}

export function SubmitModal({ bundle, profile, onClose }: { bundle: SiteBundle; profile: Profile; onClose: () => void }) {
  const { site } = bundle
  const t = siteTotals(bundle)
  const [busy, setBusy] = useState(false)

  async function submit() {
    if (!navigator.onLine) return toast('인터넷이 연결된 곳에서 전송해 주세요. 입력한 내용은 기기에 안전하게 저장되어 있습니다.', 'warning')
    setBusy(true)
    try {
      await syncNow('flush')
      const pending = await pendingForSite(site.id)
      if (pending > 0) throw new Error(`아직 서버에 올라가지 않은 항목이 ${pending}건 있습니다. 상단 동기화 상태를 확인해 주세요.`)
      const round = await callRpc<number>('submit_site', { p_site_id: site.id })
      await syncNow('full')
      toast(`${site.site_name} ${round}차 전송이 완료되었습니다. 사무실에 접수 알림이 발송되었습니다.`, 'success')
      onClose()
    } catch (error) {
      setBusy(false)
      toastError(error)
    }
  }

  const rows = [
    ['현장명', site.site_name],
    ['전송 실측자', profile.name],
    ['총 세대 / 총 수량', `${t.unitCount}세대 / ${t.totalQty}개`],
    ['참여 실측자', t.measurers.join(', ') || profile.name],
  ]
  return (
    <Modal variant="dialog" title={`사무실 전송 확인 (${site.submission_round + 1}차)`} onClose={onClose}>
      <dl className="space-y-1.5 rounded-2xl border border-slate-200 bg-slate-50 p-3.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-3">
            <dt className="shrink-0 font-bold text-slate-500">{k}</dt>
            <dd className="text-right font-extrabold">{v}</dd>
          </div>
        ))}
      </dl>
      {t.unverified > 0 ? (
        <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs font-bold text-amber-900">
          주의: 복사 후 아직 확인하지 않은 <b>미검토 항목 {t.unverified}건</b>이 있습니다. 그대로 전송하시겠습니까?
        </p>
      ) : null}
      <div className="flex gap-2">
        <ModalButton onClick={onClose}>취소</ModalButton>
        <ModalButton tone="green" disabled={busy || t.totalRows === 0} onClick={() => void submit()}>
          {busy ? '전송 중...' : t.totalRows === 0 ? '실측 항목 없음' : '전송 확정'}
        </ModalButton>
      </div>
    </Modal>
  )
}
