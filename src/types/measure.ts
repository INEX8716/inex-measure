export type ScreenOptions = {
  capColor: string
  frameColor: string
  capType: string
  installPos: string
  handleType: string
  lockType: string
  openDir: string
  oldNew: string
  frameSide: string
}
export type ChoiceKey = Exclude<keyof ScreenOptions, 'frameColor'>

export type SiteStatus = '작성중' | '접수대기' | '수정허용' | '접수완료'
export type UnitStatus = '진행중' | '실측완료' | '부재중'

export type Site = {
  id: string
  site_name: string
  builder: string
  address: string
  installer_name: string
  install_date: string | null
  manager_name: string
  client_name: string
  ship_date: string
  ship_method: string
  origin_type: '사무실배포' | '임시등록' | '현장등록(승인)'
  status: SiteStatus
  locked: boolean
  submission_round: number
  last_submitted_at: string | null
  office_memo: string
  deduction_l: number
  deduction_h: number
  default_options: ScreenOptions
  /** 값이 있으면 휴지통에 있는 현장 */
  deleted_at?: string | null
  /** 담당 실측자. 실측자는 여기에 있는 현장만 볼 수 있다 */
  assignee_ids?: string[]
  created_by: string | null
  created_at: string
  updated_at: string
}

export type Unit = {
  id: string
  site_id: string
  name: string
  status: UnitStatus
  sort_order: number
  created_at: string
}

/** 이전 버전이 남긴 값에는 위치·옵션·피스·로프가 없다 */
export type Snapshot = { width_l: number; height_h: number; quantity: number; remarks: string } & Partial<
  Pick<Measurement, 'location' | 'options' | 'pis' | 'rope'>
>

export type Measurement = {
  id: string
  site_id: string
  unit_id: string
  location: string
  width_l: number
  height_h: number
  quantity: number
  options: ScreenOptions
  pis: string
  rope: string
  remarks: string
  measurer_id: string | null
  measurer_name: string
  is_verified: boolean
  submission_round: number | null
  diff_status: 'new' | 'modified' | 'unchanged'
  prev_snapshot: Snapshot | null
  /** 마지막으로 사무실에 전송한 값 (서버가 기록) */
  submitted_snapshot?: Snapshot | null
  raw_voice_text: string
  created_at: string
  updated_at: string
}

export type Photo = {
  id: string
  site_id: string
  /** 없으면 현장 공용 파일 */
  unit_id: string | null
  measurement_id: string | null
  storage_path: string
  file_name: string
  uploaded_by: string | null
  uploader_name?: string | null
  uploader_role?: string | null
  created_at: string
  updated_at: string
}

export type EditLog = {
  id: string
  unit_name: string
  location: string
  field_name: string
  old_value: string
  new_value: string
  editor_name: string
  created_at: string
}

export type Notification = {
  id: string
  site_id: string
  site_name: string
  measurer_name: string
  round: number
  message: string
  is_read: boolean
  created_at: string
}

/** 화면에서 편집 중인 실측 값 */
export type DraftItem = Pick<
  Measurement,
  'location' | 'width_l' | 'height_h' | 'quantity' | 'options' | 'pis' | 'rope' | 'remarks'
>

export const DEFAULT_OPTIONS: ScreenOptions = {
  capColor: 'B',
  frameColor: 'D8F3113',
  capType: '일체',
  installPos: '내부',
  handleType: '돌기',
  lockType: '무타공',
  openDir: '좌우',
  oldNew: '신',
  frameSide: '4면형',
}

export const OPT_CHOICES: Record<ChoiceKey, string[]> = {
  capColor: ['B', 'G', 'W', '기타'],
  capType: ['홀', '일반', '일체'],
  installPos: ['내부', '외부', '고정'],
  handleType: ['돌기', '스틱'],
  lockType: ['원터치', '버튼', '무타공'],
  openDir: ['상하', '좌우'],
  oldNew: ['구', '신'],
  frameSide: ['3면형', '4면형'],
}

export const OPT_LABELS: [ChoiceKey, string][] = [
  ['capColor', '캡색상'],
  ['capType', '캡타입'],
  ['installPos', '설치위치'],
  ['handleType', '손잡이'],
  ['lockType', '체결방식'],
  ['openDir', '개폐방향'],
  ['oldNew', '구/신'],
  ['frameSide', '3면/4면'],
]

export const SHIP_METHODS = ['1.화물', '2.택배', '3.용차', '4.방문']
export const UNIT_STATUSES: UnitStatus[] = ['진행중', '실측완료', '부재중']
export const RECENT_FRAME_COLORS = ['D8F3113', 'D6F3182', 'W1001', 'B9005', 'S2040']
export const QUICK_REMARKS = ['라벨지부착X', '레일바 하부 사이즈라벨지 부착요망', '실리콘 단차 주의', '하부 레일 간섭']
export const LIMIT_L = { min: 300, max: 2500 }
export const LIMIT_H = { min: 300, max: 2600 }

/** 3면형은 원터치, 4면형은 버튼이 짝이므로 면 변경 시 체결방식을 맞춘다 */
export function withOption(options: ScreenOptions, key: ChoiceKey, value: string): ScreenOptions {
  const next = { ...options, [key]: value }
  if (key === 'frameSide') {
    if (value === '3면형' && next.lockType === '버튼') next.lockType = '원터치'
    if (value === '4면형' && next.lockType === '원터치') next.lockType = '버튼'
  }
  return next
}
