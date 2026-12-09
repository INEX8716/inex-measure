export const MIN_PASSWORD = 8
const COMMON = ['12345678', '123456789', '1234567890', '11111111', '00000000', 'password', 'qwer1234', 'abcd1234', 'inex1234']

/** 쓸 수 없는 비밀번호면 안내 문구, 괜찮으면 null. manage-users 함수의 검사와 같은 기준. */
export function passwordProblem(password: string, loginId = ''): string | null {
  if (password.length < MIN_PASSWORD) return `비밀번호는 ${MIN_PASSWORD}자 이상으로 정해 주세요.`
  const lower = password.toLowerCase()
  if (COMMON.includes(lower) || /^(.)\1+$/.test(password) || (loginId && lower.includes(loginId.toLowerCase()))) {
    return '추측하기 쉬운 비밀번호입니다. 다른 비밀번호로 정해 주세요.'
  }
  return null
}

// 헷갈리는 글자(0/o, 1/l/i)는 빼서 전화로 불러줄 수 있게 한다
const LETTERS = 'abcdefghjkmnpqrstuvwxyz23456789'

export function generateTempPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(40))
  // 나머지 연산으로 특정 글자가 더 자주 나오지 않게 넘치는 값은 버린다
  const limit = 256 - (256 % LETTERS.length)
  const picked = [...bytes].filter((b) => b < limit).map((b) => LETTERS[b % LETTERS.length])
  return picked.slice(0, 10).join('')
}
