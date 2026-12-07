import { normalizeName } from '../lib/siteModel.ts'

export const MAX_BATCH = 3000

/** 이미 있는 이름(공백 무시)은 건너뛰고 새 이름만 돌려준다 */
export function newNamesOnly(names: string[], existing: string[]): string[] {
  const seen = new Set(existing.map((n) => n.replace(/\s+/g, '')))
  return names.filter((name) => {
    const key = name.replace(/\s+/g, '')
    if (!key || seen.has(key)) return false
    seen.add(key)
    return true
  })
}

export type UnitRange = { dongs: string; floorFrom: number; floorTo: number; lineFrom: number; lineTo: number }

/** 동·층·라인 범위로 호수명을 만든다. 입력이 잘못되면 안내 문구를 throw. */
export function generateUnitNames({ dongs, floorFrom, floorTo, lineFrom, lineTo }: UnitRange): string[] {
  const inRange = (n: number) => Number.isInteger(n) && n >= 1 && n <= 99
  if (![floorFrom, floorTo].every(inRange) || floorFrom > floorTo) throw new Error('층 범위를 1~99 사이로, 시작 층이 끝 층보다 크지 않게 입력해 주세요.')
  if (![lineFrom, lineTo].every(inRange) || lineFrom > lineTo) throw new Error('라인 범위를 1~99 사이로, 시작 라인이 끝 라인보다 크지 않게 입력해 주세요.')
  const list = dongs.split(/[,\s]+/).map((d) => d.replace(/동$/, '')).filter(Boolean)
  const prefixes = list.length ? list.map((d) => `${d}동 `) : ['']
  const total = prefixes.length * (floorTo - floorFrom + 1) * (lineTo - lineFrom + 1)
  if (total > MAX_BATCH) throw new Error(`한 번에 ${MAX_BATCH}세대까지 만들 수 있습니다. (현재 ${total}세대)`)

  const names: string[] = []
  for (const prefix of prefixes) {
    for (let floor = floorFrom; floor <= floorTo; floor++) {
      for (let line = lineFrom; line <= lineTo; line++) names.push(`${prefix}${floor}${String(line).padStart(2, '0')}호`)
    }
  }
  return newNamesOnly(names, [])
}

const DONG_HO = /^(\S+?)\s*동\s*(\d+)\s*호?$/

/** '101동501호', '101-501', '101 501', '501' → '101동 501호' / '501호'. 그 외(상가 등)는 입력 그대로 둔다. */
export function normalizeUnitName(raw: string): string {
  const name = normalizeName(raw)
  const pair = name.match(DONG_HO) ?? name.match(/^(\d+)\s*[-\s]\s*(\d+)\s*호?$/)
  if (pair) return `${pair[1]}동 ${pair[2]}호`
  const ho = name.match(/^(\d+)\s*호?$/)
  return ho ? `${ho[1]}호` : name
}

/** 엑셀에서 복사한 표(탭 구분) 또는 쉼표·줄바꿈 목록 */
export function parseUnitText(text: string): string[] {
  const names: string[] = []
  let dongCol = 0
  let hoCol = 1
  let lastDong = ''
  for (const line of text.split(/\r?\n/)) {
    if (!line.includes('\t')) {
      for (const part of line.split(',')) if (!/^(동|호|호수|동호수|동·호수)$/.test(part.trim())) names.push(normalizeUnitName(part))
      continue
    }
    const cells = line.split('\t').map(normalizeName)
    const dongHead = cells.findIndex((c) => /^동(번호|명)?$/.test(c))
    const hoHead = cells.findIndex((c) => /^호(수|실|번호)?$/.test(c))
    if (dongHead >= 0 && hoHead >= 0) {
      dongCol = dongHead
      hoCol = hoHead
      continue
    }
    const dong = (cells[dongCol] ?? '').replace(/\s*동$/, '')
    const ho = (cells[hoCol] ?? '').replace(/\s*호$/, '')
    if (DONG_HO.test(dong)) names.push(normalizeUnitName(dong))
    else if (!ho) {
      // 병합된 동 제목 줄이면 아래 행에 이어 쓰고, 첫 칸만 찬 목록이면 그대로 호수로 본다
      if (/동$/.test(cells[dongCol] ?? '')) lastDong = dong
      else if (dong) names.push(normalizeUnitName(dong))
    } else {
      // 엑셀에서 병합된 동 칸은 첫 행에만 값이 있다
      if (dong) lastDong = dong
      const fullName = DONG_HO.test(ho)
      names.push(fullName ? normalizeUnitName(ho) : `${lastDong ? `${lastDong}동 ` : ''}${ho}호`)
    }
  }
  return newNamesOnly(names, [])
}

