import assert from 'node:assert/strict'
import { test } from 'node:test'
import { classifyUpload, isImageName, mimeOf } from '../src/utils/attachments.ts'

test('첨부파일 종류 판별과 제한', () => {
  const file = (name: string, type = '', size = 10) => ({ name, type, size })
  assert.equal(classifyUpload(file('도면.PDF')), 'document')
  assert.equal(classifyUpload(file('a.jpg', 'image/jpeg', 30 * 1024 * 1024)), 'image')
  assert.throws(() => classifyUpload(file('a.pdf', '', 21 * 1024 * 1024)), /20MB/)
  assert.throws(() => classifyUpload(file('a.html', 'text/html')), /형식/)
  assert.equal(isImageName('현장_101동101호_안방_1.jpg'), true)
  assert.equal(isImageName('발주서.xlsx'), false)
  assert.equal(mimeOf('a.b.pdf'), 'application/pdf')
})
