# 무지개 병사 물풍선 투척 5컷 시안 (`scripts/sprites/refs/`)

승인 시안(`scripts/sprites/rainbow-reference.mjs`의 `unit_t6`)을 기준으로 제작한 4방향 투명 배경 5컷 스프라이트 시트입니다.

## 파일 목록

### 무지개 병사 (`unit_t6`)
- `rainbow_throw_left_5cut_front.png`: 왼쪽 투척 · 5번 정면 복귀 (`2320 × 464`, 셀 `464 × 464`, 발밑 `y = 440`)
- `rainbow_throw_right_5cut_front.png`: 오른쪽 투척 · 5번 정면 복귀 (`2320 × 464`, 셀 `464 × 464`, 발밑 `y = 440`)
- `rainbow_throw_down_5cut_front.png`: **아래 두 손 투척** · 5번 정면 복귀 (`3200 × 640`, 셀 `640 × 640`, 발밑 `y = 528`)
- `rainbow_throw_up_5cut_front.png`: **위(뒷모습) 두 손 투척** · 5번 정면 복귀 (`3200 × 640`, 셀 `640 × 640`, 발밑 `y = 528`)
- `rainbow_throw_left_5cut_side.png` / `rainbow_throw_right_5cut_side.png`: 5번 옆모습 마무리 대안 (`2320 × 464`)

### 계급 병사 전용 4방향 5컷 시안 (모범병사·사령관·총사령관, 모두 `3200 × 640`, 셀 `640 × 640`, 중심 `x = 320`, 발밑 `y = 528`)
- **모범병사 (`unit_cmd`)**: `cmd_throw_left_5cut_front.png`, `cmd_throw_right_5cut_front.png`, `cmd_throw_down_5cut_front.png`, `cmd_throw_up_5cut_front.png` (무지개 헬멧 + 검은 선글라스 + 금색 견장·벨트 버클)
- **사령관 (`unit_sup`)**: `sup_throw_left_5cut_front.png`, `sup_throw_right_5cut_front.png`, `sup_throw_down_5cut_front.png`, `sup_throw_up_5cut_front.png` (무지개 헬멧 + 금테 선글라스 + 붉은 망토 + 금색 견장·벨트 버클)
- **총사령관 (`unit_leg`)**: `leg_throw_left_5cut_front.png`, `leg_throw_right_5cut_front.png`, `leg_throw_down_5cut_front.png`, `leg_throw_up_5cut_front.png` (진주빛 흰 헬멧 + 금테 선글라스 + 금장 테두리 흰 망토 + 금색 견장·벨트 버클)

## 공통 규격 (4방향 · 전 계급 동일 병사 크기)
- 모든 시트에서 **병사 몸체 높이(`376px`)와 1·5번 정면 컷이 완전히 동일**합니다.
- `down`/`up` 시트와 계급 병사(`cmd`/`sup`/`leg`) 12종은 머리 위(↑)·발 아래(↓) 물풍선과 펄럭이는 망토가 잘리지 않도록 셀을 `640 × 640`(중심 `x = 320`, 발밑 `y = 528`)으로 통일했습니다.

## 컷 구성
- **좌/우 (`left`/`right`)**: 1 정면 대기 → 2 방향 전환(손바꿈) → 3 옆모습 투척 준비 → 4 옆모습 투척 → 5 정면 복귀
- **아래 두 손 (`down`)**: 1 정면 대기 → 2 배 앞 두 손 잡기(웅크림) → 3 머리 위 두 손 준비 → 4 양손 정중앙 아래로 모아 직하방 투척 → 5 정면 복귀
- **위 두 손 (`up`)**: 1 정면 대기 → 2 뒤로 회전(두 손 챙김) → 3 뒷모습 머리 위 두 손 준비 → 4 뒷모습 까치발 · 양팔 만세 상방 투척 → 5 정면 복귀

## 게임 적용 참고
- 좌/우는 `left` 1벌의 **2~4번만 좌우 반전(`scale(-1, 1)`)**해서 공용 처리 가능 (`unit_t6`의 `balloonThrow`와 동일).
- `down`/`up`도 1·5번 정면은 `left`와 완전히 동일하므로, 실제 시트에는 방향별 **핵심 3컷(2·3·4번)**만 축소·삽입하면 캔버스 메모리 증가를 최소화할 수 있습니다 (`unit_t6`의 `balloonThrowVertical`과 동일).
- 4번 컷에 그려진 날아간 물풍선은 게임 투사체 레이어와 겹치지 않도록 `unit_t6`와 동일하게 추출 시 제거(마스크)한 뒤 손끝 발사 좌표(`rainbowBalloonThrow.hand` / `verticalHand`)에서 투사체를 띄우면 됩니다.
