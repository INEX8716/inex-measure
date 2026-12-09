import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createBackStack } from '../src/utils/backStack.ts'
import { generateTempPassword, passwordProblem } from '../src/utils/password.ts'
import { matchesOfficeFilter } from '../src/utils/siteFilter.ts'
import { dongOf, filterUnits, nextLocation } from '../src/utils/unitFilter.ts'

test('접수 필터: 접수대기에는 작성중·수정허용이 섞이지 않는다', () => {
  assert.equal(matchesOfficeFilter({ locked: false, status: '작성중' }, '접수대기'), false)
  assert.equal(matchesOfficeFilter({ locked: false, status: '수정허용' }, '접수대기'), false)
  assert.equal(matchesOfficeFilter({ locked: false, status: '접수대기' }, '접수대기'), true)
  assert.equal(matchesOfficeFilter({ locked: true, status: '접수완료' }, '접수완료(잠금)'), true)
})

test('비밀번호: 짧거나 쉬운 값은 거부하고 임시 비밀번호는 통과한다', () => {
  assert.ok(passwordProblem('123456', '', true))
  assert.ok(passwordProblem('12345678', '', true))
  assert.ok(passwordProblem('field01!!', 'field01', true))
  for (let i = 0; i < 50; i++) {
    const temp = generateTempPassword(true)
    assert.equal(temp.length, 10)
    assert.equal(passwordProblem(temp, 'field01', true), null)
  }
})

test('호수 검색: 동·호 숫자 순서대로 찾고 미완료만 거른다', () => {
  const units = [
    { name: '101동 503호', status: '실측완료' as const },
    { name: '102동 503호', status: '진행중' as const },
    { name: '상가 1호', status: '부재중' as const },
  ]
  const names = (f: Partial<Parameters<typeof filterUnits>[1]>) =>
    filterUnits(units, { dong: null, query: '', todoOnly: false, ...f }).map((u) => u.name)
  assert.deepEqual(names({ query: '503' }), ['101동 503호', '102동 503호'])
  assert.deepEqual(names({ query: '101-503' }), ['101동 503호'])
  assert.deepEqual(names({ query: '102동 503호' }), ['102동 503호'])
  assert.deepEqual(names({ query: '상가' }), ['상가 1호'])
  assert.deepEqual(names({ dong: '101동' }), ['101동 503호'])
  assert.deepEqual(names({ todoOnly: true }), ['102동 503호', '상가 1호'])
  assert.equal(dongOf('503호'), '기타')
})

test('다음 위치는 아직 없는 첫 위치', () => {
  assert.equal(nextLocation([]), '거실')
  assert.equal(nextLocation(['거실', '안방']), '작은방1')
})

function fakeBrowser() {
  const entries: unknown[] = [null]
  const deferred: (() => void)[] = []
  let pops = 0
  const history = {
    get state() {
      return entries.at(-1)
    },
    pushState: (state: unknown) => void entries.push(state),
    back: () => void pops++,
  }
  const stack = createBackStack(history, (work) => void deferred.push(work))
  const settle = () => {
    while (deferred.length || pops) {
      deferred.shift()?.()
      if (pops) {
        pops--
        entries.pop()
        stack.onPopState()
      }
    }
  }
  const pressBack = () => {
    entries.pop()
    stack.onPopState()
    settle()
  }
  return { entries, history, stack, settle, pressBack }
}

test('뒤로가기: 맨 위 창만 닫고 기록을 남기지 않는다', () => {
  const b = fakeBrowser()
  let closed = ''
  const closeA = b.stack.open(() => {
    closed += 'A'
    closeA()
  })
  const closeB = b.stack.open(() => {
    closed += 'B'
    closeB()
  })
  b.settle()
  assert.equal(b.entries.length, 2)
  b.pressBack()
  assert.equal(closed, 'B')
  assert.equal(b.entries.length, 2)
  b.pressBack()
  assert.equal(closed, 'BA')
  assert.equal(b.entries.length, 1)
})

test('뒤로가기: 버튼으로 닫거나 다른 창으로 바뀌어도 기록이 어긋나지 않는다', () => {
  const b = fakeBrowser()
  const closeA = b.stack.open(() => {})
  b.settle()
  closeA()
  const closeB = b.stack.open(() => {})
  b.settle()
  assert.equal(b.entries.length, 2)
  closeB()
  b.settle()
  assert.equal(b.entries.length, 1)
})

test('뒤로가기: 창을 닫으며 다른 화면으로 옮겼으면 되돌리지 않는다', () => {
  const b = fakeBrowser()
  const close = b.stack.open(() => {})
  b.settle()
  b.history.pushState(null)
  close()
  b.settle()
  assert.equal(b.entries.length, 3)
})

test('테스트 기간: 123456을 그대로 쓴다', () => {
  assert.equal(passwordProblem('123456', 'field01', false), null)
  assert.ok(passwordProblem('12345', '', false))
  assert.equal(generateTempPassword(false), '123456')
})
