# INEX 현장실측 — UI 작업 규칙 (Antigravity)

## 역할
- 이 프로젝트에서 너는 화면(UI)만 담당한다. 설계·로직·검토는 Claude Code가 맡는다.
- 지시는 .agent/tasks/의 지시서로 받는다. 지시서에 적힌 화면만 고친다.

## 고칠 수 있는 파일
- src/screens/**, src/components/**, src/index.css, src/App.css, public/ 아이콘

## 고치면 안 되는 파일 (읽기만)
- src/lib/**, src/utils/**, src/auth/**, src/types/**, supabase/**, tests/**,
  vite.config.ts, package.json, package-lock.json, tsconfig*.json, .env*, CLAUDE.md
- 화면에 새 데이터나 함수가 필요하면 직접 만들지 말고 보고서에 "필요한 것"으로 적는다.
- 컴포넌트 이름, export, props 이름은 바꾸지 않는다. 다른 화면이 쓰고 있다.

## 하지 않는 일
- 패키지 설치, git 명령, 빌드·배포·DB 명령 실행
- 지시와 관련 없는 파일의 정리, 포맷 변경, 이름 변경
- 새 UI 라이브러리나 CSS 프레임워크 추가

## 디자인 기준 (현재 코드 기준)
- 스타일은 Tailwind 4 유틸리티만 쓴다. 아이콘은 lucide-react.
- 글꼴: Noto Sans KR. 제목·버튼은 font-extrabold를 쓰는 기존 톤을 유지한다.
- 색상
  - 상단 헤더 bg-slate-950, 기본 강조 indigo-600
  - 역할 색: 관리자 indigo-500, 사무실 emerald-500, 현장 sky-500
  - 바탕 slate-200, 카드 bg-white + border-slate-200 + rounded-xl/2xl
  - 경고·오류는 amber/red 계열, 완료는 emerald 계열
- 현장 화면 (FieldApp, FieldSite, components/field/*): 휴대폰 한 손·장갑 착용 기준
  - 버튼·터치 영역 최소 높이 44px
  - 새로 만들거나 고치는 글자는 12px 미만 금지, 본문은 14px(text-sm) 이상
  - 치수(L·H)와 수량은 화면에서 가장 크게 보여준다
  - 하단 입력 버튼이 항상 보이는 화면 높이 고정 구조(h-dvh)를 유지한다
- 사무실 화면 (OfficeBoard, OfficeSiteDetail, UserAdminScreen): PC 기준 표 중심.
  좁은 화면에서 표가 넘치면 가로 스크롤로 처리한다.
- 문구: 한국어, 짧게. 기존 용어를 그대로 쓴다(동·호수, 실측, 접수, 임시등록, 휴지통 등).
- 접근성: 버튼은 type="button", 아이콘만 있는 버튼에는 aria-label을 붙인다.

## 작업이 끝나면
- 지시서에 적힌 경로(.agent/reports/<같은이름>.md)에 보고서를 남긴다:
  1. 바꾼 파일 목록
  2. 화면에서 달라진 점
  3. 하지 못한 것, 확인이 필요한 것, 필요한 데이터·함수
