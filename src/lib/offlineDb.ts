import Dexie, { type Table } from 'dexie'
import type { DraftItem, Measurement, Photo, Site, Unit } from '../types/measure.ts'
import type { UnitTarget } from '../utils/voiceParser.ts'

/**
 * 모든 화면은 이 IndexedDB만 읽고, 모든 쓰기는 여기에 먼저 저장한 뒤 syncQueue에 쌓는다.
 * 서버 반영은 sync.ts가 큐 순서대로 처리한다.
 */
export type Tables = { sites: Site; units: Unit; measurements: Measurement; photos: Photo }
export type TableName = keyof Tables
export const TABLE_NAMES: TableName[] = ['sites', 'units', 'measurements', 'photos']

export type QueueEntry = {
  seq?: number
  kind: 'insert' | 'patch' | 'delete' | 'upload' | 'removeFile'
  table: TableName
  rowId: string
  /** insert: 전체 행, patch: 바뀐 컬럼, upload/removeFile: { storage_path } */
  payload: Record<string, unknown>
  error: string | null
  createdAt: string
}

/** version은 photos.updated_at. 다르면 서버에서 다시 받는다. */
export type PhotoBlob = { id: string; blob: Blob; version: string }

/** 저장 전 입력 내용. 이 기기에만 있고 서버로 보내지 않는다. */
export type SheetDraft = {
  id: string
  site_id: string
  kind: 'single' | 'multi'
  /** 기존 실측 행을 고치던 중이면 그 행 */
  row_id: string | null
  target: UnitTarget
  items: DraftItem[]
  photos: Blob[]
  rawText: string
  saved_at: string
}

class LocalDb extends Dexie {
  sites!: Table<Site, string>
  units!: Table<Unit, string>
  measurements!: Table<Measurement, string>
  photos!: Table<Photo, string>
  photoBlobs!: Table<PhotoBlob, string>
  syncQueue!: Table<QueueEntry, number>
  drafts!: Table<SheetDraft, string>

  constructor(userId: string) {
    super(`inex-measure-${userId}`)
    this.version(1).stores({
      sites: 'id',
      units: 'id, site_id',
      measurements: 'id, site_id, unit_id',
      photos: 'id, site_id, unit_id, measurement_id',
      photoBlobs: 'id',
      syncQueue: '++seq, rowId, table',
    })
    this.version(2).stores({ drafts: 'id, site_id' })
  }

  rows<T extends TableName>(name: T): Table<Tables[T], string> {
    return this.table(name)
  }
}

let current: { userId: string; db: LocalDb } | null = null

/** 계정별로 DB를 나눠, 같은 기기에서 계정을 바꿔도 미전송 데이터가 섞이지 않게 한다 */
export function openLocalDb(userId: string): void {
  if (current?.userId === userId) return
  current?.db.close()
  current = { userId, db: new LocalDb(userId) }
}

export function localDb(): LocalDb {
  if (!current) throw new Error('로컬 저장소가 열리지 않았습니다.')
  return current.db
}

export function localUserId(): string | null {
  return current?.userId ?? null
}

let onQueued: () => void = () => {}
export function setQueueListener(listener: () => void): void {
  onQueued = listener
}

function entry(
  kind: QueueEntry['kind'],
  table: TableName,
  rowId: string,
  payload: Record<string, unknown> = {},
): QueueEntry {
  return { kind, table, rowId, payload, error: null, createdAt: new Date().toISOString() }
}

/** 로컬 반영과 큐 적재를 한 트랜잭션으로 묶는다. 화면에 보이는 값은 반드시 큐에도 있다. */
async function write(work: (db: LocalDb) => Promise<void>): Promise<void> {
  const db = localDb()
  await db.transaction('rw', db.tables, () => work(db))
  onQueued()
}

export function insertRows<T extends TableName>(table: T, rows: Tables[T][]): Promise<void> {
  return write(async (db) => {
    await db.rows(table).bulkPut(rows)
    await db.syncQueue.bulkAdd(rows.map((row) => entry('insert', table, row.id, { ...row })))
  })
}

export function patchRow<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<void> {
  return write(async (db) => {
    const row = await db.rows(table).get(id)
    if (!row) return
    await db.rows(table).put({ ...row, ...patch })
    await db.syncQueue.add(entry('patch', table, id, { ...patch }))
  })
}

/** 사진 행은 서버에서 cascade로 지워진다. 되돌리기를 위해 사진 파일 자체는 남겨 둔다. */
export function deleteMeasurements(ids: string[]): Promise<void> {
  return write(async (db) => {
    const rows = await db.measurements.bulkGet(ids)
    await db.measurements.bulkDelete(ids)
    await db.photos.where('measurement_id').anyOf(ids).delete()
    await db.drafts.filter((d) => !!d.row_id && ids.includes(d.row_id)).delete()
    await db.syncQueue.bulkAdd(ids.map((id, i) => entry('delete', 'measurements', id, rows[i] ? { site_id: rows[i].site_id } : {})))
  })
}

/**
 * 호수와 그 안의 실측·사진을 지운다. 서버에서는 호수만 지우면 나머지는 cascade로 지워진다.
 * removeFile에 unit_id를 넣어, 잠금 등으로 호수 삭제가 거부되면 사진 파일도 지우지 않게 한다.
 */
export function deleteUnitRows(unit: Unit): Promise<void> {
  return write(async (db) => {
    const photos = await db.photos.where('unit_id').equals(unit.id).toArray()
    const rowIds = (await db.measurements.where('unit_id').equals(unit.id).primaryKeys()) as string[]
    const photoIds = photos.map((p) => p.id)
    await db.measurements.bulkDelete(rowIds)
    await db.photos.bulkDelete(photoIds)
    await db.photoBlobs.bulkDelete(photoIds)
    await db.units.delete(unit.id)
    await db.syncQueue.where('rowId').anyOf([...rowIds, ...photoIds]).and((e) => e.kind !== 'removeFile').delete()
    // 이전에 거부된 수정이 남아 있으면 그 뒤의 삭제까지 막히므로 함께 정리한다
    await db.syncQueue.where('rowId').equals(unit.id).and((e) => e.kind === 'patch').delete()
    await db.syncQueue.add(entry('delete', 'units', unit.id, { site_id: unit.site_id }))
    await db.syncQueue.bulkAdd(
      photos.map((p) => entry('removeFile', 'photos', p.id, { storage_path: p.storage_path, site_id: p.site_id, unit_id: unit.id })),
    )
  })
}

/** 서버에서 현장을 삭제한 뒤 이 기기에 남은 데이터와 미전송 항목을 정리한다 */
export function forgetSite(siteId: string): Promise<void> {
  return write(async (db) => {
    const photoIds = (await db.photos.where('site_id').equals(siteId).primaryKeys()) as string[]
    const unitIds = (await db.units.where('site_id').equals(siteId).primaryKeys()) as string[]
    const rowIds = (await db.measurements.where('site_id').equals(siteId).primaryKeys()) as string[]
    const ids = new Set([siteId, ...photoIds, ...unitIds, ...rowIds])
    await db.syncQueue.filter((e) => ids.has(e.rowId) || e.payload.site_id === siteId).delete()
    await db.photoBlobs.bulkDelete(photoIds)
    await db.photos.bulkDelete(photoIds)
    await db.measurements.bulkDelete(rowIds)
    await db.units.bulkDelete(unitIds)
    await db.drafts.where('site_id').equals(siteId).delete()
    await db.sites.delete(siteId)
  })
}

export function addPhotos(items: { photo: Photo; blob: Blob }[]): Promise<void> {
  return write(async (db) => {
    for (const { photo, blob } of items) {
      await db.photoBlobs.put({ id: photo.id, blob, version: photo.updated_at })
      await db.photos.put(photo)
      await db.syncQueue.add(entry('upload', 'photos', photo.id, { storage_path: photo.storage_path }))
      await db.syncQueue.add(entry('insert', 'photos', photo.id, { ...photo }))
    }
  })
}

export function replacePhotoBlob(photo: Photo, blob: Blob): Promise<void> {
  const updated_at = new Date().toISOString()
  return write(async (db) => {
    await db.photoBlobs.put({ id: photo.id, blob, version: updated_at })
    await db.photos.update(photo.id, { updated_at })
    await db.syncQueue.add(entry('upload', 'photos', photo.id, { storage_path: photo.storage_path }))
    await db.syncQueue.add(entry('patch', 'photos', photo.id, { updated_at }))
  })
}

export function deletePhotos(photos: Photo[]): Promise<void> {
  return write(async (db) => {
    for (const photo of photos) {
      await db.photos.delete(photo.id)
      await db.photoBlobs.delete(photo.id)
      await db.syncQueue.where('rowId').equals(photo.id).and((e) => e.kind === 'upload').delete()
      await db.syncQueue.add(entry('delete', 'photos', photo.id, { site_id: photo.site_id }))
      await db.syncQueue.add(entry('removeFile', 'photos', photo.id, { storage_path: photo.storage_path }))
    }
  })
}
