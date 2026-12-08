import { useEffect, useState } from 'react'
import { localDb } from './offlineDb.ts'
import { sb } from './supabase.ts'
import { PHOTO_BUCKET } from './sync.ts'
import type { Photo } from '../types/measure.ts'
import type { Profile } from '../types/profile.ts'

const MAX_SIDE = 1600

export function loadImage(blob: Blob): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob)
    const img = new Image()
    img.onload = () => {
      URL.revokeObjectURL(url)
      resolve(img)
    }
    img.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('사진을 읽을 수 없습니다.'))
    }
    img.src = url
  })
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('사진 변환에 실패했습니다.'))), 'image/jpeg', quality),
  )
}

/** 긴 변 1,600px JPEG(0.8)로 줄인다 */
export async function resizePhoto(file: Blob): Promise<Blob> {
  const img = await loadImage(file)
  const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(img.naturalWidth * scale)
  canvas.height = Math.round(img.naturalHeight * scale)
  canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height)
  return canvasToJpeg(canvas, 0.8)
}

/** 로컬에 최신 사진이 있으면 그대로, 없으면 Storage에서 받아 로컬에 보관한다 */
export async function getPhotoBlob(photo: Photo): Promise<Blob> {
  const db = localDb()
  const cached = await db.photoBlobs.get(photo.id)
  if (cached && Date.parse(cached.version) >= Date.parse(photo.updated_at)) return cached.blob
  const { data, error } = await sb().storage.from(PHOTO_BUCKET).download(photo.storage_path)
  if (error) {
    if (cached) return cached.blob
    throw new Error('사진을 내려받지 못했습니다.')
  }
  await db.photoBlobs.put({ id: photo.id, blob: data, version: photo.updated_at })
  return data
}

export function useBlobUrl(blob: Blob | null): string | null {
  const [url, setUrl] = useState<string | null>(null)
  useEffect(() => {
    if (!blob) return
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => {
      URL.revokeObjectURL(next)
      setUrl(null)
    }
  }, [blob])
  return url
}

export function usePhotoUrl(photo: Photo): string | null {
  const [blob, setBlob] = useState<Blob | null>(null)
  useEffect(() => {
    let active = true
    getPhotoBlob(photo).then(
      (b) => active && setBlob(b),
      () => {},
    )
    return () => {
      active = false
    }
    // 행 객체는 매번 새로 만들어지므로 id와 버전으로만 다시 불러온다
    // oxlint-disable-next-line react/exhaustive-deps
  }, [photo.id, photo.updated_at])
  return useBlobUrl(blob)
}

type NewPhoto = Pick<Photo, 'site_id' | 'unit_id' | 'measurement_id' | 'file_name'>

export function newPhoto(fields: NewPhoto, uploader: Profile, ext = 'jpg'): Photo {
  const id = crypto.randomUUID()
  const now = new Date().toISOString()
  return {
    id,
    ...fields,
    storage_path: `${fields.site_id}/${id}.${ext}`,
    uploaded_by: uploader.id,
    uploader_name: uploader.name,
    uploader_role: uploader.role,
    created_at: now,
    updated_at: now,
  }
}

export const safeNamePart = (s: string) => s.replace(/\s+/g, '').replace(/[\\/:*?"<>|]/g, '_')

export function photoFileName(siteName: string, unitName: string, tag: string, no: number): string {
  return safeNamePart(`${siteName}_${unitName}_${tag}_${no}.jpg`)
}
