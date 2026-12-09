import assert from 'node:assert/strict'
import { test } from 'node:test'
import ExcelJS from 'exceljs'
import { buildBundles, previousValues } from '../src/lib/siteModel.ts'
import { DEFAULT_OPTIONS, type Measurement, type Site, type Unit } from '../src/types/measure.ts'
import { buildWorkbook } from '../src/utils/excelExport.ts'

const at = '2026-12-01T00:00:00Z'
const site: Site = {
  id: 's', site_name: '테스트현장', builder: '건설', address: '주소', installer_name: '시공', install_date: '2026-12-01',
  manager_name: '담당', client_name: '발주', ship_date: '12/05', ship_method: '3.용차', origin_type: '사무실배포',
  status: '작성중', locked: false, submission_round: 1, last_submitted_at: null, office_memo: '', deduction_l: 5, deduction_h: 10,
  default_options: DEFAULT_OPTIONS, created_by: null, created_at: at, updated_at: at,
}
const unit: Unit = { id: 'u', site_id: 's', name: '101동 101호', status: '진행중', sort_order: 0, created_at: at }
const row = (id: string, width_l: number, quantity: number, capColor = 'B'): Measurement => ({
  id, site_id: 's', unit_id: 'u', location: '안방', width_l, height_h: 1810, quantity, options: { ...DEFAULT_OPTIONS, capColor },
  pis: '', rope: '', remarks: '', measurer_id: null, measurer_name: '실측', is_verified: true, submission_round: 1,
  diff_status: 'unchanged', prev_snapshot: null, raw_voice_text: '', created_at: at, updated_at: at,
})
const bundles = (s = site) => buildBundles([s], [unit], [row('1', 885, 2), row('2', 885, 3), row('3', 900, 1), row('4', 700, 4, 'G')], [])

async function roundTrip(list: ReturnType<typeof bundles>) {
  const out = new ExcelJS.Workbook()
  buildWorkbook(out, list)
  const back = new ExcelJS.Workbook()
  await back.xlsx.load(await out.xlsx.writeBuffer())
  return back
}

test('단일 현장: 3개 시트, 동일 사양 합산, 공제, J열 병합+SUM', async () => {
  const wb = await roundTrip(bundles())
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['제작·발주 집계표', '동·호수별 실측 상세', 'ERP 업로드용'])
  const ws = wb.worksheets[0]
  assert.equal(ws.getCell('A1').value, '시공자')
  // B 그룹: 880(2+3=5), 895(1) → J7:J8 병합, G 그룹: 695(4)
  assert.deepEqual([ws.getCell('K7').value, ws.getCell('L7').value, ws.getCell('M7').value], [880, 1800, 5])
  assert.equal(ws.getCell('J8').master.address, 'J7')
  assert.deepEqual(ws.getCell('J7').value, { formula: 'SUM(M7:M8)', result: 6 })
  assert.deepEqual(ws.getCell('J9').value, { formula: 'SUM(M9:M9)', result: 4 })
  assert.equal(ws.getCell('A10').value, '전체 합계')
  assert.deepEqual(ws.getCell('M10').value, { formula: 'SUM(M7:M9)', result: 10 })
  assert.equal(wb.worksheets[1].rowCount, 5)
  assert.equal(wb.worksheets[2].rowCount, 4)
})

test('여러 현장: 통합 ERP + 현장별 시트, 실측 없는 현장도 안전', async () => {
  const empty = buildBundles([{ ...site, id: 'e', site_name: "빈/현장'", install_date: null }], [], [], [])
  const wb = await roundTrip([...bundles(), ...empty])
  assert.deepEqual(wb.worksheets.map((w) => w.name), ['통합_ERP_업로드', '1_테스트현장', '2_빈현장'])
})

test('미검토 치수는 집계표와 상세 시트에 표시된다', async () => {
  const list = buildBundles([site], [unit], [row('1', 885, 2), { ...row('2', 700, 3), is_verified: false }], [])
  const wb = await roundTrip(list)
  assert.match(String(wb.worksheets[0].getCell('A5').value), /미검토.*3개/)
  assert.equal(wb.worksheets[1].getRow(3).getCell(25).value, '미검토')
  assert.equal(wb.worksheets[1].getRow(2).getCell(25).value || '', '')
})

test('이전 전송 값은 달라진 항목만 보여 준다', () => {
  const prev = { location: '거실', width_l: 885, height_h: 1810, quantity: 1, options: { ...DEFAULT_OPTIONS, capColor: 'W' }, pis: '', rope: '', remarks: '' }
  assert.deepEqual(previousValues({ ...row('1', 885, 2), prev_snapshot: prev }), ['위치: 거실', '1개', '캡색:W'])
})
