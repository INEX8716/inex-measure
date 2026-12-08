import { Paperclip } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { addFiles } from '../lib/measureActions.ts'
import { toast, toastError } from '../lib/toast.ts'
import type { Site, Unit } from '../types/measure.ts'
import type { Profile } from '../types/profile.ts'
import { ATTACHMENT_ACCEPT } from '../utils/attachments.ts'

type Props = { site: Site; unit: Unit | null; profile: Profile; className: string; children: ReactNode }

/** 사진·PDF·엑셀·문서 첨부. unit이 없으면 현장 공용 파일이 된다. */
export function FileInputButton({ site, unit, profile, className, children }: Props) {
  const [busy, setBusy] = useState(false)

  async function upload(files: File[]) {
    if (!files.length) return
    setBusy(true)
    const { added, errors } = await addFiles(site, unit, files, profile)
    for (const error of errors) toastError(error)
    if (added) toast(`파일 ${added}개를 첨부했습니다.`, 'success')
    setBusy(false)
  }

  return (
    <label className={`flex cursor-pointer items-center justify-center gap-1 ${busy ? 'pointer-events-none opacity-60' : ''} ${className}`}>
      <Paperclip className="h-3.5 w-3.5" /> {busy ? '첨부 중...' : children}
      <input
        type="file"
        multiple
        accept={ATTACHMENT_ACCEPT}
        disabled={busy}
        className="sr-only"
        onChange={(e) => {
          const files = [...(e.target.files ?? [])]
          e.target.value = ''
          void upload(files)
        }}
      />
    </label>
  )
}
