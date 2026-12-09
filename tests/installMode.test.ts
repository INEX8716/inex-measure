import assert from 'node:assert/strict'
import { test } from 'node:test'
import { installMode } from '../src/utils/installMode.ts'

const ANDROID = 'Mozilla/5.0 (Linux; Android 15; SM-S921N) AppleWebKit/537.36 Chrome/142.0.0.0 Mobile Safari/537.36'
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 Version/18.5 Mobile/15E148 Safari/604.1'
const MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 Version/18.5 Safari/605.1.15'
const mode = (userAgent: string, over: { standalone?: boolean; canPrompt?: boolean; maxTouchPoints?: number } = {}) =>
  installMode({ standalone: false, canPrompt: false, maxTouchPoints: 0, ...over, userAgent })

test('이미 앱으로 실행 중이면 설치 버튼을 숨긴다', () => {
  assert.equal(mode(ANDROID, { standalone: true, canPrompt: true }), 'hidden')
  assert.equal(mode(IPHONE, { standalone: true }), 'hidden')
})

test('설치 신호가 온 브라우저만 설치 창을 띄운다', () => {
  assert.equal(mode(ANDROID, { canPrompt: true }), 'prompt')
  assert.equal(mode(ANDROID), 'hidden')
})

test('아이폰·아이패드는 안내, 맥은 숨김', () => {
  assert.equal(mode(IPHONE, { maxTouchPoints: 5 }), 'ios')
  assert.equal(mode(MAC, { maxTouchPoints: 5 }), 'ios')
  assert.equal(mode(MAC), 'hidden')
})

test('앱 안의 브라우저는 다른 브라우저로 안내', () => {
  assert.equal(mode(`${IPHONE} KAKAOTALK 25.1.0`), 'inapp')
  assert.equal(mode(`${ANDROID};KAKAOTALK 2410`), 'inapp')
  assert.equal(mode(`${ANDROID} NAVER(inapp; search; 1000; 12.0)`), 'inapp')
  assert.equal(mode(ANDROID.replace('SM-S921N)', 'SM-S921N; wv)')), 'inapp')
})
