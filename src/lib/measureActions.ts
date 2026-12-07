import { addPhotos, deleteMeasurements, insertRows, localDb, patchRow } from './offlineDb.ts'
import { newPhoto, photoFileName } from './photo.ts'
import { normalizeName, sameName } from './siteModel.ts'
import { showUndo } from './toast.ts'
import type { DraftItem, Measurement, Photo, Site, Unit } from '../types/measure.ts'
import type { Profile } from '../types/profile.ts'

async function siteUnits(siteId: string): Promise<Unit[]> {
  return localDb().units.where('site_id').equals(siteId).toArray()
}

/** 같은 이름(공백 무시)의 호수가 있으면 그것을, 없으면 새로 만든다 */
export async function ensureUnit(siteId: string, rawName: string): Promise<{ unit: Unit; created: boolean }> {
  const name = normalizeName(rawName)
  const units = await siteUnits(siteId)
  const existing = units.find((u) => sameName(u.name, name))
  if (existing) return { unit: existing, created: false }
  const unit: Unit = {
    id: crypto.randomUUID(),
    site_id: siteId,
    name,
    status: '진행중',
    sort_order: Math.max(-1, ...units.map((u) => u.sort_order)) + 1,
    created_at: new Date().toISOString(),
  }
  await insertRows('units', [unit])
  return { unit, created: true }
}

function newRow(site: Site, unit: Unit, profile: Profile, item: DraftItem, order: number): Measurement {
  // 한 번에 저장한 창문들의 순서가 유지되도록 1ms씩 띄운다
  const now = new Date(Date.now() + order).toISOString()
  return {
    ...item,
    location: item.location.trim(),
    id: crypto.randomUUID(),
    site_id: site.id,
    unit_id: unit.id,
    measurer_id: profile.id,
    measurer_name: profile.name,
    is_verified: true,
    submission_round: null,
    diff_status: 'new',
    prev_snapshot: null,
    raw_voice_text: '',
    created_at: now,
    updated_at: now,
  }
}

async function attachPhotos(site: Site, unit: Unit, row: Measurement, blobs: Blob[], profile: Profile): Promise<void> {
  if (!blobs.length) return
  const before = await localDb().photos.where('measurement_id').equals(row.id).count()
  await addPhotos(
    blobs.map((blob, i) => ({
      blob,
      photo: newPhoto({
        site_id: site.id,
        unit_id: unit.id,
        measurement_id: row.id,
        file_name: photoFileName(site.site_name, unit.name, row.location, before + i + 1),
        uploaded_by: profile.id,
      }),
    })),
  )
}

export async function addUnitPhoto(site: Site, unit: Unit, blob: Blob, no: number, profile: Profile): Promise<void> {
  const photo = newPhoto({
    site_id: site.id,
    unit_id: unit.id,
    measurement_id: null,
    file_name: photoFileName(site.site_name, unit.name, '세대전체', no),
    uploaded_by: profile.id,
  })
  await addPhotos([{ photo, blob }])
}

export async function addItems(
  site: Site,
  unitName: string,
  items: DraftItem[],
  profile: Profile,
  extra: { rawText?: string; photos?: Blob[] } = {},
): Promise<Unit> {
  const { unit } = await ensureUnit(site.id, unitName)
  const rows = items.map((item, i) => ({ ...newRow(site, unit, profile, item, i), raw_voice_text: extra.rawText ?? '' }))
  await insertRows('measurements', rows)
  await attachPhotos(site, unit, rows[0], extra.photos ?? [], profile)
  showUndo(rows.length === 1 ? `${unit.name} '${rows[0].location}' 저장됨` : `${unit.name}에 ${rows.length}건 저장됨`, () =>
    deleteMeasurements(rows.map((r) => r.id)),
  )
  return unit
}

export async function copyUnit(site: Site, source: Measurement[], targetName: string, profile: Profile): Promise<Unit> {
  const { unit } = await ensureUnit(site.id, targetName)
  const rows = source.map((m, i) => {
    const { location, width_l, height_h, quantity, options, pis, rope, remarks } = m
    const item = { location, width_l, height_h, quantity, options, pis, rope, remarks }
    return { ...newRow(site, unit, profile, item, i), is_verified: false }
  })
  await insertRows('measurements', rows)
  showUndo(`'${unit.name}'로 ${rows.length}개 항목 복사됨`, () => deleteMeasurements(rows.map((r) => r.id)))
  return unit
}

const EDITABLE = ['location', 'width_l', 'height_h', 'quantity', 'options', 'pis', 'rope', 'remarks'] as const

/** 바뀐 컬럼만 보내서, 같은 행을 다른 사람이 동시에 고쳐도 서로 다른 항목은 덮어쓰지 않는다 */
export async function updateItem(site: Site, unit: Unit, prev: Measurement, item: DraftItem, photos: Blob[], profile: Profile) {
  const patch: Partial<Measurement> = {}
  for (const key of EDITABLE) {
    if (JSON.stringify(prev[key]) !== JSON.stringify(item[key])) Object.assign(patch, { [key]: item[key] })
  }
  const changed = Object.keys(patch).length > 0
  if (changed || !prev.is_verified) {
    patch.is_verified = true
    patch.updated_at = new Date().toISOString()
    if (changed && prev.diff_status !== 'new') {
      patch.diff_status = 'modified'
      if (!prev.prev_snapshot) {
        const { width_l, height_h, quantity, remarks } = prev
        patch.prev_snapshot = { width_l, height_h, quantity, remarks }
      }
    }
    await patchRow('measurements', prev.id, patch)
    const before = Object.fromEntries(Object.keys(patch).map((k) => [k, prev[k as keyof Measurement]])) as Partial<Measurement>
    showUndo(`${unit.name} '${item.location}' 저장됨`, () => patchRow('measurements', prev.id, before))
  }
  await attachPhotos(site, unit, prev, photos, profile)
}

export async function removeItem(row: Measurement): Promise<void> {
  const photos: Photo[] = await localDb().photos.where('measurement_id').equals(row.id).toArray()
  await deleteMeasurements([row.id])
  showUndo(`'${row.location}' 항목이 삭제되었습니다.`, async () => {
    await insertRows('measurements', [row])
    await insertRows('photos', photos)
  })
}
