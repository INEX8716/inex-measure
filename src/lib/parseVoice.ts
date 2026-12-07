import { sb } from './supabase.ts'
import { OPT_CHOICES, type ChoiceKey, type DraftItem, type ScreenOptions } from '../types/measure.ts'
import { parseVoiceLocal, resolveUnit, type VoiceResult } from '../utils/voiceParser.ts'

const TEXT_TIMEOUT_MS = 10_000
const AUDIO_TIMEOUT_MS = 25_000

type AiItem = {
  location?: string
  widthL?: number
  heightH?: number
  quantity?: number
  pis?: string | null
  rope?: string | null
  remarks?: string | null
  options?: Partial<Record<keyof ScreenOptions, string | null>> | null
}
type AiResponse = { rawText?: string; dong?: string | null; ho?: string | null; items?: AiItem[] }

const int = (n: unknown, min: number) => Math.max(min, Math.round(Number(n) || 0))

function toDraft(item: AiItem, base: ScreenOptions): DraftItem {
  const options = { ...base }
  for (const [key, value] of Object.entries(item.options ?? {})) {
    if (!value) continue
    if (key === 'frameColor') options.frameColor = value.toUpperCase()
    else if (OPT_CHOICES[key as ChoiceKey]?.includes(value)) options[key as ChoiceKey] = value
  }
  return {
    location: item.location?.trim() || '창문',
    width_l: int(item.widthL, 0),
    height_h: int(item.heightH, 0),
    quantity: int(item.quantity, 1),
    options,
    pis: item.pis ?? '',
    rope: item.rope ?? '',
    remarks: item.remarks ?? '',
  }
}

const digits = (s: string | null | undefined) => s?.match(/\d+/)?.[0] ?? null

async function callAi(
  body: Record<string, unknown>,
  base: ScreenOptions,
  lastUnitName: string | null,
  timeoutMs: number,
): Promise<VoiceResult> {
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), timeoutMs)
  try {
    const { data, error } = await sb().functions.invoke<AiResponse>('parse-voice', {
      body: { ...body, defaultOptions: base, lastUnitName },
      signal: abort.signal,
    })
    if (error) throw error
    if (!data?.items?.length) throw new Error('인식된 창문이 없습니다.')
    return {
      rawText: data.rawText ?? String(body.text ?? ''),
      ...resolveUnit(digits(data.dong), digits(data.ho), lastUnitName),
      items: data.items.map((item) => toDraft(item, base)),
      source: 'ai',
    }
  } finally {
    clearTimeout(timer)
  }
}

/** 온라인이면 AI, 오프라인이거나 실패하면 즉시 로컬 파서 */
export async function parseText(text: string, base: ScreenOptions, lastUnitName: string | null): Promise<VoiceResult> {
  if (navigator.onLine) {
    try {
      return await callAi({ text }, base, lastUnitName, TEXT_TIMEOUT_MS)
    } catch (error) {
      console.warn('AI 분석 실패, 로컬 파서 사용', error)
    }
  }
  return parseVoiceLocal(text, base, lastUnitName)
}

/** 녹음은 로컬에서 글자로 바꿀 수 없으므로 실패하면 호출한 화면이 받아쓰기로 안내한다 */
export async function parseAudio(audio: Blob, base: ScreenOptions, lastUnitName: string | null): Promise<VoiceResult> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(audio)
  })
  return callAi(
    { audioBase64: dataUrl.slice(dataUrl.indexOf('base64,') + 7), mimeType: audio.type },
    base,
    lastUnitName,
    AUDIO_TIMEOUT_MS,
  )
}
