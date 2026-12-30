# OMT 코칭 웹앱

회원은 주소와 회원 코드만으로 들어오고(Claude 로그인 없음), 트레이너는 이메일로 로그인합니다.
Claude 아티팩트 '투약 스케줄 캘린더 v2'를 Supabase 저장소로 옮긴 버전입니다.

## 파일
- index.html, diet.html: 앱 화면 (v2와 같은 코드)
- omt-cloud.js: 저장·로그인·사진을 Supabase에 연결
- consent-text.js: 개인정보 동의 문구, 처리방침, 켜기 스위치(on)
- consent.js, consent.css, privacy.html: 동의 화면과 처리방침 페이지
- consent.sql: 동의 기록 저장용 SQL (setup.sql 다음에 한 번 실행)
- member-delete.js: 회원 기록·사진 전체 삭제 창
- config.js: Supabase 주소와 anon 키
- setup.sql: Supabase SQL Editor에 한 번 실행
- lib/supabase.js: supabase-js 2.120.0
- achievements.js, achievements.css: 회원 업적 탭과 달성 알림, 트레이너의 대회 일정 창. 업적 이름·조건은 achievements.js 위쪽 DEF 목록에서 고침
- manifest.json, sw.js, icon-*.png: 홈 화면 설치용

## 설정 순서
1. Supabase 프로젝트 생성, Authentication에서 Anonymous sign-ins 켜기, Email의 Confirm email 끄기
2. SQL Editor에서 setup.sql 실행
3. config.js에 Project URL과 anon key 입력
4. GitHub 저장소에 올리고 Settings → Pages에서 main 브랜치 / root 배포
5. 앱 주소에서 '트레이너 화면 열기' → 처음 가입 (첫 계정만 트레이너)

AI 기능(자연어 입력, 카톡 문구, 운동 평가, 식단 AI)은 Claude 밖에서는 동작하지 않아 숨겨져 있습니다.

## AI칸 (트레이너 전용)
- 스케쥴 화면의 AI칸은 Supabase 함수 `bms-ai`(코드: `supabase/functions/bms-ai/index.ts`)를 거쳐 Claude(claude-opus-5-6)를 부릅니다.
- 설정: Supabase → Edge Functions → Secrets에 `ANTHROPIC_API_KEY` 추가 → 새 함수 `bms-ai`를 에디터로 만들고 위 코드를 붙여넣어 Deploy → 함수 설정에서 "Verify JWT" 끄기(함수가 직접 트레이너인지 확인함).
- API 키는 코드·저장소·채팅에 절대 넣지 않습니다.
