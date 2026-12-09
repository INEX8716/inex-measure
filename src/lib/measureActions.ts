import { addPhotos, deleteMeasurements, deleteUnitRows, insertRows, localDb, patchRow } from './offlineDb.ts'
import { newPhoto, photoFileName, resizePhoto, safeNamePart } from './photo.ts'
import { normalizeName, sameName } from './siteModel.ts'
import { syncNow } from './sync.ts'
import { dismissUndo, showUndo } from './toast.ts'
import { classifyUpload, fileExt, isImageName, mimeOf } from '../utils/attachments.ts'
import { nextLocation } from '../utils/unitFilter.ts'
import { newNamesOnly } from '../utils/unitNames.ts'
import type { DraftItem, Measurement, Photo, ScreenOptions, Site, Unit } from '../types/measure.ts'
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
  const [unit] = newUnits(siteId, [name], nextSortOrder(units))
  await insertRows('units', [unit])
  return { unit, created: true }
}

const nextSortOrder = (units: Unit[]) => Math.max(-1, ...units.map((u) => u.sort_order)) + 1

export function newUnits(siteId: string, names: string[], firstOrder = 0): Unit[] {
  const created_at = new Date().toISOString()
  return names.map((name, i) => ({ id: crypto.randomUUID(), site_id: siteId, name, status: '진행중', sort_order: firstOrder + i, created_at }))
}

/** 이미 있는 호수는 건너뛰고 추가한 세대 수를 돌려준다 */
export async function addUnits(siteId: string, names: string[]): Promise<number> {
  const units = await siteUnits(siteId)
  const added = newNamesOnly(names, units.map((u) => u.name))
  if (added.length) await insertRows('units', newUnits(siteId, added, nextSortOrder(units)))
  return added.length
}

/** 실측·사진은 호수 id에 연결되어 있어 이름만 바뀐다. ZIP에 쓰이는 사진 파일명은 새 이름으로 맞춘다. */
export async function renameUnit(unit: Unit, rawName: string): Promise<string> {
  const name = normalizeName(rawName)
  if (!name) throw new Error('호수명을 입력해 주세요.')
  const units = await siteUnits(unit.site_id)
  if (units.some((u) => u.id !== unit.id && sameName(u.name, name))) throw new Error(`'${name}'는 이미 등록된 호수입니다.`)
  if (name === unit.name) return name
  // 중복으로 거부된 이전 이름 변경이 큐에 남아 새 변경을 막지 않게 한다
  await localDb().syncQueue.where('rowId').equals(unit.id).and((e) => e.kind === 'patch' && 'name' in e.payload).delete()
  await patchRow('units', unit.id, { name })
  for (const photo of await localDb().photos.where('unit_id').equals(unit.id).toArray()) {
    const file_name = photo.file_name.replace(`_${safeNamePart(unit.name)}_`, () => `_${safeNamePart(name)}_`)
    if (file_name !== photo.file_name) await patchRow('photos', photo.id, { file_name })
  }
  return name
}

const REFRESH_WAIT_MS = 3000

/** 확인을 받고 호수를 삭제한다. 취소하면 false. */
export async function confirmDeleteUnit(unit: Unit): Promise<boolean> {
  // 다른 실측자가 방금 넣은 항목까지 건수에 보이도록 서버 최신값을 먼저 받는다 (신호가 약하면 기다리지 않음)
  await Promise.race([syncNow('full'), new Promise((resolve) => setTimeout(resolve, REFRESH_WAIT_MS))])
  const db = localDb()
  const units = await siteUnits(unit.site_id)
  const current = units.find((u) => u.id === unit.id)
  if (!current) throw new Error('이미 삭제되었거나 변경된 호수입니다.')
  if (units.length <= 1) throw new Error('최소 1개 이상의 호수가 필요합니다.')
  const rows = await db.measurements.where('unit_id').equals(unit.id).count()
  const photos = await db.photos.where('unit_id').equals(unit.id).count()
  const message = rows
    ? `${current.name}의 실측 항목 ${rows}건과 사진·첨부파일이 모두 삭제됩니다. 삭제하시겠습니까?`
    : photos
      ? `${current.name}의 첨부파일 ${photos}개가 함께 삭제됩니다. 삭제하시겠습니까?`
      : `${current.name}를 삭제하시겠습니까?`
  if (!confirm(message)) return false
  dismissUndo() // 지운 호수의 항목을 되살리는 되돌리기가 남지 않게 한다
  await deleteUnitRows(current)
  return true
}

/** 수기 추가 창의 첫 값. 이 호수에 아직 없는 위치를 미리 골라 둔다. */
export function blankItem(options: ScreenOptions, usedLocations: string[]): DraftItem {
  return { location: nextLocation(usedLocations), width_l: 0, height_h: 0, quantity: 1, options, pis: '', rope: '', remarks: '' }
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
      photo: newPhoto(
        {
          site_id: site.id,
          unit_id: unit.id,
          measurement_id: row.id,
          file_name: photoFileName(site.site_name, unit.name, row.location, before + i + 1),
        },
        profile,
      ),
    })),
  )
}

export async function addUnitPhoto(site: Site, unit: Unit, blob: Blob, no: number, profile: Profile): Promise<void> {
  const file_name = photoFileName(site.site_name, unit.name, '세대전체', no)
  const photo = newPhoto({ site_id: site.id, unit_id: unit.id, measurement_id: null, file_name }, profile)
  await addPhotos([{ photo, blob }])
}

/** 사진·문서 여러 개를 첨부한다. 올릴 수 없는 파일은 errors로 돌려주고 나머지는 계속 올린다. */
export async function addFiles(site: Site, unit: Unit | null, files: File[], profile: Profile): Promise<{ added: number; errors: unknown[] }> {
  let added = 0
  const errors: unknown[] = []
  for (const file of files) {
    try {
      const image = classifyUpload(file) === 'image'
      const cleanName = file.name.replace(/[\\/:*?"<>|]/g, '_')
      if (image && unit) {
        const saved = await localDb().photos.where('unit_id').equals(unit.id).toArray()
        const no = saved.filter((p) => !p.measurement_id && isImageName(p.file_name)).length + 1
        await addUnitPhoto(site, unit, await resizePhoto(file), no, profile)
      } else {
        // 휴대폰에서 고른 파일은 나중에 접근이 끊길 수 있어 내용을 바로 읽어 둔다
        const blob = image ? await resizePhoto(file) : new Blob([await file.arrayBuffer()], { type: mimeOf(file.name) })
        const file_name = image ? cleanName.replace(/\.[^.]*$/, '') + '.jpg' : cleanName
        const fields = { site_id: site.id, unit_id: unit?.id ?? null, measurement_id: null, file_name }
        await addPhotos([{ photo: newPhoto(fields, profile, fileExt(file_name)), blob }])
      }
      added += 1
    } catch (error) {
      errors.push(error)
    }
  }
  return { added, errors }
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
    // 이미 전송한 행이면 다시 전송하기 전에도 사무실 화면에 바로 '수정'으로 보이게 한다 (전송 때 서버가 다시 계산)
    if (changed && prev.submission_round) {
      patch.diff_status = 'modified'
      const { location, width_l, height_h, quantity, options, pis, rope, remarks } = prev
      patch.prev_snapshot = prev.submitted_snapshot ?? prev.prev_snapshot ?? { location, width_l, height_h, quantity, options, pis, rope, remarks }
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
