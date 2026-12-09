import { liveQuery } from 'dexie'
import { useEffect, useState } from 'react'
import { localDb, type QueueEntry } from './offlineDb.ts'
import { buildBundles, type SiteBundle } from './siteModel.ts'

/** 로컬 DB가 바뀔 때마다 다시 계산되는 조회. 첫 결과 전에는 undefined. */
function useLive<T>(query: () => Promise<T>): T | undefined {
  const [value, setValue] = useState<T>()
  useEffect(() => {
    const sub = liveQuery(query).subscribe({ next: setValue, error: (e) => console.error(e) })
    return () => sub.unsubscribe()
  }, [query])
  return value
}

export async function loadBundles(): Promise<SiteBundle[]> {
  const db = localDb()
  const [sites, units, rows, photos] = await Promise.all([
    db.sites.toArray(),
    db.units.toArray(),
    db.measurements.toArray(),
    db.photos.toArray(),
  ])
  return buildBundles(sites, units, rows, photos)
}
const loadQueue = () => localDb().syncQueue.toArray()

const loadActive = async () => (await loadBundles()).filter((b) => !b.site.deleted_at)
const loadTrash = async () => (await loadBundles()).filter((b) => b.site.deleted_at)

/** 휴지통에 있는 현장은 빠진다 */
export const useBundles = (): SiteBundle[] | undefined => useLive(loadActive)
export const useTrash = (): SiteBundle[] => useLive(loadTrash) ?? []
export const useQueue = (): QueueEntry[] => useLive(loadQueue) ?? []
