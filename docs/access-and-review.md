# 권한 · 전송 · 입력 보존 구조 (v1.6.0)

DB 변경: `supabase/migrations/20261209120000_assignment_review.sql`. **새 앱을 배포하기 전에 먼저 적용한다.**
manage-users 함수 변경은 정식 배포 때 함께 배포한다(아래 5).
(새 앱은 `sites.assignee_ids`, `profiles.must_change_password`, `office_update_measurement`를 쓴다.)

## 1. 현장 담당자 (담당자만 접근)
- `sites.assignee_ids uuid[]` — 담당 실측자. 사무실·관리자는 모든 현장을 본다.
- 실측자(FIELD)는 담당 현장만 조회·수정·전송할 수 있다 (`sites_select`, `is_my_site`, `can_write_site`, `submit_site`).
- 실측자가 만든 임시현장은 서버 트리거(`guard_field_site`)가 만든 사람을 담당자로 넣는다.
- 실측자는 API로도 담당자·승인·잠금·공제·메모 등 사무실 항목을 바꿀 수 없다(같은 트리거가 원래 값으로 되돌림).
- 실측자는 본인 프로필만 조회한다(다른 직원 연락처 비공개).
- 마이그레이션 적용 시 기존 현장은 그 시점의 활성 실측자 전원을 담당자로 채운다. 사무실이 현장별로 정리한다.
- 담당에서 빠진 실측자의 기기: 그 현장은 목록에서 사라지지만, 아직 보내지 못한 입력이 있으면 보낼 때까지 기기에 남는다
  (`sync.ts`의 `pull`). 서버는 거부하므로 동기화 목록에 오류로 남고, 다시 지정되면 자동으로 전송된다.

## 2. 재전송 변경 표시
- `measurements.submitted_snapshot` — 마지막으로 전송(또는 사무실이 접수완료)한 값: 위치·L·H·수량·옵션·피스·로프·비고.
- `submit_site`가 행마다 비교한다: 기준값 없음 → 신규, 다름 → 수정(`prev_snapshot`에 이전 값), 같음 → 변경 없음.
  잠금 해제를 거치지 않아도 동작한다. 알림 문구에 신규·수정·미검토 건수가 들어간다.
- 사무실이 고친 값은 기준값에도 반영되어 다음 전송 때 '현장이 수정함'으로 잘못 표시되지 않는다.
- 현장에서 전송된 행을 고치면 재전송 전에도 사무실 화면에 '수정'으로 보인다(앱이 임시로 표시, 전송 때 서버가 다시 계산).

## 3. 이력
- 사무실 수정: `office_update_measurement(id, patch)` — 위치·치수·수량·옵션·피스·로프·비고·검토 여부. 항목마다 `edit_logs`.
  이전 앱이 쓰는 `office_edit_measurement`는 이 함수로 넘긴다.
- 전송된 행 삭제(현장·사무실 모두): 트리거가 '행 삭제' 이력을 남긴다. 현장째 영구 삭제할 때는 남기지 않는다.
- 공제 L·H 변경: 트리거가 '현장 전체 / 공제' 이력을 남긴다.

## 4. 미검토 · 엑셀
- 호수 복사로 만든 행은 `is_verified=false`. 사무실 상세 화면·엑셀(집계표 주황 행, 상세 시트 '검토' 열)에 표시된다.
- 엑셀은 받기 전에 서버 최신값을 받는다(`pullLatest`). 실패하면 기기에 저장된 값으로 받을지 묻는다.
  미검토·미전송 행이 있으면 다시 묻는다. 접수완료(잠금) 때도 미검토 건수를 알린다.

## 5. 비밀번호
- **지금은 테스트 기간이라 꺼 둠**: `src/utils/password.ts`의 `PASSWORD_POLICY_ON = false`.
  새 계정·초기화 비밀번호는 123456, 6자 이상이면 통과, 변경 요구 없음. manage-users 함수는 이전 버전을 그대로 둔다.
- 켜면: 관리자가 계정을 만들거나 초기화할 때 임시 비밀번호(10자)를 만들어 한 번 보여 준다.
  기준은 8자 이상, 흔한 값·같은 글자 반복·아이디 포함 금지 (앱과 manage-users 함수 동일).
- `profiles.must_change_password` — true면 로그인·앱 시작 때 비밀번호 변경 창을 띄운다.
  새 manage-users 함수는 새 계정·초기화된 계정에 true를 넣는다.
  앱을 켜거나 로그인할 때 비밀번호 변경 창을 띄운다. 실측 도중에 바뀐 값은 다음에 앱을 켤 때 묻는다(입력 보호).
- 본인 비밀번호 변경: 상단 열쇠 버튼. 현재 비밀번호 확인 후 변경.

### 정식 배포 때 할 일
1. `PASSWORD_POLICY_ON = true`로 바꾸고 버전을 올려 앱을 배포한다.
2. manage-users 함수를 배포한다 (`supabase functions deploy manage-users`).
3. Supabase SQL Editor에서 아직 123456을 쓰는 계정에 변경을 요구한다:
   ```sql
   update public.profiles p set must_change_password = true
   from auth.users u where u.id = p.id and u.encrypted_password = extensions.crypt('123456', u.encrypted_password);
   ```

## 6. 입력 보존
- 입력 창의 내용은 바뀔 때마다 기기(Dexie `drafts` 테이블)에 임시 저장한다(`src/lib/drafts.ts`). 앱이 꺼지거나,
  카메라 실행 중 휴대폰이 앱을 닫거나, 뒤로가기·잠금으로 창이 닫혀도 현장 화면에서 '이어서 입력'할 수 있다.
  임시 저장은 서버로 보내지 않는다. 저장하거나 버리면 지워진다.
- 창이 열려 있을 때 휴대폰 뒤로가기는 화면을 옮기지 않고 맨 위 창만 닫는다(`src/utils/backStack.ts`).
