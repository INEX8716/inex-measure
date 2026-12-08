export const MAX_FILE_MB = 20
export const ATTACHMENT_ACCEPT = 'image/*,.pdf,.xlsx,.xls,.csv,.hwp,.hwpx,.doc,.docx'

/** 첨부를 허용하는 문서. 화면 주소로 열릴 때 실행될 수 있는 형식(html, svg 등)은 넣지 않는다. */
const DOCUMENTS: Record<string, { mime: string; tone: string }> = {
  pdf: { mime: 'application/pdf', tone: 'bg-rose-600' },
  xlsx: { mime: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', tone: 'bg-emerald-600' },
  xls: { mime: 'application/vnd.ms-excel', tone: 'bg-emerald-600' },
  csv: { mime: 'text/csv', tone: 'bg-emerald-600' },
  hwp: { mime: 'application/x-hwp', tone: 'bg-sky-600' },
  hwpx: { mime: 'application/hwp+zip', tone: 'bg-sky-600' },
  doc: { mime: 'application/msword', tone: 'bg-blue-700' },
  docx: { mime: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', tone: 'bg-blue-700' },
}

export const fileExt = (name: string) => name.match(/\.([^.]+)$/)?.[1].toLowerCase() ?? ''
/** 사진은 모두 JPEG로 줄여 저장하므로, 문서 확장자가 아니면 사진이다 */
export const isImageName = (name: string) => !(fileExt(name) in DOCUMENTS)
export const mimeOf = (name: string) => DOCUMENTS[fileExt(name)]?.mime ?? 'image/jpeg'
export const badgeOf = (name: string) => ({ label: fileExt(name).toUpperCase(), tone: DOCUMENTS[fileExt(name)]?.tone ?? 'bg-slate-600' })

/** 올릴 수 없는 파일이면 안내 문구를 throw */
export function classifyUpload(file: { name: string; type: string; size: number }): 'image' | 'document' {
  if (fileExt(file.name) in DOCUMENTS) {
    if (file.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`'${file.name}'은 ${MAX_FILE_MB}MB를 넘어 첨부할 수 없습니다.`)
    if (file.size === 0) throw new Error(`'${file.name}'은 빈 파일입니다.`)
    return 'document'
  }
  if (file.type.startsWith('image/')) return 'image'
  throw new Error(`'${file.name}'은 첨부할 수 없는 형식입니다. (사진, PDF, 엑셀, 한글, 워드만 가능)`)
}
