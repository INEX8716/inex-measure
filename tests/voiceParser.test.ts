import assert from 'node:assert/strict'
import { test } from 'node:test'
import { DEFAULT_OPTIONS } from '../src/types/measure.ts'
import { normalizeNumbers, parseKoreanNumber, parseVoiceLocal } from '../src/utils/voiceParser.ts'

const parse = (text: string, last = '101동 502호') => {
  const r = parseVoiceLocal(text, DEFAULT_OPTIONS, last)
  return { unit: r.unitName, items: r.items.map((i) => [i.location, i.width_l, i.height_h, i.quantity]), raw: r }
}

test('한글 숫자', () => {
  const cases: [string, number][] = [
    ['팔백팔십오', 885], ['일팔일공', 1810], ['하나팔하나공', 1810], ['천팔백십', 1810], ['팔구오', 895],
    ['구백오', 905], ['이천삼백', 2300], ['8백85', 885], ['천공오', 1005],
  ]
  for (const [s, n] of cases) assert.equal(parseKoreanNumber(s), n, s)
  assert.equal(normalizeNumbers('천팔백십두개'), '1810 2 개')
  assert.equal(normalizeNumbers('일체형 일반 삼면 사면'), '일체형 일반 삼면 사면')
})

test('호수만 말하면 직전 동 유지 + 다중 창문', () => {
  const r = parse('503호 안방 팔백팔십오에 천팔백십 두개, 작은방 팔구오에 일팔팔공 한개')
  assert.equal(r.unit, '101동 503호')
  assert.deepEqual(r.items, [['안방', 885, 1810, 2], ['작은방', 895, 1880, 1]])
})

test('동·호수 생략 시 마지막 호수 + 옵션 절 병합', () => {
  const r = parse('다용도실 구백오 바이 천팔백삼십 세개, 무타공, 라벨지 부착 엑스')
  assert.equal(r.unit, '101동 502호')
  assert.deepEqual(r.items, [['다용도실', 905, 1830, 3]])
  assert.equal(r.raw.items[0].remarks, '라벨지부착X')
})

test('새 동·호수 + 옵션 변경', () => {
  const r = parse('102동 101호 거실 1085에 1880 두개, 캡색상 G, 스틱, 상하')
  assert.equal(r.unit, '102동 101호')
  assert.deepEqual(r.items, [['거실', 1085, 1880, 2]])
  const o = r.raw.items[0].options
  assert.deepEqual([o.capColor, o.handleType, o.openDir], ['G', '스틱', '상하'])
})

test('한글 동·호수', () => {
  assert.equal(parse('백이동 오백삼호 안방 885에 1810').unit, '102동 503호')
})

test('치수가 쉼표로 끊겨도 한 창문', () => {
  assert.deepEqual(parse('안방 885, 1810 두개').items, [['안방', 885, 1810, 2]])
  assert.deepEqual(parse('503호 안방, 885에 1810').items, [['안방', 885, 1810, 1]])
  assert.deepEqual(parse('안방 가로 885 세로 885').items, [['안방', 885, 885, 1]])
  assert.deepEqual(parse('안방 세로 1810 가로 885').items, [['안방', 885, 1810, 1]])
})

test('붙여 말한 수량과 방 번호', () => {
  assert.deepEqual(parse('작은방 2 885에1810두개').items, [['작은방2', 885, 1810, 2]])
  assert.deepEqual(parse('작은방 두개 885에 1810').items, [['작은방', 885, 1810, 2]])
})
