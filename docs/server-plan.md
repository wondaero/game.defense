# 서버(Supabase) 이전 계획서 — 새 세션이 이것만 보고 이어서 하기

> 작성 2026-12-21~22 (클라우드 세션 "디펜슬5"). 구현은 **아직 0%** (코드 변경 없음). 이 문서 + [handoff.md](handoff.md) 66번이 전부.
> 새 세션 시작 순서: ① CLAUDE.md 규칙 → ② handoff.md → ③ 이 문서 → ④ 아래 "0. 시작 전 사용자에게 받을 답" 을 사용자에게 확인 → 구현

---

## 0. 시작 전 사용자에게 받을 답 (3개 — 답 받기 전엔 구현 시작하지 말 것)

| # | 질문 | 내 추천 | 이유 |
|---|---|---|---|
| ① | 맵별 배치·그룹(`defense.save.v1` 의 placementsByMap · placementGroups)을 서버에 둘까, 기기에 둘까 | **서버** (계정 행에 같이, 또는 별도 칸) | 기기를 바꿔도 배치가 따라옴. 크기 작음 |
| ② | 개발자 도구(골드 주기 · 병사 편집 · 상태 저장/불러오기 · 모든 탄 열기 등) | **서버에선 관리자 계정만**(admin 표의 user id) · 지금 같은 브라우저 전용 모드는 `?local=1` 로 남김 | 일반 유저가 못 쓰게. 밸런스 시험은 `?local=1` 로 계속 |
| ②✔ | **확정 (2026-12-23 사용자):** 개발자 페이지는 서버를 만드는 순간 **사용자 본인 계정만** 쓰게 | — | 화면에서 숨기기 + 서버 함수에서도 본인 계정이 아니면 거절 (둘 다) |
| ②✔ 비밀번호 | **2026-12-23 사용자:** 내 계정에만 페이지가 보이고, 누르면 비밀번호 입력. 비밀번호는 서버에 숨김 | — | 사용자가 Supabase 비밀 값에 직접 넣음 · 확인은 서버가 하고 dev 요청마다 다시 확인. *임시*(내 추천, 확인 받을 것): 5번 틀리면 10분 잠금 · 앱을 닫을 때까지 유지 · 모든 데이터 초기화는 비밀번호 한 번 더 · 골드/티켓은 금액 직접 입력 · 지금의 숨은 코드는 없앰 |
| ③ | Edge Function 올리는 방법 | 사용자 PC 세션에서 `npx supabase login` → `npx supabase link --project-ref rwmlqwfkkufamfjgwapd` → `npx supabase functions deploy` (또는 Supabase MCP 를 defenslime 계정으로 연결) | 클라우드 세션은 supabase.co 가 네트워크에서 막히고, 붙어 있던 Supabase 도구는 **다른 계정**이었음 |

사용자가 "추천대로" 하면 위 추천으로 진행.

## 1. 이미 정해진 것 (사용자 확정 — 바꾸려면 먼저 물을 것)

- **프로젝트**: defenslime · 지역 서울(ap-northeast-2) · Free 플랜
  - URL `https://rwmlqwfkkufamfjgwapd.supabase.co`
  - publishable 키 `sb_publishable_Ya7Y4Lz0Pl58QdsobpbOhg_jKo5rSS2` (공개용 — 앱에 넣어도 됨)
  - **secret / service_role 키는 대화·앱·커밋에 절대 넣지 않음** (CLAUDE.md 금지). Edge Function 안에서는 Supabase 가 주는 환경 변수(`SUPABASE_SERVICE_ROLE_KEY` 등)로만 씀
  - 생성 때 설정: Data API 켬 · 새 테이블 자동 공개 **끔** · 새 테이블 RLS 자동 **켬**
- **한 번에 공개**: 로그인만 먼저 / 저장만 먼저 같은 반쪽 공개 안 함. 안에서는 단계별로 만들고 시험, 플레이어에겐 한 번에
- **로그인 필수 (게스트 없음)**: 구글 + 카카오 둘 다
- **로컬 기록 옮기기**: 로그인하는 순간 묻지 않고 localStorage 기록(`defense.account.v1` + 배치)을 서버로 옮기고 로컬 지움 + "이 기기의 기록을 계정으로 옮겼어요" 알림 1번
  - 조건(내 제안, 사용자 반대 없음): **서버 계정이 새 계정일 때만**. 이미 기록 있는 계정이면 옮기지 않고(덮어쓰기·합치기 안 함) 로컬도 지우지 않음
  - 시험 기간 전용. 정식 출시 때 이전 기능 끄고 한 번 초기화(조작된 로컬 기록이 올라올 수 있으니)
  - 서버에서 말이 안 되는 값(골드·병사 수 등 상한)은 거절하는 가벼운 검사
- **호스팅 순서**: 지금 Vercel 주소에서 서버+로그인 공개 → 시험자 기록이 서버로 → **그 뒤** Cloudflare Pages 로 이사(광고 붙이기 전. Vercel 무료 = 광고는 상업 사용이라 금지) → 몇 주 두 주소 같이 운영 + 옛 주소에 "새 주소로 이사" 안내(로컬 기록은 주소마다 따로라 늦게 온 시험자용, PWA 설치자는 새 주소로 다시 설치 안내). Cloudflare 계정은 사용자가 새로 만듦(무료, GitHub 연결)
- 이사 때 바꿀 것: Supabase Auth URL Configuration 에 새 주소 추가 · 카카오 "사이트 도메인" 추가. 구글·카카오 리디렉션 주소는 Supabase 콜백이라 안 바뀜

### 1-1. 순서 · 데이터 옮기기 주의 (2026-12-24 사용자: 도메인을 먼저)
- **(2026-12-24 사용자 지적으로 바꿈) 새 주소는 Vercel 을 거치지 않고 처음부터 Cloudflare Pages 에 연결.** 33줄 "호스팅 순서"보다 이쪽이 최신. Vercel(옛 주소)은 기록 옮기기용으로 그대로 두고, main 푸시 때 두 곳 모두 자동 배포. Pages 설정 = 브랜치 main · Build `npm run build` · Output `apps/web/dist` · Root 비움 · `NODE_VERSION=22`
- **순서: 도메인 구매 → Cloudflare Pages 연결 → 구글 → 카카오 → 공개.** 도메인 = **wondaero.app 구매 완료 (2026-12-24, Cloudflare)**, 게임 주소 후보 `defenslime.wondaero.app`
- **옛 vercel.app 주소를 새 주소로 자동 이동(redirect)시키지 말 것** — 기록은 주소마다 따로라 옛 주소가 열려야 읽어서 옮길 수 있음. 옛 주소도 Supabase Redirect URLs · 카카오 사이트 도메인에 같이 등록
- 구멍: 새 주소에서 먼저 로그인해 조금 하고 나서 옛 주소로 로그인하면, 위 "새 계정일 때만" 규칙 때문에 옛 기록이 안 옮겨짐. 추천안(확인 대기) = 서버와 기기에 기록이 둘 다 있으면 최고 탄 · 병사 수 · 골드를 나란히 보여 주고 고르게. 옮긴 뒤에도 기기 원본은 바로 지우지 않고 보관
- 공개 전 사용자 기록은 개발자 페이지 [JSON 파일로 저장]으로 백업

## 2. 사용자가 직접 할 일 (키가 오가서 AI 가 대신 못 함)

1. **구글**: Google Cloud Console → OAuth 동의 화면 → 사용자 인증 정보 → OAuth 클라이언트 ID(웹)
   - 승인된 리디렉션 URI: `https://rwmlqwfkkufamfjgwapd.supabase.co/auth/v1/callback`
   - Client ID · Secret → **Supabase 대시보드 → Authentication → Sign In / Providers → Google** 에 직접 입력 (AI 에게 보내지 말 것)
2. **카카오**: Kakao Developers → 앱 만들기 → 카카오 로그인 켜기 → Redirect URI 위와 같음 → 플랫폼(Web) 사이트 도메인에 게임 주소 · `http://localhost:5180`
   - REST API 키(=Client ID) · 보안 탭 Client Secret 생성·켜기 → Supabase Providers → **Kakao** 에 입력
   - ⚠️ 이메일 동의 항목은 비즈 앱 전환이 필요할 수 있음. Supabase 에 "이메일 없는 사용자 허용" 류 옵션이 있는지 확인(2026-12 기준 미확인). 막히면 구글만 먼저 켜고 카카오는 다음 날
3. **Supabase → Authentication → URL Configuration**: Site URL = 지금 Vercel 게임 주소, Redirect URLs 에 Vercel 주소 · `http://localhost:5180` (나중에 Cloudflare 주소 추가)
4. (③ 답에 따라) PC 에서 `npx supabase login` 해 두기

## 3. 설계 안 (새 세션이 구현 — 바꿔도 되지만 이유를 남길 것)

### 지금 구조 (조사 결과)
- 화면은 계정을 **`apps/web/src/api/api.ts` 의 `GameApi`** 로만 다룸: `loadAccount` · `barracks(action)` · `startStage(stageNo, mode)` · `finishStage({runId, stageNo, placements, finishedAt})` + `dev.*`(시험판 전용)
- 지금 구현 = `apps/web/src/api/localApi.ts`: 브라우저에서 엔진 `applyBarracks` · `judgeStage`(packages/defense/src/account.ts) 를 돌리고 localStorage `defense.account.v1` 에 저장. 판 씨앗은 `startStage` 가 `crypto` 로 정해 runs Map 에 보관
- 화면 저장(맵별 배치 · 그룹 · 보기 설정 등)은 `apps/web/src/App.tsx` 의 `SAVE_KEY = 'defense.save.v1'` (계정과 별개). 소리 설정 `defense.sound.v1`, UI 실험 `defense.uiV2.v1` 은 기기에 남겨도 됨
- 엔진은 결정적(정수 · rng.ts) → 서버(Deno)에서 같은 코드를 돌리면 같은 판정

### 서버
- **테이블** `accounts(user_id uuid pk references auth.users, data jsonb, save jsonb, updated_at, migrated_from_local bool)` — RLS: 본인 행 **select 만** 허용. insert/update 는 Edge Function(서비스 키)만
- **테이블** `runs(id uuid pk, user_id, stage_no, seed, mode, started_at, finished bool)` — 판 씨앗을 서버가 정하고 저장(조작 방지). RLS: 클라이언트 접근 없음
- (②가 추천대로면) `admins(user_id)` — 개발자 도구 허용
- **Edge Function** 하나(`game`)에 action 으로 나눔: `load` · `barracks` · `startStage` · `finishStage` · `migrateLocal` · `saveSettings`(배치) · `dev.*`(관리자만)
  - 엔진 import: `packages/defense/src/index.ts`. ⚠️ Supabase CLI 가 functions 폴더 밖 상대 경로를 묶어 주는지 확인 필요 — 안 되면 빌드 단계에서 esbuild 로 `supabase/functions/_shared/engine.js` 한 파일로 묶기
  - 동시 요청으로 같은 계정을 두 번 고치지 않게: `updated_at`(또는 버전 칸) 비교 후 저장, 어긋나면 다시 읽어 재시도
  - 서버 시각 사용(주간 보상 KST 날짜 · 버프 티켓 · manualStartedAt 등 `Date.now()` 쓰는 곳은 서버 값으로)
  - 판정 한 번 ≈ 10ms(실측, 무지개 덱 40~130탄) → Edge Function CPU 한도 안. 자동 진행 10판 묶음도 가능
- **클라이언트**: `apps/web/src/api/serverApi.ts` 가 같은 `GameApi` 구현 → `supabase.functions.invoke('game', …)`. 화면 코드는 거의 그대로. `?local=1` 이면 localApi
- **로그인 화면**: 첫 화면에 구글 · 카카오 버튼(`supabase.auth.signInWithOAuth({ provider: 'google' | 'kakao' })`). 280px · 360px 확인(CLAUDE.md). 버튼은 design.md "입체 버튼 이해하기" 규칙
- **로컬 이전 흐름**: 로그인 직후 `load` → 서버 계정이 새 계정이고 localStorage 에 `defense.account.v1` 이 있으면 `migrateLocal(account, save)` → 성공하면 로컬 두 키 삭제 + 알림. 새 계정이 아니면 아무것도 안 함
- 오프라인 플레이는 이번 범위 밖(인터넷 끊기면 안내)

### 시험 체크리스트
- [ ] 같은 배치·씨앗으로 서버 판정 = 브라우저 판정 (vitest 로 엔진 직접 + 실제 함수 호출 몇 판)
- [ ] 다른 사람 계정 읽기/쓰기 불가 (RLS · 함수가 auth.uid() 로만 찾는지)
- [ ] 시작 안 한 runId · 남의 runId · 같은 runId 두 번 finish 거절
- [ ] 로컬 이전: 새 계정 → 옮김+로컬 삭제 / 기록 있는 계정 → 안 옮김+로컬 유지
- [ ] 구글 · 카카오 각각 로그인 → 새로고침 → 로그아웃 → 다른 기기(다른 브라우저) 로그인 시 같은 기록
- [ ] typecheck · vitest · build · 280/360px

## 3-1. 랭킹 (2026-12-24 사용자 안, 세부 답 대기)
- 총사령관 레벨 랭킹 · 스테이지별 랭킹(최저 점수 우선, 같으면 빠른 시간). 점수 세는 법 추천안과 근거는 worklog 2026-12-24
- **스테이지 랭킹 순서 (2026-12-24 사용자):** ① 덱에서 가장 높은 병사의 등급이 낮은 쪽 ② 같으면 인원이 적은 쪽 ③ 같으면 빨리 깬 쪽. 보라+파랑+하양 = "보라 3명", 보라+파랑 = "보라 2명"(위), 하양 10명은 늦어도 둘보다 위. 점수 합 · 평균은 안 씀
- **표시 (2026-12-24 사용자: 표기 잘해야 함):** "보라 3명"처럼 쓰지 말 것(보라가 3명인 줄 앎). 추천안(확인 대기) = "최고 보라 · 총 3명" + 실제 덱을 색 헬멧과 수로(보라 1 · 파랑 1 · 하양 1), 최고 등급 헬멧만 테두리 강조
- 확인 대기(내 추천): 등급 = 색 단위(점수 1점 단위 아님) · 순서 하양<노랑<초록<파랑<보라<무지개<사령관<총사령관 · 총사령관끼리는 낮은 레벨이 먼저 · 깍두기도 인원에 셈 · 알파벳 병사 놓은 판 제외 · 시간은 게임 속 시간
- 서버를 만들 때 미리 넣을 것: 닉네임(구글 실명 노출 금지) · 탄별 내 최고 기록 표(점수 · 시간 · 배치) · 랭킹 제외 표시(개발자 계정)

## 4. 공개 뒤 할 일 (이번 범위 밖)
- Cloudflare Pages 이사 (위 순서) · 광고(보상형) · 결제 · Pro 플랜(무료는 1주 접속 없으면 정지, 공개 전 필요 — 가격은 그때 확인)
- 정식 출시 때 로컬 이전 끄기 + 초기화

> **2026-12-25 변경:** 새 주소는 Cloudflare Pages 대신 **Workers 정적 파일**로 올림(위 글의 "Cloudflare Pages"는 이걸로 읽기). 설정은 저장소 루트 `wrangler.jsonc`, 프로젝트 이름 `defenslime`, Build `npm run build`, Deploy `npx wrangler deploy`. 옛 주소 유지 · redirect 금지는 그대로.

> **2026-12-25 답 받음 (0번 표보다 이쪽이 최신):** ① 맵별 배치 · 그룹 = **서버에 저장 확정** ② 서버 · 기기 기록이 둘 다 있을 때 = **보류**(정할 때까지 자동으로 덮어쓰거나 지우지 말 것) ③ 올리는 건 **AI 가**(사용자 PC 명령 안 씀). 방법 추천 = Supabase **GitHub 연결**(Project Settings → Integrations, 작업 폴더 `.`, Deploy to production = main, Automatic branching 끔): main 에 올리면 `supabase/migrations` 와 `config.toml` 에 적은 Edge Function 이 자동 반영(Auth 설정은 안 건드림). 이 세션의 Supabase 도구는 이 프로젝트 권한이 없음.
> **로그인 등록 끝:** 구글 provider `google`(앱 게시는 개인정보처리방침 뒤), 카카오는 `kakao` 가 아니라 **`custom:kakao`**.

## 5. 만든 서버 (2026-12-25, 3번 설계 안보다 이쪽이 최신)

- `supabase/migrations/20261225120000_accounts.sql`: 표는 밖에 안 열리는 `app` 스키마, 접근은 `public.srv_*` 함수로만(서버 키만 부를 수 있음). **이미 실제 서버에 반영된 뒤엔 이 파일을 고치지 말고 새 파일을 추가**
- `supabase/functions/game/index.ts`: 함수 하나에 action 으로 나눔 — enter · create · signup · addGameId · setPassword · setNickname · barracks · startStage · finishStage · saveSettings · linkStart/linkInspect/linkConfirm · localInspect/localImport · withdraw · dev. 답은 `{ok:true,…}` / `{ok:false,code,error}`
- `_shared/engine.js` = 게임 규칙 묶음(자동 생성). **규칙(`packages/defense`)을 고치면 `npm run server:engine` 후 같이 커밋** — 안 하면 vitest 실패. 막사 요청 종류를 새로 만들면 `_shared/clean.ts` 에도 추가(이것도 vitest 가 잡음)
- 화면은 `accountId` 와 `version`(저장할 때마다 +1)을 같이 보냄. 다른 기기가 먼저 바꿨으면 STALE 과 최신 기록, 통합 뒤 예전 화면이면 ACCOUNT_CHANGED. 판 끝내기는 version 없이 받아서 서버가 다시 계산. 판 답은 하루 보관해서 다시 물어도 같은 답(보상 한 번)
- 연동과 통합은 한 흐름: 지금 계정에서 linkStart(코드 10분) → 같은 브라우저에서 상대로 로그인 → linkInspect → linkConfirm. 양쪽 모두 최근 10분 안에 직접 로그인했어야 함
- 시험: `npx supabase start -x studio,imgproxy,vector,logflare,realtime,storage-api,mailpit,postgres-meta,supavisor` → `supabase/functions/.env`(커밋 안 함)에 `ALLOW_NO_CAPTCHA=local-test-only` · `DEV_PASSWORD=local-dev-password` → `npm run server:test`(약 15초, psql 필요). 실제 서버엔 요청 안 보냄. **`ALLOW_NO_CAPTCHA` 는 실제 서버에 절대 넣지 말 것**

### 실제 서버에서 아직 할 일
- [x] Supabase GitHub 연결 → v241 main 배포로 표 · 함수가 올라감 (2026-12-25, 함수 응답 · 표 안 보임 · 공개 키로 DB 함수 호출 거절 확인)
- [x] 옛 주소 game-defense-six.vercel.app 은 **없애기로 함**(2026-12-25 사용자, 이미 404). 서버 허용 주소에서 뺌. 앞의 "옛 주소 유지" 글은 모두 무효
- [ ] 사용자: Supabase Redirect URLs · 카카오 사이트 도메인에서도 옛 주소 지우기 (이름이 비어 남이 가져가면 로그인 정보가 그쪽으로 갈 수 있음)
- [ ] 사용자: Edge Function 비밀 값 `TURNSTILE_SECRET`(없으면 일반 가입이 닫혀 있음) · `DEV_PASSWORD`(없으면 개발자 도구 닫힘)
- [ ] 사용자: Auth 설정에서 Secure password change 켜기, 비밀번호 최소 10자
- [ ] 배포 뒤 확인(SQL 화면 필요): pg_cron 하루 정리가 등록됐는지 · 접속 IP 가 `cf-connecting-ip` 로 들어오는지(꾸며 보낸 값이 무시되는지)
- [ ] 사용자가 개발자 페이지 유저 관리에서 로그인 → 화면에 나온 SQL 한 줄을 Supabase SQL Editor 에서 실행(운영자 등록)
- [ ] 진짜 구글 · 카카오 로그인으로 확인(시험은 로그인 방법 칸만 바꿔 흉내 낸 것)
- [x] 화면용 창구 `apps/web/src/api/serverApi.ts` (다시 보내기 · 차례대로 · 최신 기록 받기, 시험 197개에 포함).
- [x] 화면: 로그인 · 연동 · 비교 · 기록 가져오기 · 탈퇴 (2026-12-25, 아래 "로그인 화면". v244 main 배포)
- [ ] 사용자: Turnstile Site Key → 빌드 환경 변수 `VITE_TURNSTILE_KEY` (비어 있으면 "게임 ID 새로 만들기"가 안 보임)
- 알려진 한계: 기기 기록은 값 범위만 검사하므로 조작을 완전히는 못 막음(정식 출시 때 끄고 초기화) · 판 씨앗을 화면이 알기 때문에 미리 돌려 보고 유리한 판만 끝내는 것은 못 막음 · 주간 보상용 "수동/자동" 구분은 화면 말을 믿음

### 로그인 화면 (2026-12-25 사용자 "만들어보자, 시간초는 브라우저 · 확인은 서버")
- 로그인은 선택. 안 하면 예전 그대로 이 기기 저장이고 서버에 아무것도 안 보냄. 로그인하면 `localStorage defense.mode.v1 = server`
- `Root.tsx` 가 모드를 정하고 바뀌면 App 을 통째로 새로 켬 · `api/session.ts` = 놀 준비 + 배치 저장(1.5초 모아서, 다른 기기와 겹치면 바꾼 맵만 얹음) · `AccountSheet.tsx` = 계정 창 · `api/mode.ts` = 구글/카카오에 다녀오는 동안 하던 일. 로그인 코드는 필요할 때만 받음
- 로그인 창은 버튼 3개(카카오 · Google · 게임 ID로 로그인), 입력칸은 눌러야 나옴 (2026-12-25 사용자)
- 새 계정이면 기기 기록을 자동으로 옮기고 원본은 `*.moved` 이름으로 기기에 보관. 계정에 논 기록이 있으면 고르게 함
- 판 결과를 못 보내면 다시 보낼지 물음(서버가 하루 기억). 노는 중 로그인 풀림 · 통합 · 정지면 화면을 멈추고 까닭을 보여 줌
- 연동할 때 상대 로그인은 따로 저장(`defense.auth.link.v1`)해서 지금 로그인이 안 바뀜. 끝나면 지움
- 옛 주소(vercel.app): 로그인 대신 [새 앱 받기] → 기록을 담아 새 주소를 엶 → 새 주소에서 받기 → 로그인 · 앱 설치 · 옛 앱 지우기 안내(`api/move.ts` · `MoveSheet.tsx`). 설치 창은 자기 주소의 앱만 띄울 수 있어 옛 앱에서 바로 설치는 못 함
- 시험: `npm run server:test:ui -- <그림 폴더>` (server:test 와 같은 준비, 약 1분, 개발 서버 5180 을 스스로 켬). 구글 · 카카오 화면만 흉내

### 유저 관리 (2026-12-25 사용자 "개발자페이지에서 유저 제어하게끔 해줘")
- 화면 `apps/web/src/AdminUsers.tsx`(개발자 탭 맨 위, 로그인은 `api/auth.ts` = `@supabase/auth-js`, 이 화면을 열 때만 받음), 서버 action `adminUsers`, 표 `20261225210000_admin_users.sql`
- 할 수 있는 일(*범위는 임시*, 사용자가 안 정함): 찾기(고유번호 · 닉네임 · 게임 ID, 빈 칸 = 최근 30명) · 보기 · 골드/티켓 주기와 회수(0 까지) · 닉네임 바꾸기/지우기 · 이용 정지(1 · 3 · 7 · 30일 · 기한 없음)/풀기 · 운영 기록. 일부러 뺀 것: 유저 삭제, 병사 직접 고치기, 통합 · 가져오기 되돌리기
- 지킴: 요청마다 운영자 계정 + 비밀번호 확인, 모든 변경은 `app.admin_log` 에 남음, 같은 요청(requestId)은 한 번만, 정지 중엔 놀기 · 연동 불가 · 탈퇴는 됨, 운영자는 정지 못 함
- 서버 계정만 보임. 게임이 아직 기기 저장이라 **게임을 서버에 연결하기 전엔 목록이 거의 비어 있음**
