const LOGIN_ID_PATTERN = /^[a-z0-9_-]{3,20}$/

export function normalizeLoginId(loginId: string): string {
  return loginId.trim().toLowerCase()
}

export function loginIdToEmail(loginId: string): string {
  return `${normalizeLoginId(loginId)}@inex.local`
}

export function isValidLoginId(loginId: string): boolean {
  return LOGIN_ID_PATTERN.test(normalizeLoginId(loginId))
}
