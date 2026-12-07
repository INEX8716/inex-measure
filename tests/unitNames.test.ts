import assert from 'node:assert/strict'
import { test } from 'node:test'
import { generateUnitNames, newNamesOnly, normalizeUnitName, parseUnitText } from '../src/utils/unitNames.ts'

const range = { dongs: '101', floorFrom: 1, floorTo: 15, lineFrom: 1, lineTo: 4 }

test('동·층·라인 일괄 생성', () => {
  const names = generateUnitNames(range)
  assert.deepEqual([names.length, names[0], names.at(-1)], [60, '101동 101호', '101동 1504호'])
  assert.equal(generateUnitNames({ ...range, dongs: '101, 102동' }).length, 120)
  assert.deepEqual(generateUnitNames({ dongs: '', floorFrom: 2, floorTo: 2, lineFrom: 10, lineTo: 10 }), ['210호'])
  assert.throws(() => generateUnitNames({ ...range, floorFrom: 16 }), /층 범위/)
  assert.throws(() => generateUnitNames({ ...range, lineTo: 0 }), /라인 범위/)
})

test('호수명 정규화', () => {
  for (const raw of ['101동501호', ' 101동  501호 ', '101-501', '101 501', '101동 501']) assert.equal(normalizeUnitName(raw), '101동 501호')
  assert.equal(normalizeUnitName('501'), '501호')
  assert.equal(normalizeUnitName('상가 1층'), '상가 1층')
})

test('엑셀·목록 붙여넣기', () => {
  assert.deepEqual(parseUnitText('동\t호\r\n101\t501\r\n\t502\r\n102동\t501호\r\n'), ['101동 501호', '101동 502호', '102동 501호'])
  assert.deepEqual(parseUnitText('번호\t동\t호수\n1\t101\t501'), ['101동 501호'])
  assert.deepEqual(parseUnitText('101동 501호, 101동501호\n502, ,'), ['101동 501호', '502호'])
})

test('이미 있는 호수는 건너뛴다', () => {
  assert.deepEqual(newNamesOnly(['101동 101호', '101동 102호'], ['101동101호']), ['101동 102호'])
})
