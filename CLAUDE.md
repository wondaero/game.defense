# 작업 규칙 (모든 컴퓨터·모든 세션 공통)

## 시작할 때
0. 새 컴퓨터면: `git pull`(또는 clone) → `npm install` → `npm run dev` (http://localhost:5180). 자세한 건 worklog 의 "다른 컴퓨터에서 이어서 하기"
1. **[docs/handoff.md](docs/handoff.md) 인수인계서를 가장 먼저 읽는다** (누가 무엇을 하나 · 바꾸면 안 되는 방향 · 답 대기 중인 일). 방향을 바꾸고 싶으면 먼저 사용자에게 묻는다. 큰 결정·대기 목록이 바뀌면 handoff.md 도 고친다.
1-1. **[docs/worklog.md](docs/worklog.md) 를 먼저 읽는다.** 다른 컴퓨터에서 받은 요청·결정·남은 일이 모두 여기 있다.
2. **현재 규칙: [docs/design.md](docs/design.md)** (확정/임시/미정 표시). 처음 방향: [docs/game.war/docs/defense-start.md](docs/game.war/docs/defense-start.md), 사용자 특수능력 원문: [docs/spec](docs/spec). 예전 프로젝트(동시 턴 전술 대전) 전체가 `docs/game.war/` 에 참고용으로 있음 (예전 규칙 `docs/game.war/docs/design.md`, 특수능력 원문 `docs/game.war/docs/spec`).

## 요청을 받을 때마다
- **이 저장소 관련 사용자 요청에 답하기 전에 `git pull --ff-only`로 최신 상태를 확인한다.** 로컬 변경이나 충돌로 받을 수 없으면 변경을 보존하고 상태를 알린다. (2026-12-05 사용자)
- **docs/worklog.md 맨 아래(해당 날짜)에 요청 요약 → 결과·결정·남은 일을 추가한다.** 작은 요청도 빠짐없이.
- 다른 컴퓨터에서 보려면 커밋·푸시가 필요하다. 커밋·푸시는 사용자가 요청할 때만 하되, 기록이 쌓였으면 올릴지 물어본다.
- **올릴 때마다(커밋·푸시) `apps/web/src/updates.json` 맨 위에 업데이트 안내 항목을 추가한다** (2026-12-01 사용자): `{ "v": 이전 v + 1, "date": "YYYY-MM-DD", "items": [플레이어에게 보일 바뀐 점, 쉬운 말로] }`. 새 버전을 받은 기기는 자기 버전(앱에 든 파일의 가장 큰 v)보다 큰 항목을 모두 날짜별로 "새 버전이 있어요" 창에 보여 줌. 개발 도구만 바꾼 커밋도 v 는 올리고 "작은 수정" 정도로 적는다

## docs/spec 에 기술(특수능력)이 추가·변경되면 — 바로 만들지 않는다 (2026-11-30 사용자)
병사 기술이든 슬라임 기술이든 **똑같이** 아래 순서. 사용자 답을 받기 전엔 구현하지 않는다.
1. **이해한 내용 말하기**: 발동 조건·확률·쿨타임·대상·지속·겹칠 때·왕(우두머리)에게 통하는지·저항(민첩) 대상인지·화면 표시. 애매한 곳(예: 짝이 안 맞는 수치, "방해요소"가 무엇인지)은 질문으로
2. **실제 시뮬레이션으로 밸런스 보기** (병사 기술도 눈대중 말고 꼭 돌려 봄):
   - 임시로 넣어 본 상태에서(사용자에게 보여 줄 숫자용, 확정 전엔 커밋 안 함) 스테이지를 실제로 돌려 **넣기 전 / 넣은 뒤** 숫자 비교
   - 도구: `SIM=1 npx vitest run`(덱별 몇 탄까지) · `npx vite-node scripts/check-rainbow.ts` · `scripts/check-top.ts`(100탄 목표 덱) · `npx vite-node scripts/check-mskill.ts [슬라임 기술] [처음 탄] [끝 탄]`(그 기술이 붙은 탄을 기술 있음/뺌으로, 옆 탄과 비교) · 필요하면 그 기술만 가진 덱 / 그 기술을 가진 슬라임 탄을 따로 돌리는 임시 스크립트
   - 병사 기술: 그 기술을 가진 병사 덱이 몇 탄까지 가는지 · 다른 기술과 비교(가장 센/약한 기술 대비). 사거리·범위류는 맵 26개 닿는 길 칸 수도
   - 슬라임 기술: 그 기술이 붙은 탄을 깨는 비율이 얼마나 떨어지는지 · 병사 특수능력이 얼마나 무력해지는지
3. **결과 + 추천(수치 조정안) 말하고 답 기다리기** → 답 받은 뒤 구현 → `npm run calibrate` → 난이도 다시 확인(SIM=1 전후 비교) → design.md·spec 메모·worklog

## 소통
- 사용자에게 보이는 글은 **항상 한국어** (질문 창의 질문·선택지 포함, 작업 끝난 뒤 보고·긴 요약도). 코드·명령·파일 경로만 영어.
- **요청을 받으면 바로 만들지 말고 의견부터** (2026-12-03 사용자, 예전 "~할 수 있어? = 해 줘" 규칙을 바꿈): 제안·질문("~할까?" · "어때?" · "~할 수 있어?")에는 의견(장단점·위험·추천·필요하면 시뮬레이션 숫자)만 말하고 멈춤 → 사용자가 보고 "진행해 줘" 하면 그때 만듦. **단, 처음부터 "해 줘" · "만들어 줘" · "고쳐 줘" · "올려줘" 처럼 하라고 한 요청은 바로 진행.** 되돌리기 어려운 일(커밋·푸시·삭제)은 여전히 요청할 때만. docs/spec 기술 추가·변경은 아래 순서대로
- 사용자가 정하지 않은 수치는 추천값으로 넣되 design.md 에 *임시* 로 표시하고 확인받는다.
- **화면은 폭 280px 까지 대응** (2026-11-28 사용자 기준). 화면을 바꾸면 280px·360px 에서 넘치거나 잘리는 곳이 없는지 확인

## 구조
- `packages/defense` 게임 규칙 엔진 (화면과 분리, 고정 틱 + 정수 계산 → 같은 입력이면 같은 결과)
  - `map.ts` 맵 해석·길 위 거리 ↔ 좌표, `maps.ts` 맵 데이터(**직접 고치지 말 것 — `docs/map유형.xlsx` 를 고치고 `npm run maps` → `npm run rank-maps` → `npm run calibrate`**), `mapOrder.ts` 맵 난이도 순서(`npm run rank-maps` 가 생성), `stages.ts` 탄 공식(1~100 + 무한)·몬스터·몬스터 능력, `abilities.ts` 캐릭 특수능력, `roster.ts` 캐릭 뽑기, `barracks.ts` 막사 규칙(뽑기·능력치/특수능력 변경·합성·권), `account.ts` 계정 요청 처리(막사 요청·탄 판정 — 나중에 서버가 그대로 씀), `sim.ts` 탄 진행(명중 판정 포함), `config.ts` 설정
  - `reference.ts` 탄 난이도 기준 덱 (**기준 표 = docs/design.md "난이도 기준" — 50탄 = 무지개 5 · 보라 5 등 사용자 확정, 바꾸기 전에 꼭 읽기**), `autoplace.ts` 자동 배치, `stageHp.ts` 탄별 체력 표 (**`npm run calibrate` 가 생성 — 규칙·몬스터·맵을 바꾸면 다시 실행**, 스크립트는 `scripts/calibrate.ts`)
- `apps/web` 브라우저 시험판 (Vite + React, 판은 canvas)
  - `sprites.ts` 스프라이트 준비·그리기(**그 탄에 나오는 시트만** 픽셀로 바꿔 둠: 탄을 열 때 `stageSprites`, 나머지는 버림), `draw.ts` 판 그리기(개체별 애니메이션 상태 AnimState), `glyphs.ts` 판 위 글자·빛 그림(한 번 만들어 두고 복사), `ground.ts` 바닥 그림(풀밭·길·입구/출구, 최근 3장만 캐시. 배치 중에만 배치 칸 네모), `canvasMem.ts` 캔버스 메모리 반환, `onScreen.ts` 화면에 보일 때만 `data-live`(끝없이 도는 CSS 애니메이션용), `api/` 계정 창구(`api.ts` 모양, `localApi.ts` 지금 쓰는 브라우저판 — **화면은 계정을 직접 고치지 말고 api 로만**), `Barracks.tsx` 막사 화면, `UnitList.tsx` 캐릭 목록 줄·필터·정렬, `StageMap.tsx` 탄 고르기 지도(구불구불한 길 위 동그라미 탄), `Bench.tsx` 그리기 성능 시험
- `scripts/sprites/` 그림 (SVG 코드로 직접 그림): `art.mjs` 캐릭(헬멧 쓴 사람: 헬멧 색 6등급 `unit_t1~6` + 특수능력 도구 겹 그림 `tool_*`)·몬스터 12종(슬라임 + 특성 소품 `mon_*`)·소품 시안(`acc_*`)의 모션별 프레임. 캐릭 모습은 `apps/web/src/format.ts` unitLook, **PNG 없음 (2026-11-28):** 게임이 `sheet.mjs`(시트 만들기, 프레임마다 둘레 여백 16 — 그림은 96 안에 그리고 휘두르는 것만 여백까지)로 art.mjs 를 직접 읽어 그 자리에서 그림(`apps/web/src/sprites.ts`, 쓰는 시트만 2배 픽셀로 — 한 장 4.5~6MB 라 다 바꿔 두면 320MB). **그림 추가·수정 = art.mjs 의 SVG 태그만 고치면 끝** (개발 서버는 저장하면 바로 다시 그림, 변환 명령 필요 없음). 개발자 탭 "스프라이트 모아 보기"는 화면 안에서 바로 그림(`SpriteGallery.tsx`, 2026-11-28 — 예전 public/sprites 파일 방식은 배포판에서 404). `build.mjs`(`npm run sprites`)는 파일로 따로 보고 싶을 때만 (dev·build 에서 빠짐)
- 확인: `npm run typecheck`, `npx vitest run`, `npm run build`. 실행: `npm run dev` → http://localhost:5180
- 무과금 진행(경제) 확인: `npm run sim:progress -- [플레이어 수] [다시 깨기 한도]` → 새 계정으로 1탄부터 벌고·뽑고·합성하며 처음 막힌 탄 · 간 끝 · 구간별 다시 깨기 횟수를 운 좋은/보통/나쁜 10% 로 (2026-11-30, 100명 약 8분)
- 난이도 곡선 확인: `SIM=1 npx vitest run` → 덱별로 몇 탄까지 가는지 출력 (PowerShell: `$env:SIM=1; npx vitest run`)
- 성능 확인 (2026-11-29): `npm run perf` 엔진(탄별 틱 시간) · `npm run perf:browser [탄] [heavy|mixed] [판 수]` 화면(크롬 필요 — 지도 → 배치 → 진행 ×4 → 결과를 실제로 눌러 가며 그림 메모리 · 메인 스레드 % · 프레임 시간을 표로). **그리기·캐시·애니메이션을 건드리면 `perf:browser` 로 "그림 메모리가 판을 거듭해도 안 느는지" 확인**. 개발자 모드면 진행 화면 판 위에 fps · 프레임 시간 · 그림 MB 표시
- 시험판 저장: 계정(캐릭·권·최고 기록·별)은 localStorage `defense.account.v1`(localApi), 화면 설정(맵별 배치 등)은 `defense.save.v1`

## 성능 규칙 (2026-11-29, 재 보고 정함 — 어기면 휴대폰이 느려짐)
- **화면 밖 캔버스(시트 · 바닥 · 글자 그림)는 꼭 개수 상한을 두고, 버릴 땐 `freeCanvas`**. 캐시 이름표(key)에 프레임마다 바뀌는 값(확대 배율 등)을 넣지 말 것 — 예전에 명장면 확대 한 번에 수백 MB 가 쌓였음
- **그리기 루프에서 React 상태를 주기적으로 바꾸지 말 것** (App 전체가 다시 그려짐). 자주 바뀌는 글자는 ref 로 직접 고치고, 상태는 값이 바뀔 때만
- 그리기 루프에서 매 프레임 DOM 을 읽거나(`clientWidth` · `getBoundingClientRect`) 스타일을 쓰지 말 것
- 판 위 글자는 `textGlyph`(glyphs.ts)로 — 매 프레임 `strokeText` 금지 (그리기에서 가장 무거움)
- 끝없이 도는 CSS 애니메이션은 `transform` · `opacity` 만 움직이고(배경 위치·그림자 금지), 화면에 보일 때만 돌릴 것 (`onScreen.ts` 의 `data-live`)
- 화면을 재는 효과(`useLayoutEffect` 에서 폭·줄 수 재기)의 기준값에 `children` 같은 "매번 새 객체"를 넣지 말 것

## 금지
- Supabase 비밀 키(service_role / sb_secret)를 앱·대화·커밋에 넣지 않는다
- 엔진(`packages/defense`)에서 `Math.random`·실수 누적 계산 금지 (결정성 유지). 난수는 `rng.ts` 만
