# INEX 현장실측 — Claude Code 작업 규칙

## 프로젝트
- 인익스 방충망 현장 실측·사무실 접수 PWA. 버전은 package.json의 version.
- 구성: React 19 + TypeScript + Vite 8 + Tailwind 4, vite-plugin-pwa, Dexie(오프라인 저장),
  Supabase(DB·인증·Edge Functions), ExcelJS·JSZip, lucide-react
- 역할: SUPER_ADMIN(관리자) / OFFICE(사무실) / FIELD(현장) — src/types/profile.ts, src/lib/routes.ts
- 답변과 화면 문구는 한국어.

## 역할 분담
| 담당 | 범위 |
|---|---|
| Claude Code | 설계, 데이터 구조, src/lib·src/utils·src/auth·src/types, supabase(마이그레이션·함수·권한), 동기화, 음성 해석, 엑셀, 테스트, 검토, 커밋, 버전 |
| Antigravity(agy) | 화면: src/screens, src/components, src/index.css, src/App.css, public 아이콘 |

- 화면 배치·스타일·디자인 요청은 직접 고치지 않고 agy에 위임한다.
- 화면에 새 데이터나 함수가 필요하면 Claude Code가 로직을 먼저 만들고, 화면 연결만 agy에 맡긴다.

## agy 위임 절차
1. 위임 전 `git status` 확인. 바뀐 파일이 있으면 먼저 커밋한다 ("wip: agy 위임 전 저장").
2. 지시서를 `.agent/tasks/<YYYYMMDD>-<짧은이름>.md`로 쓴다. 반드시 넣을 것:
   목적, 대상 화면·파일, 바꿀 것, 바꾸지 말 것, 완료 기준, 보고서 경로.
3. 프로젝트 최상위에서 실행한다:
   `agy -p "Read .agent/tasks/<파일>.md and follow it. Follow .agent/rules." --mode accept-edits`
   - `--dangerously-skip-permissions`는 절대 쓰지 않는다.
4. 검토한다. agy 출력이 비어 있을 수 있으므로 출력에 의존하지 않는다.
   - `.agent/reports/<같은이름>.md` 보고서 확인
   - `git diff --stat`, `git diff`로 실제 변경 확인
   - 허용 범위 밖 파일(로직·supabase·tests·설정)이 바뀌었으면 되돌리고 원인을 기록한다
   - `npm run build`, `npm run lint`, `npm test` 통과 확인
5. 통과하면 커밋하고(한글 메시지, 기존 커밋 형식), 사용자에게
   바뀐 화면, 바뀐 파일, 검증 결과, 남은 문제를 짧게 보고한다.
6. 실패하면 수정 지시서로 한 번 더 위임하고, 두 번째도 안 되면 사용자에게 보고한다.

## 공통 규칙
- .env.local 등 키·비밀 값은 읽거나 출력하지 않는다. service role 키는 Edge Function에서만 쓴다.
- DB 변경은 supabase/migrations에 새 파일로 추가하고, 기존 마이그레이션은 고치지 않는다.
- 배포(supabase db push, functions deploy, 웹 호스팅 반영)는 사용자 확인 후에만 한다.
- 오프라인 우선 구조를 지킨다: 입력은 Dexie에 먼저 저장하고 sync로 전송한다.
- 실측 중 자동 새로고침 금지: vite.config.ts의 registerType: 'prompt'를 유지한다.
- src/utils 로직을 바꾸면 tests/*.test.ts에 테스트를 추가하거나 고친다.
- 사용자에게 보이는 변경이 있으면 package.json의 version을 올린다.
- 설계 문서는 docs/에 두고, 구조가 바뀌면 함께 고친다.
