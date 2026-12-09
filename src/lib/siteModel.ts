import {
  LIMIT_H,
  LIMIT_L,
  type DraftItem,
  type Measurement,
  type Photo,
  type ScreenOptions,
  type Site,
  type Unit,
} from '../types/measure.ts'
import { isImageName } from '../utils/attachments.ts'

export type UnitBundle = Unit & { measurements: Measurement[]; photos: Photo[] }
/** photos는 사진과 문서를 모두 포함한 첨부파일 */
export type SiteBundle = { site: Site; units: UnitBundle[]; photos: Photo[] }

export const sharedFiles = (bundle: SiteBundle) => bundle.photos.filter((p) => !p.unit_id)
export const unitDocs = (unit: UnitBundle | null) => unit?.photos.filter((p) => !isImageName(p.file_name)) ?? []

export const normalizeName = (name: string) => name.trim().replace(/\s+/g, ' ')
export const sameName = (a: string, b: string) => a.replace(/\s+/g, '') === b.replace(/\s+/g, '')

function groupBy<T>(items: T[], key: (item: T) => string): Map<string, T[]> {
  const map = new Map<string, T[]>()
  for (const item of items) {
    const list = map.get(key(item))
    if (list) list.push(item)
    else map.set(key(item), [item])
  }
  return map
}

export function buildBundles(sites: Site[], units: Unit[], rows: Measurement[], photos: Photo[]): SiteBundle[] {
  type Dated = { created_at: string; id: string }
  const byCreated = (a: Dated, b: Dated) =>
    Date.parse(a.created_at) - Date.parse(b.created_at) || a.id.localeCompare(b.id)
  const unitsBySite = groupBy(units, (u) => u.site_id)
  const rowsByUnit = groupBy([...rows].sort(byCreated), (m) => m.unit_id)
  const sortedPhotos = [...photos].sort(byCreated)
  const photosBySite = groupBy(sortedPhotos, (p) => p.site_id)
  const photosByUnit = groupBy(sortedPhotos, (p) => p.unit_id ?? '')

  return [...sites]
    .sort((a, b) => byCreated(b, a))
    .map((site) => ({
      site,
      photos: photosBySite.get(site.id) ?? [],
      units: (unitsBySite.get(site.id) ?? [])
        .sort((a, b) => a.sort_order - b.sort_order || byCreated(a, b))
        .map((u) => ({ ...u, measurements: rowsByUnit.get(u.id) ?? [], photos: photosByUnit.get(u.id) ?? [] })),
    }))
}

export function siteTotals({ units, photos }: SiteBundle) {
  const rows = units.flatMap((u) => u.measurements)
  return {
    unitCount: units.length,
    totalQty: rows.reduce((sum, m) => sum + m.quantity, 0),
    totalRows: rows.length,
    totalPhotos: photos.filter((p) => isImageName(p.file_name)).length,
    unverified: rows.filter((m) => !m.is_verified).length,
    /** 아직 사무실로 전송하지 않은 새 행 */
    unsent: rows.filter((m) => !m.submission_round).length,
    measurers: [...new Set(rows.map((m) => m.measurer_name).filter(Boolean))],
  }
}

const DIFF_LABELS: [keyof ScreenOptions, string][] = [
  ['capColor', '캡색'],
  ['frameColor', '색상'],
  ['capType', '캡'],
  ['installPos', '위치'],
  ['handleType', '손잡이'],
  ['lockType', '체결'],
  ['openDir', '개폐'],
  ['oldNew', '구/신'],
  ['frameSide', '면'],
]

export function changedOptions(options: ScreenOptions, base: ScreenOptions): string[] {
  return DIFF_LABELS.filter(([k]) => (options[k] ?? '') !== (base[k] ?? '')).map(
    ([k, label]) => `${label}:${options[k] || '-'}`,
  )
}

/** 이전 전송 값과 달라진 항목. 예: ['위치: 안방', '885×1810', '캡색:B'] */
export function previousValues(m: Measurement): string[] {
  const p = m.prev_snapshot
  if (!p) return []
  const out: string[] = []
  if (p.location !== undefined && p.location !== m.location) out.push(`위치: ${p.location}`)
  if (p.width_l !== m.width_l || p.height_h !== m.height_h) out.push(`${p.width_l}×${p.height_h}`)
  if (p.quantity !== m.quantity) out.push(`${p.quantity}개`)
  if (p.options) out.push(...changedOptions(p.options, m.options))
  if (p.pis !== undefined && p.pis !== (m.pis ?? '')) out.push(`피스: ${p.pis || '없음'}`)
  if (p.rope !== undefined && p.rope !== (m.rope ?? '')) out.push(`로프: ${p.rope || '없음'}`)
  if ((p.remarks ?? '') !== (m.remarks ?? '')) out.push(`비고: ${p.remarks || '없음'}`)
  return out
}

export function outOfLimit(l: number, h: number): boolean {
  return l < LIMIT_L.min || l > LIMIT_L.max || h < LIMIT_H.min || h > LIMIT_H.max
}

export type Warning = { tone: 'red' | 'amber'; text: string }

export function validationWarnings(unit: UnitBundle | null, item: DraftItem, ignoreId?: string): Warning[] {
  const warnings: Warning[] = []
  if ((item.width_l || item.height_h) && outOfLimit(item.width_l, item.height_h)) {
    warnings.push({
      tone: 'red',
      text: `제작 한계 규격 주의: 허용 범위 L ${LIMIT_L.min}~${LIMIT_L.max}mm / H ${LIMIT_H.min}~${LIMIT_H.max}mm (입력: ${item.width_l}×${item.height_h})`,
    })
  }
  const dup = unit?.measurements.find((m) => m.id !== ignoreId && sameName(m.location, item.location))
  if (unit && dup) {
    warnings.push({
      tone: 'amber',
      text: `중복 주의: '${unit.name}'에 '${dup.location}' 항목(${dup.width_l}×${dup.height_h}, ${dup.quantity}개)이 이미 존재합니다.`,
    })
  }
  return warnings
}

export type AggregateRow = {
  groupKey: string
  widthL: number
  heightH: number
  quantity: number
  options: ScreenOptions
  pis: string
  rope: string
  remarks: string
  hasDiff: boolean
  /** 복사 후 확인하지 않은 수량 */
  unverifiedQty: number
}

/** 같은 사양(제작치수·옵션·비고)끼리 수량을 합친 제작·발주 집계 */
export function aggregateRows({ site, units }: SiteBundle, measurer = '전체') {
  const map = new Map<string, AggregateRow>()
  for (const m of units.flatMap((u) => u.measurements)) {
    if (measurer !== '전체' && m.measurer_name !== measurer) continue
    const o = { ...site.default_options, ...m.options }
    const widthL = Math.max(0, m.width_l - site.deduction_l)
    const heightH = Math.max(0, m.height_h - site.deduction_h)
    const remarks = (m.remarks ?? '').trim()
    const key = JSON.stringify([
      o.capColor, o.frameColor, widthL, heightH, o.capType, o.installPos, o.handleType, o.lockType,
      o.openDir, m.pis ?? '', m.rope ?? '', o.oldNew, o.frameSide, remarks,
    ])
    let rec = map.get(key)
    if (!rec) {
      rec = {
        groupKey: `${o.capColor}|${o.frameColor}`,
        widthL, heightH, quantity: 0, options: o,
        pis: m.pis ?? '', rope: m.rope ?? '', remarks, hasDiff: false, unverifiedQty: 0,
      }
      map.set(key, rec)
    }
    rec.quantity += m.quantity
    if (!m.is_verified) rec.unverifiedQty += m.quantity
    if (m.diff_status !== 'unchanged') rec.hasDiff = true
  }
  const rows = [...map.values()].sort(
    (a, b) => a.groupKey.localeCompare(b.groupKey, 'ko') || a.widthL - b.widthL || a.heightH - b.heightH,
  )
  const groups = new Map<string, { total: number; count: number }>()
  for (const r of rows) {
    const g = groups.get(r.groupKey) ?? { total: 0, count: 0 }
    groups.set(r.groupKey, { total: g.total + r.quantity, count: g.count + 1 })
  }
  return { rows, groups, grandTotal: rows.reduce((s, r) => s + r.quantity, 0) }
}

export function suggestNextUnitName(name: string): string {
  const m = name.match(/^(.*?)(\d+)(호)?$/)
  return m ? `${m[1]}${Number(m[2]) + 1}${m[3] ?? ''}` : `${name} (2)`
}
