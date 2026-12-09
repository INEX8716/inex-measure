import { useSyncExternalStore } from 'react'
import { localDb, localUserId, setQueueListener, TABLE_NAMES, type QueueEntry, type TableName } from './offlineDb.ts'
import { sb } from './supabase.ts'
import type { Unit } from '../types/measure.ts'

export const PHOTO_BUCKET = 'site-photos'
const PAGE = 1000
const PULL_INTERVAL_MS = 3 * 60_000

/* 상태 --------------------------------------------------------------------- */

export type SyncState = { online: boolean; syncing: boolean; lastSyncedAt: string | null; problem: string | null }

let state: SyncState = { online: navigator.onLine, syncing: false, lastSyncedAt: null, problem: null }
const listeners = new Set<() => void>()
function setState(patch: Partial<SyncState>) {
  state = { ...state, ...patch }
  for (const fn of listeners) fn()
}
export function useSyncState(): SyncState {
  return useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => state,
  )
}

/* 큐 → 서버 ------------------------------------------------------------------ */

type Outcome = { ok: true } | { ok: false; retryLater: boolean; message: string }
const OK: Outcome = { ok: true }
const LOCKED = '접수완료(잠금)되었거나 담당 현장이 아니어서 반영되지 않았습니다. 사무실에 문의해 주세요.'
const DELETED = '다른 사람이 이미 삭제한 항목입니다.'
const DUPLICATE_UNIT = '같은 이름의 호수가 이미 있어 호수명을 바꾸지 못했습니다.'

/** 통신·인증·서버 장애는 나중에 그대로 다시 시도하고, 그 외(4xx)는 사용자에게 알린다 */
function failure(status: number, message: string): Outcome {
  const retryLater = !status || status === 401 || status === 408 || status === 429 || status >= 500
  return { ok: false, retryLater, message }
}

/** 큐 항목이 속한 현장. 알 수 없으면 undefined. */
async function entrySite(e: QueueEntry): Promise<string | undefined> {
  if (e.table === 'sites') return e.rowId
  if (typeof e.payload.site_id === 'string') return e.payload.site_id
  const row = (await localDb().table(e.table).get(e.rowId)) as { site_id?: string } | undefined
  return row?.site_id
}

async function pushEntry(e: QueueEntry): Promise<Outcome> {
  const client = sb()

  if (e.kind === 'upload') {
    const record = await localDb().photoBlobs.get(e.rowId)
    if (!record) return OK
    const { error } = await client.storage
      .from(PHOTO_BUCKET)
      .upload(String(e.payload.storage_path), record.blob, { upsert: true, contentType: record.blob.type || 'application/octet-stream', cacheControl: '0' })
    if (!error) return OK
    const { status, statusCode } = error as { status?: number; statusCode?: string }
    return failure(Number(statusCode) || status || 0, `파일 업로드 실패: ${error.message}`)
  }
  if (e.kind === 'removeFile') {
    const { error } = await client.storage.from(PHOTO_BUCKET).remove([String(e.payload.storage_path)])
    // 파일이 남아도 실데이터에는 영향이 없으므로 통신 오류일 때만 재시도한다
    return error && !(error as { status?: number }).status ? failure(0, error.message) : OK
  }
  if (e.kind === 'insert') {
    // 이미 올라간 행이면 무시: 응답만 유실된 재전송이 사무실 수정값을 덮어쓰지 않는다
    const { error, status } = await client.from(e.table).upsert(e.payload, { onConflict: 'id', ignoreDuplicates: true })
    if (!error) return OK
    if (error.code === '23505' && e.table === 'units') return resolveUnitConflict(e)
    return failure(status, error.code === '42501' ? LOCKED : error.code === '23503' ? DELETED : error.message)
  }

  const query = e.kind === 'patch' ? client.from(e.table).update(e.payload) : client.from(e.table).delete()
  const { data, error, status } = await query.eq('id', e.rowId).select('id')
  if (error?.code === '23505' && e.table === 'units') return failure(status, DUPLICATE_UNIT)
  if (error) return failure(status, error.code === '42501' ? LOCKED : error.message)
  if (data.length > 0) return OK

  // RLS에 막힌 쓰기는 오류 없이 0건으로 끝나므로, 행이 남아 있는지 확인해 유실을 막는다
  const check = await client.from(e.table).select('id').eq('id', e.rowId)
  if (check.error) return failure(check.status, check.error.message)
  if (check.data.length > 0) return failure(403, LOCKED)
  // 담당에서 빠지면 현장째 보이지 않으므로 '삭제됨'으로 오해해 입력을 버리지 않게 한다
  const siteId = await entrySite(e)
  if (siteId) {
    const site = await client.from('sites').select('id').eq('id', siteId)
    if (site.error) return failure(site.status, site.error.message)
    if (!site.data.length) return failure(403, LOCKED)
  }
  return e.kind === 'delete' ? OK : failure(404, DELETED)
}

/** 만들 때의 이름이 서버에 이미 있지만, 그 뒤 기기에서 지웠거나 이름을 바꿨다면 남의 호수와 합치지 않는다 */
async function resolveUnitConflict(e: QueueEntry): Promise<Outcome> {
  const local = await localDb().units.get(e.rowId)
  if (!local) return OK
  if (local.name === e.payload.name) return adoptServerUnit(e)
  const { error, status } = await sb()
    .from('units')
    .upsert({ ...e.payload, name: local.name }, { onConflict: 'id', ignoreDuplicates: true })
  if (!error) return OK
  return failure(status, error.code === '23505' ? DUPLICATE_UNIT : error.message)
}

/** 세대 수백 건을 한 번에 등록할 때 1건씩 보내지 않고 묶어 보낸다. 묶음이 실패하면 1건씩 처리하도록 false. */
async function pushUnitBatch(first: QueueEntry): Promise<boolean> {
  const db = localDb()
  const batch: QueueEntry[] = []
  const following = await db.syncQueue.where('seq').aboveOrEqual(first.seq!).limit(500).toArray()
  for (const e of following) {
    if (e.kind !== 'insert' || e.table !== 'units' || e.payload.site_id !== first.payload.site_id) break
    batch.push(e)
  }
  if (batch.length < 2) return false
  const { error } = await sb().from('units').upsert(batch.map((e) => e.payload), { onConflict: 'id', ignoreDuplicates: true })
  if (error) return false
  await db.syncQueue.bulkDelete(batch.map((e) => e.seq!))
  return true
}

/** 두 명이 오프라인에서 같은 동·호수를 만든 경우: 서버의 호수로 합치고 내 실측 행을 그쪽으로 옮긴다 */
async function adoptServerUnit(e: QueueEntry): Promise<Outcome> {
  const { site_id, name } = e.payload as Unit
  const { data, error, status } = await sb().from('units').select('*').eq('site_id', site_id).eq('name', name).maybeSingle()
  if (error || !data) return failure(error ? status : 0, error?.message ?? '호수 확인 실패')
  const server = data as Unit
  const db = localDb()
  await db.transaction('rw', db.tables, async () => {
    await db.measurements.where('unit_id').equals(e.rowId).modify({ unit_id: server.id })
    await db.photos.where('unit_id').equals(e.rowId).modify({ unit_id: server.id })
    await db.units.delete(e.rowId)
    await db.units.put(server)
    await db.syncQueue.toCollection().modify((q) => {
      if (q.payload.unit_id === e.rowId) q.payload.unit_id = server.id
      if (q.table === 'units' && q.rowId === e.rowId && q.kind !== 'insert') q.rowId = server.id
    })
  })
  return OK
}

/** 통신이 끊기면 false. 막힌 항목은 큐에 남기고, 그 항목에 딸린 것만 건너뛴다. */
async function flush(): Promise<boolean> {
  const db = localDb()
  const blocked = new Set<unknown>()
  for (const seq of await db.syncQueue.orderBy('seq').primaryKeys()) {
    if (db !== localDb()) return false // 전송 도중 계정이 바뀜
    const e = await db.syncQueue.get(seq)
    if (!e) continue
    const parents = [e.rowId, e.payload.site_id, e.payload.unit_id, e.payload.measurement_id]
    if (parents.some((id) => id && blocked.has(id))) {
      blocked.add(e.rowId)
      continue
    }
    if (e.kind === 'insert' && e.table === 'units' && !e.error && (await pushUnitBatch(e))) continue
    const result = await pushEntry(e)
    if (result.ok) {
      await db.syncQueue.delete(seq)
    } else if (result.retryLater) {
      setState({ problem: result.message })
      return false
    } else {
      await db.syncQueue.update(seq, { error: result.message })
      blocked.add(e.rowId)
    }
  }
  return true
}

/* 서버 → 로컬 ---------------------------------------------------------------- */

type ServerRow = { id: string; unit_id?: string | null }

async function fetchAll(table: TableName): Promise<ServerRow[]> {
  const rows: ServerRow[] = []
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await sb().from(table).select('*').order('id').range(from, from + PAGE - 1)
    if (error) throw new Error(error.message)
    rows.push(...data)
    if (data.length < PAGE) return rows
  }
}

async function pull(): Promise<void> {
  const db = localDb()
  const fetched = await Promise.all(TABLE_NAMES.map(fetchAll))
  if (db !== localDb()) return
  await db.transaction('rw', db.tables, async () => {
    // 아직 못 보낸 행은 로컬 값이 최신이므로 건드리지 않는다
    const queue = await db.syncQueue.toArray()
    const pending = new Set(queue.map((e) => e.rowId))
    const deletedUnits = new Set<unknown>(queue.filter((e) => e.kind === 'delete' && e.table === 'units').map((e) => e.rowId))
    // 담당에서 빠져 안 보이게 된 현장이라도, 못 보낸 입력이 있으면 보낼 때까지 기기에 남겨 둔다
    const visible = new Set(fetched[TABLE_NAMES.indexOf('sites')].map((r) => r.id))
    const kept = new Set<string>()
    for (const e of queue) {
      const siteId = await entrySite(e)
      if (!siteId || visible.has(siteId) || kept.has(siteId)) continue
      kept.add(siteId)
      pending.add(siteId)
      for (const name of ['units', 'measurements', 'photos'] as const) {
        for (const id of await db.table(name).where('site_id').equals(siteId).primaryKeys()) pending.add(id as string)
      }
    }
    for (const [i, name] of TABLE_NAMES.entries()) {
      const table = db.table(name)
      const serverIds = new Set(fetched[i].map((r) => r.id))
      const localIds = (await table.toCollection().primaryKeys()) as string[]
      await table.bulkDelete(localIds.filter((id) => !serverIds.has(id) && !pending.has(id)))
      await table.bulkPut(fetched[i].filter((r) => !pending.has(r.id) && !deletedUnits.has(r.unit_id)))
    }
  })
}

/* 실행 제어 ------------------------------------------------------------------ */

let running: Promise<void> | null = null
let again: 'flush' | 'full' | null = null
let lastPulledAt = 0

async function runOnce(mode: 'flush' | 'full'): Promise<void> {
  const { data } = await sb().auth.getSession()
  if (!data.session || data.session.user.id !== localUserId()) return
  const problemBefore = state.problem
  if (!(await flush())) return
  if (mode === 'full' || problemBefore) {
    await pull()
    lastPulledAt = Date.now()
  }
  setState({ problem: null, lastSyncedAt: new Date().toISOString() })
}

/** flush: 보내기만 / full: 보낸 뒤 서버 최신값까지 받기. 겹쳐 호출되면 끝난 뒤 한 번 더 돈다. */
export function syncNow(mode: 'flush' | 'full' = 'full'): Promise<void> {
  if (!localUserId() || !navigator.onLine) return Promise.resolve()
  if (running) {
    again = mode === 'full' || again === 'full' ? 'full' : 'flush'
    return running
  }
  running = (async () => {
    setState({ syncing: true })
    try {
      let next: 'flush' | 'full' | null = mode
      while (next) {
        again = null
        const current: 'flush' | 'full' = next
        // 탭을 여러 개 열어도 큐는 한 번에 한 곳에서만 보낸다
        if (navigator.locks) await navigator.locks.request('inex-sync', () => runOnce(current))
        else await runOnce(current)
        next = again
      }
    } catch (error) {
      setState({ problem: error instanceof Error ? error.message : '동기화 실패' })
    } finally {
      running = null
      setState({ syncing: false })
    }
  })()
  return running
}

const LATEST_WAIT_MS = 20_000

/** 서버 최신값을 받는다. 통신이 안 되거나 너무 오래 걸리면 false. */
export async function pullLatest(): Promise<boolean> {
  const startedAt = Date.now()
  await Promise.race([syncNow('full'), new Promise((resolve) => setTimeout(resolve, LATEST_WAIT_MS))])
  return lastPulledAt >= startedAt
}

export async function pendingForSite(siteId: string): Promise<number> {
  const db = localDb()
  const queue = await db.syncQueue.toArray()
  let count = 0
  for (const e of queue) {
    const owner = await entrySite(e)
    // 소속을 알 수 없는 항목(삭제 등)도 남아 있으면 전송 전으로 본다
    if (!owner || owner === siteId) count += 1
  }
  return count
}

/** 막힌 항목을 사용자가 확인하고 버린다. 이후 서버 값으로 되돌아간다. */
export async function discardFailed(): Promise<void> {
  const db = localDb()
  const queue = await db.syncQueue.orderBy('seq').toArray()
  const dead = new Set<unknown>()
  for (const e of queue) {
    const parents = [e.rowId, e.payload.site_id, e.payload.unit_id, e.payload.measurement_id]
    if (e.error || parents.some((id) => id && dead.has(id))) {
      dead.add(e.rowId)
      await db.syncQueue.delete(e.seq!)
    }
  }
  await syncNow('full')
}

export function startSync(): () => void {
  const goOnline = () => {
    setState({ online: true })
    void syncNow('full')
  }
  const goOffline = () => setState({ online: false })
  const onVisible = () => {
    if (document.visibilityState === 'visible') void syncNow('full')
  }
  let flushTimer = 0
  let pullTimer = 0
  setQueueListener(() => {
    clearTimeout(flushTimer)
    flushTimer = window.setTimeout(() => void syncNow('flush'), 300)
  })
  window.addEventListener('online', goOnline)
  window.addEventListener('offline', goOffline)
  document.addEventListener('visibilitychange', onVisible)
  const interval = window.setInterval(onVisible, PULL_INTERVAL_MS)
  const channel = sb()
    .channel('sites-sync')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'sites' }, () => {
      clearTimeout(pullTimer)
      pullTimer = window.setTimeout(() => void syncNow('full'), 1500)
    })
    .subscribe()
  setState({ online: navigator.onLine, lastSyncedAt: null, problem: null })
  void navigator.storage?.persist?.()
  void syncNow('full')

  return () => {
    setQueueListener(() => {})
    clearTimeout(flushTimer)
    clearTimeout(pullTimer)
    clearInterval(interval)
    window.removeEventListener('online', goOnline)
    window.removeEventListener('offline', goOffline)
    document.removeEventListener('visibilitychange', onVisible)
    void sb().removeChannel(channel)
  }
}
