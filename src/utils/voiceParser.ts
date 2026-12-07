import type { DraftItem, ScreenOptions } from '../types/measure.ts'

/* 한글 숫자 ---------------------------------------------------------------- */

const DIGITS: Record<string, string> = {
  공: '0', 영: '0', 빵: '0',
  일: '1', 하나: '1', 한: '1',
  이: '2', 둘: '2', 두: '2',
  삼: '3', 셋: '3', 세: '3',
  사: '4', 넷: '4', 네: '4',
  오: '5', 다섯: '5',
  육: '6', 륙: '6', 여섯: '6',
  칠: '7', 일곱: '7',
  팔: '8', 여덟: '8',
  구: '9', 아홉: '9',
}
const DIGIT_KEYS = Object.keys(DIGITS).sort((a, b) => b.length - a.length)
const UNITS: Record<string, number> = { 십: 10, 백: 100, 천: 1000 }

/** "팔백팔십오" → 885, "일팔일공" → 1810, "8백85" → 885 */
export function parseKoreanNumber(input: string): number | null {
  const s = input.replace(/\s+/g, '')
  if (!s) return null
  if (/^\d+$/.test(s)) return Number(s)
  if (s === '열') return 10

  if (!/[십백천만]/.test(s)) {
    let rest = s
    let out = ''
    while (rest) {
      const key = /^\d/.test(rest) ? rest[0] : DIGIT_KEYS.find((k) => rest.startsWith(k))
      if (!key) return null
      out += DIGITS[key] ?? key
      rest = rest.slice(key.length)
    }
    return Number(out)
  }

  let total = 0
  let section = 0
  let cur = 0
  for (const ch of s) {
    if (/\d/.test(ch)) cur = cur * 10 + Number(ch)
    else if (DIGITS[ch]) cur = Number(DIGITS[ch])
    else if (UNITS[ch]) {
      section += (cur || 1) * UNITS[ch]
      cur = 0
    } else if (ch === '만') {
      total += (section + cur || 1) * 10000
      section = 0
      cur = 0
    } else return null
  }
  return total + section + cur
}

const WORD = '하나|둘|셋|넷|다섯|여섯|일곱|여덟|아홉'
const NUMBER_TOKEN = new RegExp(
  [
    '\\d+[십백천만][\\d일이삼사오육륙칠팔구십백천만]*', // 8백85
    `(?:[일이삼사오육륙칠팔구영공빵십백천만]|${WORD}){2,}`, // 팔백팔십오, 일팔일공
    `(?:${WORD}|[한두세네열일이삼사오육칠팔구])(?=\\s*(?:개|조|짝|세트))`, // 두 개
  ].join('|'),
  'g',
)

/** 문장 속 한글 숫자를 아라비아 숫자로 바꾼다. 앞뒤를 띄워 "1810두개"가 18102개가 되지 않게 한다. */
export function normalizeNumbers(text: string): string {
  return text
    .replace(NUMBER_TOKEN, (token) => {
      const value = parseKoreanNumber(token)
      return value === null ? token : ` ${value} `
    })
    .replace(/[ \t]+/g, ' ')
    .trim()
}

/* 동·호수 3단계 상속 ---------------------------------------------------------- */

export type UnitTarget = {
  unitName: string
  badge: string
  tone: 'indigo' | 'emerald' | 'slate'
}

export function resolveUnit(dong: string | null, ho: string | null, lastUnitName: string | null): UnitTarget {
  if (dong && ho) {
    const unitName = `${dong}동 ${ho}호`
    return { unitName, badge: `새 동·호수 지정 → ${unitName}`, tone: 'indigo' }
  }
  if (ho) {
    const lastDong = lastUnitName?.match(/(\d+)\s*동/)?.[1]
    const unitName = lastDong ? `${lastDong}동 ${ho}호` : `${ho}호`
    return {
      unitName,
      badge: lastDong ? `${lastDong}동 자동유지 → ${unitName}` : `단독 호수 지정 → ${unitName}`,
      tone: 'emerald',
    }
  }
  const unitName = lastUnitName ?? '101동 101호'
  return { unitName, badge: `마지막 호수 이어쓰기 → ${unitName}`, tone: 'slate' }
}

/* 창문 파싱 ------------------------------------------------------------------ */

const LOCATIONS = [
  '안방', '거실', '작은방', '주방', '다용도실', '발코니', '베란다', '드레스룸', '서재',
  '현관', '세탁실', '화장실', '욕실', '창고', '복도',
]
const stripUnit = (s: string) => s.replace(/\d+\s*동/g, ' ').replace(/\d+\s*호/g, ' ')
const dims = (s: string) => stripUnit(s).match(/(?<!\d)\d{3,4}(?!\d)/g) ?? []

function findLocation(s: string): string | null {
  const name = LOCATIONS.find((loc) => s.includes(loc))
  if (!name) return null
  const no = s.match(new RegExp(`${name}\\s*([1-9])(?!\\d|\\s*(?:개|조|짝|세트))`))
  return name + (no?.[1] ?? '')
}

const CAP_COLORS: Record<string, string> = { 화이트: 'W', 블랙: 'B', 그레이: 'G' }

function parseOptions(clause: string, base: ScreenOptions): ScreenOptions {
  const o = { ...base }

  const cap = clause.match(/캡\s*색상?\s*(?:은|는)?\s*([A-Za-z]|기타|화이트|블랙|그레이)/)?.[1].toUpperCase()
  if (cap) {
    const color = CAP_COLORS[cap] ?? cap
    if (['W', 'B', 'G', '기타'].includes(color)) o.capColor = color
  }
  const frame = clause.match(/(?:프레임\s*색상?|색상\s*코드)\s*(?:은|는)?\s*([A-Za-z0-9]{4,10})/)?.[1]
  if (frame) o.frameColor = frame.toUpperCase()

  if (/홀캡|홀형|(?:^|[\s,])홀(?=$|[\s,])/.test(clause)) o.capType = '홀'
  else if (/일반/.test(clause)) o.capType = '일반'
  else if (/일체/.test(clause)) o.capType = '일체'

  if (/외부/.test(clause)) o.installPos = '외부'
  else if (/고정/.test(clause)) o.installPos = '고정'
  else if (/내부/.test(clause)) o.installPos = '내부'

  if (/스틱/.test(clause)) o.handleType = '스틱'
  else if (/돌기/.test(clause)) o.handleType = '돌기'

  if (/무타/.test(clause)) o.lockType = '무타공'
  else if (/원터치/.test(clause)) o.lockType = '원터치'
  else if (/버튼/.test(clause)) o.lockType = '버튼'

  if (/상하/.test(clause)) o.openDir = '상하'
  else if (/좌우/.test(clause)) o.openDir = '좌우'

  if (/구형|(?:^|[\s,])구(?=$|[\s,])/.test(clause)) o.oldNew = '구'
  else if (/신형|(?:^|[\s,])신(?=$|[\s,])/.test(clause)) o.oldNew = '신'

  if (/3\s*면|삼\s*면/.test(clause)) o.frameSide = '3면형'
  else if (/4\s*면|사\s*면/.test(clause)) o.frameSide = '4면형'
  return o
}

function parseClause(clause: string, base: ScreenOptions): DraftItem {
  const body = stripUnit(normalizeNumbers(clause))
  const nums = dims(body).map(Number)
  const pair = body.match(/(?<!\d)(\d{3,4})\s*(?:에|바이|곱하기|[xX×*/,])\s*(?:세로\s*)?(\d{3,4})(?!\d)/)
  const width = body.match(/가로\s*(\d{3,4})(?!\d)/)?.[1]
  const height = body.match(/세로\s*(\d{3,4})(?!\d)/)?.[1]
  let l = nums[0] ?? 0
  let h = nums[1] ?? 0
  if (pair) {
    l = Number(pair[1])
    h = Number(pair[2])
  } else if (width || height) {
    // 하나만 말했으면 나머지 숫자를 반대쪽 치수로 본다
    const rest = [...nums]
    for (const used of [width, height]) if (used) rest.splice(rest.indexOf(Number(used)), 1)
    l = Number(width ?? rest[0] ?? 0)
    h = Number(height ?? rest[0] ?? 0)
  }
  const qty = Number(body.match(/(?<!\d)(\d{1,3})\s*(?:개|조|세트|짝)/)?.[1] ?? 1)

  const remarks: string[] = []
  if (/라벨지?\s*부착\s*(?:엑스|X|안\s*함|제외|없음)/i.test(clause)) remarks.push('라벨지부착X')
  else if (/하부\s*(?:사이즈)?\s*라벨/.test(clause)) remarks.push('레일바 하부 사이즈라벨지 부착요망')
  const note = clause.match(/(?:특이사항|특기사항|비고)\s*(?:은|는|:)?\s*([^,]+)/)?.[1].trim()
  if (note && !(remarks.length && note.includes('라벨'))) remarks.push(note)

  return {
    location: findLocation(body) ?? '창문',
    width_l: l,
    height_h: h,
    quantity: Math.max(1, qty),
    options: parseOptions(clause, base),
    pis: '',
    rope: '',
    remarks: remarks.join(', '),
  }
}

/** 쉼표·'그리고'로 나눈 뒤, 치수가 없는 조각은 앞 창문의 옵션/비고로 합친다 */
function splitWindows(text: string): string[] {
  const out: string[] = []
  for (const part of text.split(/,|그리고|\n/).map((s) => s.trim()).filter(Boolean)) {
    const prev = out.at(-1)
    const now = normalizeNumbers(part)
    const count = dims(now).length
    const prevCount = prev === undefined ? 0 : dims(normalizeNumbers(prev)).length
    // "안방 885, 1810" 처럼 한 창문의 치수가 쉼표로 끊긴 경우
    const continuesPrev = prevCount === 1 && count === 1 && !findLocation(now)
    if (prev === undefined || (count > 0 && prevCount > 0 && !continuesPrev)) out.push(part)
    else out[out.length - 1] += count ? ` ${part}` : `, ${part}`
  }
  return out
}

export type VoiceResult = UnitTarget & { rawText: string; items: DraftItem[]; source: 'ai' | 'local' }

export function parseVoiceLocal(text: string, base: ScreenOptions, lastUnitName: string | null): VoiceResult {
  const norm = normalizeNumbers(text)
  const dong = norm.match(/(\d+)\s*동/)?.[1] ?? null
  const ho = norm.match(/(\d+)\s*호/)?.[1] ?? null
  return {
    rawText: text,
    ...resolveUnit(dong, ho, lastUnitName),
    items: splitWindows(text).map((clause) => parseClause(clause, base)),
    source: 'local',
  }
}
