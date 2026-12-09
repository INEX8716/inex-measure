import type { Unit } from '../types/measure.ts'

export const NO_DONG = '기타'

/** '101동 503호' → '101동'. 동이 없으면 '기타'. */
export function dongOf(name: string): string {
  return name.match(/^(\S+?동)(?=\s|\d|$)/)?.[1] ?? NO_DONG
}

export function listDongs(units: Pick<Unit, 'name'>[]): string[] {
  return [...new Set(units.map((u) => dongOf(u.name)))]
}

export type UnitFilter = { dong: string | null; query: string; todoOnly: boolean }

/** 검색어는 숫자 묶음 순서대로 찾는다: '503', '101-503', '101동 503호' 모두 가능 */
export function filterUnits<T extends Pick<Unit, 'name' | 'status'>>(units: T[], { dong, query, todoOnly }: UnitFilter): T[] {
  const words = query.toLowerCase().match(/\d+|[^\d\s\-동호]+/g) ?? []
  return units.filter((u) => {
    if (dong && dongOf(u.name) !== dong) return false
    if (todoOnly && u.status === '실측완료') return false
    let from = 0
    return words.every((word) => {
      const at = u.name.toLowerCase().indexOf(word, from)
      from = at + word.length
      return at >= 0
    })
  })
}

export function unitProgress(units: Pick<Unit, 'status'>[]): { total: number; done: number; absent: number } {
  return {
    total: units.length,
    done: units.filter((u) => u.status === '실측완료').length,
    absent: units.filter((u) => u.status === '부재중').length,
  }
}

export const QUICK_LOCATIONS = ['거실', '안방', '작은방1', '작은방2', '작은방3', '주방', '다용도실', '발코니', '현관']

/** 이 호수에 아직 없는 첫 번째 위치. 모두 있으면 빈칸. */
export function nextLocation(used: string[]): string {
  const taken = new Set(used.map((l) => l.replace(/\s+/g, '')))
  return QUICK_LOCATIONS.find((l) => !taken.has(l)) ?? ''
}
