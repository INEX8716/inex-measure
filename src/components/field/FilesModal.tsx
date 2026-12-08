import { sharedFiles, unitDocs, type SiteBundle, type UnitBundle } from '../../lib/siteModel.ts'
import type { Profile } from '../../types/profile.ts'
import type { Photo } from '../../types/measure.ts'
import { MAX_FILE_MB } from '../../utils/attachments.ts'
import { AttachmentCard } from '../AttachmentCard.tsx'
import { FileInputButton } from '../FileInputButton.tsx'
import { Modal } from '../Modal.tsx'

type Props = { bundle: SiteBundle; unit: UnitBundle | null; profile: Profile; onClose: () => void }

/** 현장 앱: 사무실이 공유한 파일과 이 호수의 문서를 보고 올린다 */
export function FilesModal({ bundle, unit, profile, onClose }: Props) {
  const { site } = bundle
  const sections: [string, Photo[]][] = [['현장 공용 파일', sharedFiles(bundle)]]
  if (unit) sections.push([`${unit.name} 문서`, unitDocs(unit)])

  return (
    <Modal title="첨부파일" onClose={onClose}>
      {site.locked ? null : (
        <>
          <FileInputButton
            site={site}
            unit={unit}
            profile={profile}
            className="min-h-[46px] rounded-xl bg-indigo-600 text-xs font-extrabold text-white"
          >
            {unit ? `${unit.name}에 파일 첨부` : '현장에 파일 첨부'}
          </FileInputButton>
          <p className="text-[11px] text-slate-500">
            사진, PDF, 엑셀, 한글, 워드 파일을 올릴 수 있습니다. (파일당 최대 {MAX_FILE_MB}MB{unit ? ' · 사진은 세대사진에 표시' : ''})
          </p>
        </>
      )}
      {sections.map(([title, files]) => (
        <section key={title} className="space-y-2">
          <h4 className="text-xs font-extrabold text-slate-800">
            {title} ({files.length})
          </h4>
          {files.length ? (
            <div className="grid grid-cols-2 gap-2">
              {files.map((p) => (
                // 사무실이 공유한 파일을 현장에서 실수로 지우지 않게, 공용 파일은 올린 사람만 고칠 수 있다
                <AttachmentCard key={p.id} photo={p} tag={title} editable={!site.locked && (!!p.unit_id || p.uploaded_by === profile.id)} />
              ))}
            </div>
          ) : (
            <p className="text-xs font-semibold text-slate-400">파일이 없습니다.</p>
          )}
        </section>
      ))}
    </Modal>
  )
}
