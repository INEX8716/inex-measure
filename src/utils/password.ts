/**
 * 비밀번호 규칙 스위치. 정식 배포 전 테스트 기간에는 false로 두어 기존처럼 123456을 쓴다.
 * 정식 배포 때 true로 바꾸고 docs/access-and-review.md의 '정식 배포 때 할 일'을 따른다.
 */
export const PASSWORD_POLICY_ON = false
const TEST_PASSWORD = '123456'

export const MIN_PASSWORD = PASSWORD_POLICY_ON ? 8 : 6
const COMMON = ['12345678', '123456789', '1234567890', '11111111', '00000000', 'password', 'qwer1234', 'abcd1234', 'inex1234']

/** 쓸 수 없는 비밀번호면 안내 문구, 괜찮으면 null. strict 기준은 manage-users 함수의 검사와 같다. */
export function passwordProblem(password: string, loginId = '', strict = PASSWORD_POLICY_ON): string | null {
  if (!strict) return password.length < 6 ? '비밀번호는 6자 이상으로 정해 주세요.' : null
  if (password.length < 8) return '비밀번호는 8자 이상으로 정해 주세요.'
  const lower = password.toLowerCase()
  if (COMMON.includes(lower) || /^(.)\1+$/.test(password) || (loginId && lower.includes(loginId.toLowerCase()))) {
    return '추측하기 쉬운 비밀번호입니다. 다른 비밀번호로 정해 주세요.'
  }
  return null
}

// 헷갈리는 글자(0/o, 1/l/i)는 빼서 전화로 불러줄 수 있게 한다
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

/** 새 계정·초기화용 비밀번호. 테스트 기간에는 123456. */
export function generateTempPassword(strict = PASSWORD_POLICY_ON): string {
  if (!strict) return TEST_PASSWORD
  const bytes = crypto.getRandomValues(new Uint8Array(40))
  // 나머지 연산으로 특정 글자가 더 자주 나오지 않게 넘치는 값은 버린다
  const limit = 256 - (256 % LETTERS.length)
  const picked = [...bytes].filter((b) => b < limit).map((b) => LETTERS[b % LETTERS.length])
  return picked.slice(0, 10).join('')
}
