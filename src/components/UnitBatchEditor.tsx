import { X } from 'lucide-react'
import { useState } from 'react'
import { toast, toastError } from '../lib/toast.ts'
import { generateUnitNames, newNamesOnly, parseUnitText } from '../utils/unitNames.ts'
import { NumberInput } from './fields.tsx'

/** 동·호수 일괄 등록기의 상태. existing은 현장에 이미 있어 건너뛸 호수명. */
export function useUnitBatch(existing: string[] = []) {
  const [names, setNames] = useState<string[]>([])
  const [text, setText] = useState('')
  return {
    names,
    setNames,
    text,
    setText,
    add(list: string[]) {
      const added = newNamesOnly(list, [...existing, ...names])
      const skipped = list.length - added.length
      setNames([...names, ...added])
      if (!list.length) toast('추가할 동·호수가 없습니다.', 'warning')
      else toast(`${added.length}세대를 명단에 추가했습니다.${skipped ? ` (중복 ${skipped}세대 제외)` : ''}`, added.length ? 'success' : 'warning')
    },
    /** [텍스트 반영]을 누르지 않고 저장해도 입력한 내용이 빠지지 않게 합친다 */
    result: () => newNamesOnly([...names, ...parseUnitText(text)], existing),
    reset() {
      setNames([])
      setText('')
    },
  }
}

export function UnitBatchEditor({ batch }: { batch: ReturnType<typeof useUnitBatch> }) {
  const { names, setNames, text, setText } = batch
  const [dongs, setDongs] = useState('')
  const [range, setRange] = useState({ floorFrom: 1, floorTo: 15, lineFrom: 1, lineTo: 4 })

  function generate() {
    try {
      batch.add(generateUnitNames({ dongs, ...range }))
    } catch (error) {
      toastError(error)
    }
  }

  const box = 'rounded-lg border border-slate-300 bg-white px-2 py-1.5 font-bold'
  const button = 'rounded-lg bg-slate-900 px-3 py-2 text-xs font-extrabold whitespace-nowrap text-white'
  const number = (key: keyof typeof range, label: string) => (
    <NumberInput label={label} value={range[key]} onChange={(v) => setRange((r) => ({ ...r, [key]: v }))} className={`${box} w-12 text-center tabular-nums`} />
  )

  return (
    <div className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/60 p-3.5 text-xs">
      <div>
        <h4 className="font-extrabold text-slate-900">빠른 일괄 생성</h4>
        <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-2 font-bold text-slate-600">
          <label className="flex items-center gap-1">
            동
            <input value={dongs} onChange={(e) => setDongs(e.target.value)} placeholder="101, 102" className={`${box} w-28`} />
          </label>
          <span className="flex items-center gap-1">
            {number('floorFrom', '시작 층')} ~ {number('floorTo', '끝 층')} 층
          </span>
          <span className="flex items-center gap-1">
            {number('lineFrom', '시작 라인')} ~ {number('lineTo', '끝 라인')} 호 라인
          </span>
          <button type="button" onClick={generate} className={button}>
            명단에 추가
          </button>
        </div>
        <p className="mt-1 text-[11px] text-slate-500">동을 비워 두면 동 없이 만듭니다. 예: 101동, 1~15층, 1~4호 → 101동 101호 ~ 101동 1504호</p>
      </div>

      <label className="block">
        <span className="font-extrabold text-slate-900">엑셀 붙여넣기 · 직접 입력</span>
        <textarea
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={'엑셀의 동 / 호 열을 복사해 붙여넣거나\n101동 501호, 101동 502호 처럼 입력하세요.'}
          className={`${box} mt-1 block w-full`}
        />
      </label>
      <button
        type="button"
        onClick={() => {
          batch.add(parseUnitText(text))
          setText('')
        }}
        className={button}
      >
        텍스트 반영
      </button>

      <div className="space-y-1.5 border-t border-indigo-200 pt-2.5">
        <div className="flex items-center justify-between">
          <span className="font-extrabold text-slate-900">추가할 명단: 총 {names.length}세대</span>
          {names.length ? (
            <button type="button" onClick={() => setNames([])} className="font-extrabold text-rose-600">
              전체 비우기
            </button>
          ) : null}
        </div>
        <div className="flex max-h-44 flex-wrap gap-1.5 overflow-y-auto">
          {names.map((name) => (
            <span key={name} className="flex items-center rounded-lg border border-slate-300 bg-white pl-2 font-bold">
              {name}
              <button type="button" aria-label={`${name} 제외`} onClick={() => setNames(names.filter((n) => n !== name))} className="p-1.5 text-slate-400 hover:text-rose-600">
                <X className="h-3.5 w-3.5" />
              </button>
            </span>
          ))}
        </div>
      </div>
    </div>
  )
}
