import type { Borders, Fill, Workbook, Worksheet } from 'exceljs'
import { formatShortDateTime } from '../lib/format.ts'
import { aggregateRows, type SiteBundle } from '../lib/siteModel.ts'
import type { Photo } from '../types/measure.ts'
import { downloadBlob } from './download.ts'

const line = { style: 'thin', color: { argb: 'FFCBD5E1' } } as const
const BORDER: Partial<Borders> = { top: line, left: line, bottom: line, right: line }
const fill = (argb: string): Fill => ({ type: 'pattern', pattern: 'solid', fgColor: { argb } })
const CENTER = { horizontal: 'center', vertical: 'middle' } as const

const COLUMN_WIDTHS = [6, 10, 14, 16, 9, 10, 26, 8, 12, 10, 9, 9, 8, 9, 10, 9, 11, 9, 8, 9, 7, 9]
const HEADERS = [
  'No', '담당자', '발주처', '현장명', '출하일', '출하방법', '특기사항',
  '캡색상', '색상', '총수량', '규격 L', '규격 H', '수량',
  '캡타입', '내부/외부/고정', '돌기/스틱', '원터치/버튼/무타공', '상하/좌우',
  '피스', '로프', '구/신', '3면/4면',
]
const DATA_START = 7

/** 시트1: 제작·발주 집계표 (A~V 22열) */
function populateOrderSheet(ws: Worksheet, bundle: SiteBundle): void {
  const { site } = bundle
  ws.columns = COLUMN_WIDTHS.map((width) => ({ width }))

  // 상단 A:B 병합 라벨 + 우측 범례
  const meta = [
    ['시공자', site.installer_name, '출하방법: 1.화물 / 2.택배 / 3.용차 / 4.방문'],
    ['시공일자', site.install_date ?? '', '[캡타입] 홀캡형: 홀 / 일반형: 일반 / 일체형: 일체'],
    ['건설사', site.builder, '3면: 원터치 / 4면: 버튼 (무타공 별도 표기)'],
    ['현장주소', site.address, `로프: 사이즈 기입 / 공제적용: L -${site.deduction_l}mm, H -${site.deduction_h}mm`],
  ]
  meta.forEach(([label, value, legend], i) => {
    const r = i + 1
    ws.mergeCells(`A${r}:B${r}`)
    ws.mergeCells(`C${r}:G${r}`)
    ws.mergeCells(`I${r}:V${r}`)
    const a = ws.getCell(`A${r}`)
    a.value = label
    a.font = { bold: true, size: 10 }
    a.fill = fill('FFE2E8F0')
    a.alignment = CENTER
    const c = ws.getCell(`C${r}`)
    c.value = value
    c.font = { bold: i === 0, size: 10 }
    c.alignment = { horizontal: 'left', vertical: 'middle' }
    const legendCell = ws.getCell(`I${r}`)
    legendCell.value = legend
    legendCell.font = { size: 9, color: { argb: 'FF475569' } }
    legendCell.alignment = { horizontal: 'left', vertical: 'middle' }
    for (let col = 1; col <= 7; col++) ws.getRow(r).getCell(col).border = BORDER
    ws.getRow(r).height = 20
  })

  ws.getRow(6).height = 28
  HEADERS.forEach((h, i) => {
    const cell = ws.getRow(6).getCell(i + 1)
    cell.value = h
    cell.font = { bold: true, size: 10, color: { argb: 'FFFFFFFF' } }
    cell.fill = fill('FF0F172A')
    cell.alignment = { ...CENTER, wrapText: true }
    cell.border = BORDER
  })

  const { rows, grandTotal } = aggregateRows(bundle)
  const unverifiedQty = rows.reduce((s, r) => s + r.unverifiedQty, 0)
  if (unverifiedQty) {
    const cell = ws.getCell('A5')
    cell.value = `※ 현장에서 확인하지 않은(미검토) 수량 ${unverifiedQty}개 포함 — 주황색 행을 확인하세요.`
    cell.font = { bold: true, size: 10, color: { argb: 'FFDC2626' } }
  }
  rows.forEach((r, idx) => {
    const row = ws.getRow(DATA_START + idx)
    const first = idx === 0
    const o = r.options
    row.height = 22
    const values = [
      idx + 1,
      first ? site.manager_name : '', first ? site.client_name : '', first ? site.site_name : '',
      first ? site.ship_date : '', first ? site.ship_method : '',
      r.remarks, o.capColor, o.frameColor,
      null, // J열 총수량은 병합 후 마스터 셀에만 기록
      r.widthL, r.heightH, r.quantity,
      o.capType, o.installPos, o.handleType, o.lockType, o.openDir,
      r.pis, r.rope, o.oldNew, o.frameSide,
    ]
    values.forEach((value, c) => {
      const cell = row.getCell(c + 1)
      cell.value = value
      cell.font = { size: 10, bold: c >= 10 && c <= 12 }
      cell.alignment = { horizontal: c === 6 ? 'left' : 'center', vertical: 'middle', wrapText: true }
      cell.border = BORDER
      if (c === 17) cell.fill = fill('FFFEF3C7')
      if (c >= 20) cell.fill = fill('FFFEF9C3')
      if (r.unverifiedQty) cell.fill = fill('FFFDBA74')
    })
  })
  if (rows.length === 0) return

  // 같은 (캡색상+색상) 묶음마다 J열을 병합하고 SUM 수식과 계산 결과를 함께 기록
  for (let start = 0; start < rows.length; ) {
    let end = start
    let sum = 0
    while (end < rows.length && rows[end].groupKey === rows[start].groupKey) sum += rows[end++].quantity
    const from = DATA_START + start
    const to = DATA_START + end - 1
    if (to > from) ws.mergeCells(`J${from}:J${to}`)
    const cell = ws.getCell(`J${from}`)
    cell.value = { formula: `SUM(M${from}:M${to})`, result: sum }
    cell.font = { bold: true, size: 11, color: { argb: 'FF1E3A8A' } }
    cell.alignment = CENTER
    cell.fill = fill('FFEEF2FF')
    start = end
  }

  const dataEnd = DATA_START + rows.length - 1
  const total = dataEnd + 1
  ws.getRow(total).height = 24
  ws.mergeCells(`A${total}:I${total}`)
  ws.getCell(`A${total}`).value = '전체 합계'
  const sum = { formula: `SUM(M${DATA_START}:M${dataEnd})`, result: grandTotal }
  ws.getCell(`J${total}`).value = sum
  ws.getCell(`M${total}`).value = sum
  for (let c = 1; c <= 22; c++) {
    const cell = ws.getRow(total).getCell(c)
    cell.font = { bold: true, size: 11 }
    cell.fill = fill('FFF1F5F9')
    cell.border = BORDER
    if (c === 10 || c === 13) cell.alignment = CENTER
  }
  ws.getCell(`A${total}`).alignment = { horizontal: 'right', vertical: 'middle' }
}

function headerRow(ws: Worksheet, headers: string[], color: string, width: number): void {
  ws.columns = headers.map(() => ({ width }))
  const row = ws.addRow(headers)
  row.font = { bold: true, color: { argb: 'FFFFFFFF' } }
  row.fill = fill(color)
}

/** 시트2: 동·호수별 실측 상세 */
function populateDetailSheet(ws: Worksheet, { site, units }: SiteBundle): void {
  headerRow(
    ws,
    [
      '동·호수', '세대상태', '위치', '실측 L', '실측 H', '제작 L', '제작 H', '수량',
      '캡색상', '색상', '캡타입', '내/외/고정', '돌기/스틱', '체결방식', '개폐방향',
      '피스', '로프', '구/신', '3면/4면', '특기사항', '실측자', '입력시각', '차수', '사진파일명', '검토',
    ],
    'FF1E293B',
    14,
  )
  for (const u of units) {
    for (const m of u.measurements) {
      const o = { ...site.default_options, ...m.options }
      ws.addRow([
        u.name, u.status, m.location, m.width_l, m.height_h,
        Math.max(0, m.width_l - site.deduction_l), Math.max(0, m.height_h - site.deduction_h), m.quantity,
        o.capColor, o.frameColor, o.capType, o.installPos, o.handleType, o.lockType, o.openDir,
        m.pis ?? '', m.rope ?? '', o.oldNew, o.frameSide, m.remarks ?? '',
        m.measurer_name, formatShortDateTime(m.updated_at), m.submission_round ? `${m.submission_round}차` : '미전송',
        u.photos.filter((p) => p.measurement_id === m.id).map((p) => p.file_name).join(', '),
        m.is_verified ? '' : '미검토',
      ])
    }
  }
}

/** 시트3: ERP 업로드용 */
function populateErpSheet(ws: Worksheet, bundles: SiteBundle[]): void {
  headerRow(ws, ['현장명', '출하일', '발주처', '담당자', '품목코드(색상)', '규격(LxH)', '수량', '옵션요약', '비고'], 'FF065F46', 18)
  for (const bundle of bundles) {
    const { site } = bundle
    for (const r of aggregateRows(bundle).rows) {
      const o = r.options
      ws.addRow([
        site.site_name, site.ship_date, site.client_name, site.manager_name,
        o.frameColor, `${r.widthL}x${r.heightH}`, r.quantity,
        [o.capColor, o.capType, o.installPos, o.handleType, o.lockType, o.openDir, o.oldNew, o.frameSide].join('/'),
        r.remarks,
      ])
    }
  }
}

/** 한 현장이면 3종 시트, 여러 현장이면 통합 ERP + 현장별 발주 시트 */
export function buildWorkbook(wb: Workbook, bundles: SiteBundle[]): void {
  if (bundles.length === 1) {
    populateOrderSheet(wb.addWorksheet('제작·발주 집계표'), bundles[0])
    populateDetailSheet(wb.addWorksheet('동·호수별 실측 상세'), bundles[0])
    populateErpSheet(wb.addWorksheet('ERP 업로드용'), bundles)
    return
  }
  populateErpSheet(wb.addWorksheet('통합_ERP_업로드'), bundles)
  bundles.forEach((b, i) => {
    const name = `${i + 1}_${b.site.site_name}`.replace(/[\\/*?:[\]']/g, '').slice(0, 28)
    populateOrderSheet(wb.addWorksheet(name), b)
  })
}

const safeFile = (name: string) => name.replace(/[\\/:*?"<>|]/g, '_')

export async function exportExcel(bundles: SiteBundle[]): Promise<void> {
  const { default: ExcelJS } = await import('exceljs')
  const wb = new ExcelJS.Workbook()
  buildWorkbook(wb, bundles)
  const { site } = bundles[0]
  const name =
    bundles.length === 1
      ? `INEX_실측발주_${site.site_name}_${site.install_date ?? 'export'}.xlsx`
      : `INEX_통합발주_${bundles.length}개현장_${new Date().toLocaleDateString('sv')}.xlsx`
  const type = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  downloadBlob(new Blob([await wb.xlsx.writeBuffer()], { type }), safeFile(name))
}

/** 받은 장수와 실패한 장수를 돌려준다 */
export async function exportPhotosZip(
  bundle: SiteBundle,
  getBlob: (photo: Photo) => Promise<Blob>,
): Promise<{ saved: number; failed: number }> {
  const { default: JSZip } = await import('jszip')
  const zip = new JSZip()
  const used = new Set<string>()
  let failed = 0
  for (const photo of bundle.photos) {
    try {
      const blob = await getBlob(photo)
      // 여러 실측자가 같은 이름으로 올린 사진이 서로 덮어쓰지 않게 번호를 붙인다
      let name = safeFile(photo.file_name)
      for (let n = 2; used.has(name); n++) name = safeFile(photo.file_name).replace(/(\.\w+)?$/, `(${n})$1`)
      used.add(name)
      zip.file(name, blob)
    } catch {
      failed += 1
    }
  }
  if (used.size) downloadBlob(await zip.generateAsync({ type: 'blob' }), safeFile(`INEX_현장첨부파일_${bundle.site.site_name}.zip`))
  return { saved: used.size, failed }
}
