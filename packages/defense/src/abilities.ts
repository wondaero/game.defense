/**
 * 캐릭 특수능력 (사용자 작성 docs/spec, 2026-11-26).
 * - 캐릭당 0~1개. 붙을 확률은 설정 abilityChanceBp, 붙으면 16종 균등 (2026-11-27 맹독·전체 강화·광폭화·호크아이·최면, 2026-11-28 즉사·빙결·자장가·민첩 복사 추가)
 * - 전체 강화는 발동하는 능력이 아니라 자기 공격력·공속·민첩을 한꺼번에 × 1.1/1.2/1.3 (최대를 넘을 수 있음, roster.ts baseStats)
 * - 모두 **공격할 때 발동, 빗나가도 발동**
 * - 능력마다 뽑는 수치는 최대 2개 (확률 + 시간 / 확률만 / 능력치 종류 + 레벨 등)
 * - 쿨타임은 능력 종류마다 고정 (뽑기 아님)
 *
 * 수치 단위: *Bp 는 basis point (5% = 500), *Ms 는 밀리초
 */
import { Rng } from './rng.ts'

export type AbilityKind = 'stun' | 'splash' | 'crit' | 'obstacle' | 'recall' | 'teamLevel' | 'allAttack' | 'poison' | 'boostAll' | 'frenzy' | 'hawkeye' | 'hypnosis' | 'instakill' | 'iceTile' | 'lullaby' | 'agiCopy' | 'pierce' | 'multishot' | 'mark' | 'random' | 'squareRange' | 'goldSpoon' | 'danger' | 'ghost' | 'checkpoint' | 'chill' | 'scatter' | 'construction' | 'shock' | 'armorBreak' | 'curse' | 'heavyStrike' | 'mine' | 'blast' | 'knockback'
export type BuffStat = 'atk' | 'range' | 'speed' | 'agility' | 'resist' | 'all'
export type ObstacleKind = 'damage' | 'slow' | 'mine'

export type Ability =
  | { kind: 'stun'; chanceBp: number; durationMs: number }
  | { kind: 'splash'; chanceBp: number }
  | { kind: 'crit'; chanceBp: number }
  /** 가시 장애물 (예전 obstacle='slow' 구 저장은 normalizeAbility로 construction 전환). count = 놓는 개수 1/2 */
  | { kind: 'obstacle'; chanceBp: number; obstacle: ObstacleKind; amountBp: number; count?: number }
  /** 공사중 (2026-12-08 사용자: 구 늪 분리, 라바콘+가로대). 들어갈 때 80% 확률로 지나가는 동안 속도 −40/50/60%, 판 전체 최대 4개 */
  | { kind: 'construction'; chanceBp: number; slowBp: number; count: number }
  /** 지뢰 (2026-12-19 사용자): 10% · 길 무작위 칸에 1/2/3개 · 슬라임이 처음 밟으면 그 자리 3×3 슬라임 모두 최대 체력 1/2% (방어 무시 · 명중 없음 · 왕 포함 · 마리당 지뢰마다 한 번) · 판 전체 최대 MINE_MAX 개 · 판당 1회 */
  | { kind: 'mine'; chanceBp: number; amountBp: number; count: number }
  /** 출발지로 보내기 (2026-12-09 개편): 확률 3~10% · 쿨타임 15~20초 뽑기 */
  | { kind: 'recall'; chanceBp: number; cooldownMs?: number }
  /** 아군 전체 레벨업 (2026-12-09 개편): 무조건 전체(all) · 레벨 +1/2/3 · 지속 5초 · 쿨타임 8/10/12/15초 · 중첩 금지 · 선계산 */
  | { kind: 'teamLevel'; chanceBp: number; stat: BuffStat; level: number; cooldownMs?: number }
  | { kind: 'allAttack'; chanceBp: number }
  /** pctBp: 1초마다 공격력의 % (몬스터당 한 번, 중첩 없음, 죽을 때까지) */
  | { kind: 'poison'; chanceBp: number; pctBp: number }
  /** 전체 강화: 자기 공격력·공속·민첩을 모두 × mulBp (11000 = 1.1배). 발동 없음 (chanceBp 0) — 2026-11-27 닌자·장군 대신 */
  | { kind: 'boostAll'; chanceBp: 0; mulBp: number }
  /** 광폭화: 발동하면 FRENZY_MS 동안 공속 2배 · 민첩 2배. 확률(5/10%)과 쿨타임(5/8초)을 따로 뽑음 */
  | { kind: 'frenzy'; chanceBp: number; cooldownMs: number }
  /** 호크아이: 원래 사거리 + plus (1/2/3), 항상. 발동 없음 (chanceBp 0) */
  | { kind: 'hawkeye'; chanceBp: 0; plus: number }
  /** 사거리 오류: 사거리 모양이 마름모 → 네모 (사거리 1 = 3×3 · 2 = 5×5 · 3 = 7×7 · 4 = 9×9 · 5 = 11×11), 항상. 레벨업·사기 충전으로 오른 사거리도 네모 (2026-11-30 spec 21) */
  | { kind: 'squareRange'; chanceBp: 0 }
  /** 최면: 때린 몬스터가 HYPNOSIS_CELLS 칸 뒤로 걸어갔다가 다시 옴. 몬스터당 한 번 (2026-11-27 spec 12) */
  | { kind: 'hypnosis'; chanceBp: number }
  /** 즉사: 때린 몬스터가 바로 죽음. 왕(보스)에겐 안 통함 (2026-11-28 spec 13) */
  | { kind: 'instakill'; chanceBp: number }
  /** 빙결 (2026-12-09 개편): 때린 몬스터가 있는 길 1칸의 몬스터 모두 ICE_TILE_MS(1초) 멈춤, 확률 3~10% · 쿨타임 2/3/4초 뽑기 (스턴 면역 공유) */
  | { kind: 'iceTile'; chanceBp: number; cooldownMs?: number }
  /** 자장가: 판 위 몬스터 모두 LULLABY_MS 잠듦 (LULLABY_WAKE_HITS 대 맞으면 깸, spec 15, 손 도구 = 마이크) */
  | { kind: 'lullaby'; chanceBp: number }
  /** 민첩 복사: 때린 몬스터의 민첩을 AGI_COPY_MS 동안 내 민첩에 더함 (spec 16) */
  | { kind: 'agiCopy'; chanceBp: number }
  /**
   * 관통 (2026-11-28 spec 17): 캐릭 → 맞힌 슬라임 방향으로 쭉, 길이 곧게 이어지는 동안 그 줄의 슬라임 모두 피해.
   * 길이 끊기는(풀밭) 칸에서 멈춤. 관통 피해는 슬라임마다 따로 명중 판정, 피해 = 공격력 − 방어력, 다른 특수능력은 안 걸림
   */
  | { kind: 'pierce'; chanceBp: number }
  /**
   * 멀티샷 (2026-11-29 spec 18): 사거리 안 슬라임을 최대 count 마리(맞힌 대상 포함) 함께 공격.
   * 추가 대상은 출구에 가까운 순 · 마리마다 명중 판정 · 피해 = 공격력 − 방어력, 다른 특수능력은 안 걸림
   */
  | { kind: 'multishot'; chanceBp: number; count: number }
  /**
   * 표적 (2026-11-29 spec 19, 2026-12-09 개편): 때린 슬라임에 표적을 남김 → 이 병사는 그 슬라임이 죽거나 통과할 때까지
   * 사거리와 상관없이 그 슬라임만 공격하며 표적 대상을 때릴 때 공격력 × mulBp (1 / 1.1 / 1.2배, 반올림).
   * 표적이 있는 동안은 다시 발동 안 함 (쿨타임 = 표적이 없어질 때까지)
   */
  | { kind: 'mark'; chanceBp: number; mulBp?: number }
  /**
   * 흉내내기 (2026-11-30 spec 20, 처음 이름 주사위): 발동하면 쿨타임 없는 능력(RANDOM_POOL) 중 하나를 그 능력의 **가장 낮은 수치**로 씀 (따라 하기라서, 사용자)
   */
  | { kind: 'random'; chanceBp: number }
  /** 금수저 (2026-11-30 spec 22): 전투 효과 없음. 출전해서 깨면 탄 골드만 × mulBp (여럿이면 가장 높은 것 하나, 티켓 확률은 그대로 — 사용자) */
  | { kind: 'goldSpoon'; chanceBp: 0; mulBp: number }
  /**
   * 위험지역 (2026-12-01 spec 23): 공격할 때 확률로 길 무작위 빈칸 1칸에 위험 표지판 → 판 끝까지 그 칸의 슬라임은 **모든 병사의 공격이 무조건 명중**
   * (평타 · 관통 · 멀티샷 추가 대상, 약화 중이어도). 병사당 판에 1번, **판 전체 최대 DANGER_MAX 칸**(여럿이어도 안 쌓임). 특수능력 저항은 그대로, 왕도 적용
   */
  | { kind: 'danger'; chanceBp: number }
  /**
   * 깍두기 (2026-12-01 spec 24, 사용자 결정): 출전 인원(cfg.maxDeploy)에 세지 않음 — 덱에서 1명만(여럿이면 나머지는 셈) → 최대 11명.
   * 다른 효과 없음, 공격력 그대로(×1), 계급 병사도 가능. 배치 칸은 그대로 필요
   */
  | { kind: 'ghost'; chanceBp: 0 }
  /**
   * 검문 (2026-12-02 spec 25, 사용자 결정): 공격할 때 확률로 길 무작위 빈칸에 검문 표지판 count(1/2)개 — 병사당 판에 1번, 판 전체 최대 CHECKPOINT_MAX 개.
   * 표지판을 처음 지나는 슬라임마다 CHECKPOINT_HIT_BP 확률로 CHECKPOINT_MS 동안 멈춤 + 체력 뺀 능력치(방어·민첩·속도) 절반. 보스도 걸림, 민첩 저항 없음(구조물)
   */
  | { kind: 'checkpoint'; chanceBp: number; count: number }
  /**
   * 스노우맨 (2026-12-05 spec 26, 사용자 결정, 처음 이름 감속): 공격할 때 확률로 때린 슬라임 이동 속도 −slowBp, CHILL_MS 동안. 쿨타임 2초.
   * 슬라임 기술 얼림(freeze)에 안 걸림 — 자기만 (2026-12-05 사용자)
   * 여러 번 걸리면 센 쪽 하나 · 시간은 새로. 늪과 겹치면 센 쪽 하나. 왕도 걸림, 민첩 저항 굴림
   */
  | { kind: 'chill'; chanceBp: number; slowBp: number }
  /**
   * 조삼모사 (2026-12-07 사용자 결정): 항상, 쿨타임 없음. 평타 피해 = 공격력×mainBp − 방어력 (원래 피해보다 약함),
   * 대신 **명중하면** 맞힌 슬라임 칸 중심 3×3 의 다른 슬라임 모두 공격력×splashBp − 방어력 (명중 판정 없음, 빗나가면 안 터짐).
   * 두 수치는 따로 뽑음. 광역 면역 슬라임은 스플래시 안 맞음, 왕도 맞음, 저항 굴림 없음. 봉인되면 원래 평타(100%, 스플래시 없음)
   */
  | { kind: 'scatter'; chanceBp: 0; mainBp: number; splashBp: number }
  /**
   * 감전 (2026-12-11 사용자 결정): 공격할 때(빗나가도) 확률로 평타와 따로 때린 슬라임 **지금 체력**의 pctBp 만큼 더 깎음.
   * 방어 무시 · 저항(회피) 굴림 없음 · 왕도 · 쿨타임 없음. 무적·안전공간이면 안 들어감.
   * 최대 체력 기준은 체력이 커질수록 같이 세져서(사용자 "사기") 지금 체력 기준 — 원안 3/4/5% 는 능력 없음과 거의 같아 10/12/15%
   */
  | { kind: 'shock'; chanceBp: number; pctBp: number }
  /**
   * 갑옷 부수기 (2026-12-15 사용자): 공격할 때(빗나가도) 확률로 때린 슬라임 방어력 −amountBp, ARMOR_BREAK_MS 동안.
   * 슬라임 민첩 저항 굴림 · 왕도 · 무적이면 안 걸림 · 여러 번이면 센 쪽 하나 + 시간 새로
   */
  | { kind: 'armorBreak'; chanceBp: number; amountBp: number }
  /**
   * 약점 노출 = 저주 (2026-12-15 사용자): 공격할 때(빗나가도) 확률로 때린 슬라임이 받는 병사 피해 × mulBp, CURSE_MS 동안.
   * 방어를 뺀 뒤 최종 피해에 곱함 · 슬라임 민첩 저항 굴림 · 왕도 · 무적이면 안 걸림 · 여러 번이면 센 쪽 하나 + 시간 새로
   */
  | { kind: 'curse'; chanceBp: number; mulBp: number }

  /** 몰빵: 사거리·공속 1, 명중한 평타의 공격력 × multiplier. */
  | { kind: 'heavyStrike'; chanceBp: 0; multiplier: number }
  /**
   * 확인사살 (2026-12-23 사용자, 처음 이름 처치 폭발): 이 병사가 맞힌 슬라임이 BLAST_WINDOW_MS 안에 죽으면(누가 잡았든) 그 자리 둘레 (2 × radius + 1) 칸 정사각형의
   * 다른 슬라임 모두 자기 최대 체력의 pctBp — 방어 무시 · 명중 없음 · 왕 포함 · 무적·안전공간 제외. 여러 명이면 각자 터짐, 폭발로 죽은 슬라임은 다시 안 터짐
   */
  | { kind: 'blast'; chanceBp: 0; pctBp: number; radius: number }
  /** 넉백 (2026-12-24 사용자, 손선풍기): 때린 슬라임이 길을 따라 cells 칸 뒤로 미끄러짐 (순간이동 아님 · 쿨타임 없음 · 저항 받음 · 왕은 늘 1칸) */
  | { kind: 'knockback'; chanceBp: number; cells: number }

export const ABILITY_KINDS: readonly AbilityKind[] = ['stun', 'splash', 'crit', 'obstacle', 'recall', 'teamLevel', 'allAttack', 'poison', 'boostAll', 'frenzy', 'hawkeye', 'hypnosis', 'instakill', 'iceTile', 'lullaby', 'agiCopy', 'pierce', 'multishot', 'mark', 'random', 'squareRange', 'goldSpoon', 'danger', 'ghost', 'checkpoint', 'chill', 'scatter', 'construction', 'shock', 'armorBreak', 'curse', 'heavyStrike', 'mine', 'blast', 'knockback']

export const ABILITY_NAMES: Readonly<Record<AbilityKind, string>> = {
  stun: '스턴',
  splash: '광역공격',
  crit: '2배 데미지',
  obstacle: '철조망',
  recall: '출발지로 보내기',
  teamLevel: '아군 전체 레벨업',
  allAttack: '전체 공격',
  poison: '맹독',
  boostAll: '전체 강화',
  frenzy: '광폭화',
  hawkeye: '호크아이',
  hypnosis: '최면',
  instakill: '즉사',
  iceTile: '빙결',
  lullaby: '자장가',
  agiCopy: '회피 복사',
  pierce: '관통',
  multishot: '멀티샷',
  danger: '위험지역',
  mark: '표적',
  random: '흉내내기',
  squareRange: '네모 사거리',
  goldSpoon: '금수저',
  ghost: '깍두기',
  checkpoint: '검문',
  chill: '스노우맨',
  scatter: '조삼모사',
  construction: '공사중',
  shock: '벼락',
  armorBreak: '갑옷 부수기',
  curse: '약점 노출',
  heavyStrike: '몰빵',
  mine: '지뢰',
  blast: '확인사살',
  knockback: '넉백',
}

/** 쿨타임 (0 = 없음 또는 개체별 cooldownMs). 장애물·공사중은 판당 1회라 따로 */
export const ABILITY_COOLDOWN_MS: Readonly<Record<AbilityKind, number>> = {
  stun: 0, // 2026-12-09 개편: 쿨타임 없음 (이미 기절·1초 면역 중인 대상엔 미발동)
  splash: 0,
  crit: 0,
  obstacle: 0,
  recall: 0, // 개체마다 다름 (Ability.cooldownMs: 15~20초)
  teamLevel: 0, // 개체마다 다름 (Ability.cooldownMs: 8/10/12/15초)
  allAttack: 1000,
  poison: 0,
  boostAll: 0,
  frenzy: 0, // 개체마다 다름 (Ability.cooldownMs)
  hawkeye: 0,
  hypnosis: 0,
  instakill: 0,
  iceTile: 0, // 개체마다 다름 (Ability.cooldownMs: 2/3/4초)
  lullaby: 20_000,
  agiCopy: 10_000,
  pierce: 0,
  multishot: 0,
  danger: 0,
  mark: 0, // 표적이 없어질 때까지 (따로 처리)
  random: 0,
  squareRange: 0,
  goldSpoon: 0,
  ghost: 0,
  checkpoint: 0,
  chill: 2000,
  scatter: 0,
  construction: 0,
  shock: 0,
  armorBreak: 0,
  curse: 0,
  heavyStrike: 0,
  mine: 0,
  blast: 0,
  knockback: 0,
}

/** 뽑기 표 (docs/spec 그대로) */
export const ROLL_TABLE = {
  /** 스턴 (2026-12-09 개편): 15/20/25/30% · 0.5/1/1.5초 · 쿨 없음 (풀린 뒤 1초 면역 유지, 기절·면역 중 미발동) */
  stun: { chanceBp: [1500, 2000, 2500, 3000], durationMs: [500, 1000, 1500] },
  /** 광역공격 (2026-12-09 개편): 2/4/6/8% */
  splash: { chanceBp: [200, 400, 600, 800] },
  /** 2배 데미지 (2026-12-09 개편): 3/5/8/10/12% */
  crit: { chanceBp: [300, 500, 800, 1000, 1200] },
  /** 철조망 (2026-12-09 개편): 피해 5/10/15/20% · 1/2개 */
  obstacle: { chanceBp: [1000], obstacle: ['damage'] as ObstacleKind[], damageBp: [500, 1000, 1500, 2000], slowBp: [3000, 4000, 5000, 6000, 7000], count: [1, 2] },
  /** 공사중 (2026-12-09 개편): 감속 −30/40/50/60/70% · 1/2개 */
  construction: { chanceBp: [1000], slowBp: [3000, 4000, 5000, 6000, 7000], count: [1, 2] },
  /** 출발지로 보내기 (2026-12-09 개편): 3~10% · 쿨타임 15~20초 */
  recall: { chanceBp: [300, 400, 500, 600, 700, 800, 900, 1000], cooldownMs: [15_000, 16_000, 17_000, 18_000, 19_000, 20_000] },
  /** 아군 전체 레벨업 (2026-12-09 개편): 5% 고정 · 무조건 전체(all) · +1/2/3 · 쿨타임 8/10/12/15초 · 중첩 금지 */
  teamLevel: { chanceBp: [500], stat: ['all'] as BuffStat[], level: [1, 2, 3], cooldownMs: [8000, 10_000, 12_000, 15_000] },
  /** 전체 공격 (2026-12-09 개편): 2/3/4/5/6% · 쿨 1초 유지 */
  allAttack: { chanceBp: [200, 300, 400, 500, 600] },
  /** 맹독 (2026-12-09 개편): 8~12% · 초당 공격력의 20/30/40% */
  poison: { chanceBp: [800, 900, 1000, 1100, 1200], pctBp: [2000, 3000, 4000] },
  boost: { mulBp: [11_000, 12_000, 13_000] },
  /** 광폭화 (2026-12-09 개편): 확률 3/5/8/10/15% · 쿨 5/8초 */
  frenzy: { chanceBp: [300, 500, 800, 1000, 1500], cooldownMs: [5000, 8000] },
  hawkeye: { plus: [1, 2, 3] },
  /** 최면 (2026-12-09 개편): 8~15% */
  hypnosis: { chanceBp: [800, 900, 1000, 1100, 1200, 1300, 1400, 1500] },
  /** 즉사 (2026-12-09 개편): 0.5/1/1.5% */
  instakill: { chanceBp: [50, 100, 150] },
  /** 빙결 (2026-12-09 개편): 3~10% · 1초 얼림 · 쿨타임 2/3/4초 (빙결 1초 + 1/2/3초) */
  iceTile: { chanceBp: [300, 400, 500, 600, 700, 800, 900, 1000], cooldownMs: [2000, 3000, 4000] },
  /** 자장가 (2026-12-09 개편): 2/3/4/5/6% · 쿨 20초 */
  lullaby: { chanceBp: [200, 300, 400, 500, 600] },
  agiCopy: { chanceBp: [500, 1000] },
  /** 관통 (2026-12-09 개편): 5/10/15/20/25% */
  pierce: { chanceBp: [500, 1000, 1500, 2000, 2500] },
  /** 멀티샷 (2026-12-09 개편): 5/10/15/20% · 최대 3/4/5/6/7마리(맞힌 대상 포함) */
  multishot: { chanceBp: [500, 1000, 1500, 2000], count: [3, 4, 5, 6, 7] },
  /** 표적 (2026-12-09 개편): 5/10/15/20% · 표적 대상 공격 시 공격력 × 1/1.1/1.2배 */
  mark: { chanceBp: [500, 1000, 1500, 2000], mulBp: [10_000, 11_000, 12_000] },
  /** 흉내내기 (2026-12-09 개편): 3/5/8/10% */
  random: { chanceBp: [300, 500, 800, 1000] },
  /** spec 22 금수저: 골드 배율 1.2/1.3/1.4/1.5 */
  goldSpoon: { mulBp: [12_000, 13_000, 14_000, 15_000] },
  /** spec 23 위험지역: 10% 고정, 1칸 고정 (원안 1/2칸 → 시뮬레이션 보고 2026-12-01 사용자 A안) */
  danger: { chanceBp: [1000] },
  /** spec 25 검문: 10% 고정(장애물처럼), 차단기 1/2개 */
  checkpoint: { chanceBp: [1000], count: [1, 2] },
  /** spec 26 스노우맨 (2026-12-09 개편): 8~12% · 이속 −30/40/50/60% · 지속 2초 · 쿨 2초 유지 */
  chill: { chanceBp: [800, 900, 1000, 1100, 1200], slowBp: [3000, 4000, 5000, 6000] },
  /** 조삼모사 (2026-12-07 사용자): 평타 70/80/90% · 스플래시 50/60/70% 따로 뽑음 (원안 60/70/80 · 30/40/50 은 능력 없음보다 약해 올림) */
  scatter: { mainBp: [7000, 8000, 9000], splashBp: [5000, 6000, 7000] },
  /** 감전 (2026-12-11 사용자): 확률 3~10% · 지금 체력의 10/12/15% (시뮬레이션: 평균은 다른 공격 기술보다 살짝 아래, 15% 면 맞먹음) */
  shock: { chanceBp: [300, 400, 500, 600, 700, 800, 900, 1000], pctBp: [1000, 1200, 1500] },
  /** 갑옷 부수기 (2026-12-15 사용자): 5/8/10/12/15% · 방어 −30/40/50/60% · 3초 (시뮬레이션 평균 48% = 다른 공격 기술 수준) */
  armorBreak: { chanceBp: [500, 800, 1000, 1200, 1500], amountBp: [3000, 4000, 5000, 6000] },
  /** 약점 노출 (2026-12-15 사용자): 5/8/10/12/15% · 받는 피해 ×1.1/1.2/1.3/1.4/1.5 · 3초 (원안 ×1.1~1.4 평균 39% 하위 → 사용자가 ×1.5 까지 넓힘) */
  curse: { chanceBp: [500, 800, 1000, 1200, 1500], mulBp: [11_000, 12_000, 13_000, 14_000, 15_000] },
  heavyStrike: { multiplier: [18, 19, 20, 21, 22, 23, 24, 25] },
  /** 지뢰 (2026-12-19 사용자): 10% · 최대 체력 1/2% · 1/2/3개 (시뮬레이션: 1명만 가지면 평균 +6.7%p, 관통 최고 +3.1 · 철조망 최고 +25.9) */
  mine: { chanceBp: [1000], amountBp: [100, 200], count: [1, 2, 3] },
  /** 확인사살 (2026-12-23 사용자): 최대 체력 3~8% · 3×3 / 5×5 따로 뽑음 */
  blast: { pctBp: [300, 400, 500, 600, 700, 800], radius: [1, 2] },
  knockback: { chanceBp: [800, 900, 1000, 1200, 1400, 1500], cells: [1, 2] },
} as const
/** 갑옷 부수기 · 약점 노출 지속 시간 */
export const ARMOR_BREAK_MS = 3000
/** 확인사살: 맞힌 뒤 이 시간 안에 죽으면 터짐 (2026-12-23 사용자) */
export const BLAST_WINDOW_MS = 500
export const CURSE_MS = 3000
/** 검문 (2026-12-02 spec 25): 판 전체 최대 차단기 수 · 지나갈 때 걸릴 확률 · 멈춤(과 능력치 절반) 시간 */
export const CHECKPOINT_MAX = 2
export const CHECKPOINT_HIT_BP = 8000
export const CHECKPOINT_MS = 1000
/** 가시 장애물 (2026-12-02 사용자 결정): 판 전체 최대 SPIKE_MAX 개 · 밟을 때 SPIKE_HIT_BP 확률로만 깎임 — 예전엔 상한 없이 무조건이라 가시 병사 5명이면 1~100탄 95개를 깼음 */
export const SPIKE_MAX = 4
export const SPIKE_HIT_BP = 8000
/** 공사중 (구 늪, 2026-12-08 분리) — 판 전체 최대 SWAMP_MAX 개 · 슬라임이 들어갈 때 SWAMP_HIT_BP 확률로만 느려짐 */
export const SWAMP_MAX = 4
export const SWAMP_HIT_BP = 8000
/** 위험지역: 판 전체 최대 칸 수 (*임시* 2, 2026-12-01) — 여럿이 가져도 길이 위험지역으로 덮이지 않게 */
export const DANGER_MAX = 2
/** 지뢰 (2026-12-19 사용자): 판 전체 최대 개수 — 다른 길 구조물(철조망·공사중·검문·위험지역·바나나·차원이동 통로)과 안 겹침, 판이 꽉 차면 발동 안 함 */
export const MINE_MAX = 3

/** 흉내내기가 고르는 능력: 쿨타임 없는 발동형만 (2026-11-30 사용자) */
export const RANDOM_POOL = ['splash', 'crit', 'poison', 'hypnosis', 'instakill', 'pierce', 'multishot'] as const satisfies readonly AbilityKind[]
/** 흉내내기로 나온 능력 = 그 능력의 가장 낮은 수치 */
export function lowestAbility(kind: (typeof RANDOM_POOL)[number]): Ability {
  const t = ROLL_TABLE
  const min = (xs: readonly number[]) => Math.min(...xs)
  switch (kind) {
    case 'poison':
      return { kind, chanceBp: min(t.poison.chanceBp), pctBp: min(t.poison.pctBp) }
    case 'multishot':
      return { kind, chanceBp: min(t.multishot.chanceBp), count: min(t.multishot.count) }
    default:
      return { kind, chanceBp: min((t[kind] as { chanceBp: readonly number[] }).chanceBp) } as Ability
  }
}

/** 광역공격 범위: 맞힌 자리 중심 (2 × 반경 + 1) 칸 정사각형 = 5×5 */
export const SPLASH_RADIUS = 2
/** 조삼모사 스플래시 범위: 맞힌 슬라임 칸 중심 (2 × 반경 + 1) = 3×3 */
export const SCATTER_RADIUS = 1

// ── 추천값으로 임시 적용 (사용자 확인 전) ──
/** 스턴이 풀린 몬스터는 이 시간 동안 다시 안 걸림 (스턴 캐릭이 모여도 계속 멈추지 않게) */
export const STUN_IMMUNE_MS = 1000
/** 광폭화 지속 시간 */
export const FRENZY_MS = 2000
/** 최면: 뒤로 가는 칸 수 */
export const HYPNOSIS_CELLS = 5
/**
 * 특수능력 저항 (2026-11-27): 몬스터에게 거는 능력(스턴·출발지로 보내기·최면·맹독)은 발동한 뒤
 * 한 번 더 굴림 — 걸릴 확률 = RESIST_POWER / (RESIST_POWER + 몬스터 민첩). 예) 민첩 10 → 20/30 = 2/3.
 * 왕(보스)도 똑같이 걸릴 수 있음 (민첩이 높아 덜 걸림). *임시* 20 (사용자: 30 도 괜찮음)
 */
export const RESIST_POWER = 20
/** 넉백 확률 3~8% → 8~15% (2026-12-25 사용자): 이미 뽑은 넉백 병사는 3→8 · 4→9 · 5→10 · 6→12 · 7→14 · 8→15. migrateAccount 에서 migrateV < 3 일 때만 1번 */
const KNOCK_V3: Record<number, number> = { 300: 800, 400: 900, 500: 1000, 600: 1200, 700: 1400, 800: 1500 }
export const migrateAbilityV3 = <T extends Ability | null | undefined>(a: T): T => (a?.kind === 'knockback' ? { ...a, chanceBp: KNOCK_V3[a.chanceBp] ?? a.chanceBp } : a)
/** 저항 판정을 하는 능력 */
export const RESISTABLE: readonly AbilityKind[] = ['stun', 'recall', 'hypnosis', 'poison', 'instakill', 'iceTile', 'chill', 'knockback']
/** 넉백 (2026-12-24 사용자): 미끄러지는 시간 — 1칸 · 2칸 · 왕(무거워서 1칸도 천천히). 왕은 칸 수와 상관없이 늘 KNOCK_BOSS_CELLS 칸 */
export const KNOCK_BOSS_CELLS = 1
export const KNOCK_MS = { 1: 250, 2: 400, boss: 400 } as const
/** 빙결: 멈추는 시간 (스턴과 같은 규칙, 풀리면 STUN_IMMUNE_MS 면역) */
export const ICE_TILE_MS = 1000
/** 감속 지속 시간 (2026-12-05 사용자) */
export const CHILL_MS = 2000
/** 자장가: 잠드는 시간 / 이만큼 맞으면 깸 (2026-11-28 사용자: 맞아도 안 깸 또는 5대 맞으면 깸 → 5대) */
export const LULLABY_MS = 1000
export const LULLABY_WAKE_HITS = 5
/** 민첩 복사 지속 시간 */
export const AGI_COPY_MS = 3000
/** 아군 전체 레벨업 지속 시간 */
export const TEAM_LEVEL_MS = 5000

/** 레벨업 1~3단계가 능력치별로 실제 얼마인지 */
export function levelBonus(stat: Exclude<BuffStat, 'all'>, level: number): number {
  switch (stat) {
    case 'atk':
      return 2 * level
    case 'range':
      return level >= 3 ? 2 : 1
    case 'speed':
      return level // 공속 +1씩 (뽑기 최대 5 → 레벨업으로 최대 8)
    case 'agility':
      return level // 명중률 최대 10 → 레벨업으로 11~13
    case 'resist':
      return level // 저항 +1/+2/+3 (2026-12-01 사용자) — 1점당 3% 더 막음
  }
}

const pick = <T,>(rng: Rng, xs: readonly T[]): T => xs[rng.int(xs.length)]!

export function rollAbility(rng: Rng): Ability {
  const kind = pick(rng, ABILITY_KINDS)
  const t = ROLL_TABLE
  switch (kind) {
    case 'stun':
      return { kind, chanceBp: pick(rng, t.stun.chanceBp), durationMs: pick(rng, t.stun.durationMs) }
    case 'splash':
      return { kind, chanceBp: pick(rng, t.splash.chanceBp) }
    case 'crit':
      return { kind, chanceBp: pick(rng, t.crit.chanceBp) }
    case 'obstacle': {
      const chanceBp = pick(rng, t.obstacle.chanceBp)
      return { kind, chanceBp, obstacle: 'damage', amountBp: pick(rng, t.obstacle.damageBp), count: pick(rng, t.obstacle.count) }
    }
    case 'construction':
      return { kind, chanceBp: pick(rng, t.construction.chanceBp), slowBp: pick(rng, t.construction.slowBp), count: pick(rng, t.construction.count) }
    case 'recall':
      return { kind, chanceBp: pick(rng, t.recall.chanceBp), cooldownMs: pick(rng, t.recall.cooldownMs) }
    case 'teamLevel':
      return { kind, chanceBp: pick(rng, t.teamLevel.chanceBp), stat: 'all', level: pick(rng, t.teamLevel.level), cooldownMs: pick(rng, t.teamLevel.cooldownMs) }
    case 'allAttack':
      return { kind, chanceBp: pick(rng, t.allAttack.chanceBp) }
    case 'poison':
      return { kind, chanceBp: pick(rng, t.poison.chanceBp), pctBp: pick(rng, t.poison.pctBp) }
    case 'boostAll':
      return { kind, chanceBp: 0, mulBp: pick(rng, t.boost.mulBp) }
    case 'frenzy':
      return { kind, chanceBp: pick(rng, t.frenzy.chanceBp), cooldownMs: pick(rng, t.frenzy.cooldownMs) }
    case 'hawkeye':
      return { kind, chanceBp: 0, plus: pick(rng, t.hawkeye.plus) }
    case 'hypnosis':
      return { kind, chanceBp: pick(rng, t.hypnosis.chanceBp) }
    case 'instakill':
      return { kind, chanceBp: pick(rng, t.instakill.chanceBp) }
    case 'iceTile':
      return { kind, chanceBp: pick(rng, t.iceTile.chanceBp), cooldownMs: pick(rng, t.iceTile.cooldownMs) }
    case 'lullaby':
      return { kind, chanceBp: pick(rng, t.lullaby.chanceBp) }
    case 'agiCopy':
      return { kind, chanceBp: pick(rng, t.agiCopy.chanceBp) }
    case 'pierce':
      return { kind, chanceBp: pick(rng, t.pierce.chanceBp) }
    case 'multishot':
      return { kind, chanceBp: pick(rng, t.multishot.chanceBp), count: pick(rng, t.multishot.count) }
    case 'mark':
      return { kind, chanceBp: pick(rng, t.mark.chanceBp), mulBp: pick(rng, t.mark.mulBp) }
    case 'danger':
      return { kind, chanceBp: pick(rng, t.danger.chanceBp) }
    case 'random':
      return { kind, chanceBp: pick(rng, t.random.chanceBp) }
    case 'squareRange':
      return { kind, chanceBp: 0 }
    case 'goldSpoon':
      return { kind, chanceBp: 0, mulBp: pick(rng, t.goldSpoon.mulBp) }
    case 'ghost':
      return { kind, chanceBp: 0 }
    case 'checkpoint':
      return { kind, chanceBp: pick(rng, t.checkpoint.chanceBp), count: pick(rng, t.checkpoint.count) }
    case 'chill':
      return { kind, chanceBp: pick(rng, t.chill.chanceBp), slowBp: pick(rng, t.chill.slowBp) }
    case 'scatter':
      return { kind, chanceBp: 0, mainBp: pick(rng, t.scatter.mainBp), splashBp: pick(rng, t.scatter.splashBp) }
    case 'shock':
      return { kind, chanceBp: pick(rng, t.shock.chanceBp), pctBp: pick(rng, t.shock.pctBp) }
    case 'armorBreak':
      return { kind, chanceBp: pick(rng, t.armorBreak.chanceBp), amountBp: pick(rng, t.armorBreak.amountBp) }
    case 'curse':
      return { kind, chanceBp: pick(rng, t.curse.chanceBp), mulBp: pick(rng, t.curse.mulBp) }
    case 'heavyStrike':
      return { kind, chanceBp: 0, multiplier: pick(rng, t.heavyStrike.multiplier) }
    case 'mine':
      return { kind, chanceBp: pick(rng, t.mine.chanceBp), amountBp: pick(rng, t.mine.amountBp), count: pick(rng, t.mine.count) }
    case 'knockback':
      return { kind, chanceBp: pick(rng, t.knockback.chanceBp), cells: pick(rng, t.knockback.cells) }
    case 'blast':
      return { kind, chanceBp: 0, pctBp: pick(rng, t.blast.pctBp), radius: pick(rng, t.blast.radius) }
  }
}

/** 구 저장 데이터 마이그레이션 (멱등):
 * - 예전 늪(obstacle: 'slow') → 'construction'(공사중)으로 무손실 변환
 * - 예전 아군 전체 레벨업(teamLevel, cooldownMs 없음): 기존 'all' → all + 쿨 8초, 부분 능력치 → all + 쿨 12초 (나머지 수치 유지)
 * - 예전 출발지로 보내기(recall, cooldownMs 없음): 기존 3% → 5%/18초, 기존 5% → 10%/15초
 * - 예전 빙결(iceTile, cooldownMs 없음): 기존 3% → 5%/3초, 기존 5% → 10%/2초
 * - 예전 표적(mark, mulBp 없음): 기존 5% → 10%/1배, 기존 10% → 20%/1.2배
 */
export function normalizeAbility(a: Ability | null | undefined): Ability | null {
  if (!a) return null
  if (a.kind === 'obstacle' && a.obstacle === 'slow') {
    return { kind: 'construction', chanceBp: a.chanceBp, slowBp: a.amountBp, count: a.count ?? 1 }
  }
  if (a.kind === 'teamLevel') {
    if (a.cooldownMs != null && a.stat === 'all') return a
    return {
      ...a,
      stat: 'all',
      cooldownMs: a.cooldownMs ?? (a.stat === 'all' ? 8000 : 12_000),
    }
  }
  if (a.kind === 'recall' && a.cooldownMs == null) {
    return a.chanceBp <= 300 ? { ...a, chanceBp: 500, cooldownMs: 18_000 } : { ...a, chanceBp: 1000, cooldownMs: 15_000 }
  }
  if (a.kind === 'iceTile' && a.cooldownMs == null) {
    return a.chanceBp <= 300 ? { ...a, chanceBp: 500, cooldownMs: 3000 } : { ...a, chanceBp: 1000, cooldownMs: 2000 }
  }
  if (a.kind === 'mark' && a.mulBp == null) {
    return a.chanceBp <= 500 ? { ...a, chanceBp: 1000, mulBp: 10_000 } : { ...a, chanceBp: 2000, mulBp: 12_000 }
  }
  // 벼락 최상급(총사령관 2번 슬롯 · 전설 합성)이 피해 % 없이 만들어지던 버그 (2026-12-15 발견) → 최상급 15% 로 채움
  if (a.kind === 'shock' && !Number.isSafeInteger(a.pctBp)) return { ...a, pctBp: Math.max(...ROLL_TABLE.shock.pctBp) }
  if (!ABILITY_KINDS.includes(a.kind)) return null
  return a
}

/**
 * 버팀 6종 개편(2026-12-09) 1회성 수치 전환 (migrateAccount 에서 migrateV < 1 일 때만 1번 실행):
 * - 스턴: 5% → 20%, 10% → 25%, 15% → 30% (지속시간 유지)
 * - 스노우맨: 5% → 10%, 10% → 12% / 감속 −40% → −50%, −50% → −60%
 * - 최면: 5% → 10%, 10% → 15%
 * - 맹독: 5% → 10%, 10% → 12% (피해% 유지)
 */
export function migrateAbilityV1(a: Ability | null | undefined): Ability | null {
  if (!a) return null
  switch (a.kind) {
    case 'stun': {
      const chanceBp = a.chanceBp === 500 ? 2000 : a.chanceBp === 1000 ? 2500 : a.chanceBp === 1500 ? 3000 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'chill': {
      const chanceBp = a.chanceBp === 500 ? 1000 : a.chanceBp === 1000 ? 1200 : a.chanceBp
      const slowBp = a.slowBp === 4000 ? 5000 : a.slowBp === 5000 ? 6000 : a.slowBp
      return chanceBp === a.chanceBp && slowBp === a.slowBp ? a : { ...a, chanceBp, slowBp }
    }
    case 'hypnosis': {
      const chanceBp = a.chanceBp === 500 ? 1000 : a.chanceBp === 1000 ? 1500 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'poison': {
      const chanceBp = a.chanceBp === 500 ? 1000 : a.chanceBp === 1000 ? 1200 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    default:
      return a
  }
}

/**
 * 나머지 12종 능력표 개편(2026-12-09) 1회성 수치 전환 (migrateAccount 에서 migrateV < 2 일 때만 1번 실행):
 * - 광역공격: 3% → 4%, 5% → 8%
 * - 2배 데미지: 5% → 5%, 10% → 12%
 * - 철조망: 10% → 10%, 20% → 20% (유지)
 * - 전체공격: 2→2, 3→3, 4→5, 5→6%
 * - 광폭화: 5% → 8%, 10% → 15% (쿨 유지)
 * - 즉사: 1% → 1.5%
 * - 자장가: 1→2, 2→4, 3→6%
 * - 관통: 10% → 15%, 15% → 25%
 * - 멀티샷: 확률 10→10 / 15→20%, 마릿수 3→3 / 4→5 / 5→7
 * - 흉내내기: 3% → 5%, 5% → 10%
 * - 공사중: 감속 40→40 / 50→60 / 60→70% (개수 유지)
 */
export function migrateAbilityV2(a: Ability | null | undefined): Ability | null {
  if (!a) return null
  switch (a.kind) {
    case 'splash': {
      const chanceBp = a.chanceBp === 300 ? 400 : a.chanceBp === 500 ? 800 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'crit': {
      const chanceBp = a.chanceBp === 1000 ? 1200 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'allAttack': {
      const chanceBp = a.chanceBp === 400 ? 500 : a.chanceBp === 500 ? 600 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'frenzy': {
      const chanceBp = a.chanceBp === 500 ? 800 : a.chanceBp === 1000 ? 1500 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'instakill': {
      const chanceBp = a.chanceBp === 100 ? 150 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'lullaby': {
      const chanceBp = a.chanceBp === 100 ? 200 : a.chanceBp === 200 ? 400 : a.chanceBp === 300 ? 600 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'pierce': {
      const chanceBp = a.chanceBp === 1000 ? 1500 : a.chanceBp === 1500 ? 2500 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'multishot': {
      const chanceBp = a.chanceBp === 1500 ? 2000 : a.chanceBp
      const count = a.count === 4 ? 5 : a.count === 5 ? 7 : a.count
      return chanceBp === a.chanceBp && count === a.count ? a : { ...a, chanceBp, count }
    }
    case 'random': {
      const chanceBp = a.chanceBp === 300 ? 500 : a.chanceBp === 500 ? 1000 : a.chanceBp
      return chanceBp === a.chanceBp ? a : { ...a, chanceBp }
    }
    case 'construction': {
      const slowBp = a.slowBp === 5000 ? 6000 : a.slowBp === 6000 ? 7000 : a.slowBp
      return slowBp === a.slowBp ? a : { ...a, slowBp }
    }
    default:
      return a
  }
}

const pct = (bp: number) => `${bp / 100}%`
const sec = (ms: number) => `${ms / 1000}초`
export const STAT_NAMES: Readonly<Record<BuffStat, string>> = { atk: '공격력', range: '사거리', speed: '공속', agility: '명중률', resist: '저항', all: '전체' }

function levelText(stat: BuffStat, level: number): string {
  const one = (s: Exclude<BuffStat, 'all'>) => {
    const v = levelBonus(s, level)
    return `${STAT_NAMES[s]} +${v}`
  }
  return stat === 'all' ? (['atk', 'range', 'speed', 'agility', 'resist'] as const).map(one).join(', ') : one(stat)
}

export function abilityDesc(a: Ability): string {
  const cd = ABILITY_COOLDOWN_MS[a.kind]
  const tail = cd ? ` (쿨타임 ${sec(cd)})` : ''
  switch (a.kind) {
    case 'stun':
      return `${pct(a.chanceBp)} 확률로 ${sec(a.durationMs)} 스턴 (쿨타임 없음, 풀린 뒤 ${sec(STUN_IMMUNE_MS)} 면역)`
    case 'splash':
      return `${pct(a.chanceBp)} 확률로 맞힌 자리 중심 ${SPLASH_RADIUS * 2 + 1}×${SPLASH_RADIUS * 2 + 1} 광역공격`
    case 'crit':
      return `${pct(a.chanceBp)} 확률로 2배 데미지 (피해 = 공격력×2 − 방어력)`
    case 'obstacle':
      return `${pct(a.chanceBp)} 확률로 길 무작위 칸에 ${
        a.obstacle === 'damage' ? `철조망 ${a.count ?? 1}개 (슬라임이 처음 밟을 때 ${pct(SPIKE_HIT_BP)} 확률로 최대 체력의 ${pct(a.amountBp)}, 마리마다 한 번, 판 전체 최대 ${SPIKE_MAX}개)` : `공사중 구역 ${a.count ?? 1}개 (들어갈 때 ${pct(SWAMP_HIT_BP)} 확률로 지나가는 동안 속도 −${pct(a.amountBp)}, 판 전체 최대 ${SWAMP_MAX}개)`
      } · 판당 1회`
    case 'knockback':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임을 ${a.cells}칸 뒤로 밀어냄 (왕은 ${KNOCK_BOSS_CELLS}칸 · 밀리는 동안은 또 안 밀림)`
    case 'blast':
      return `맞힌 슬라임이 ${sec(BLAST_WINDOW_MS)} 안에 죽으면 그 자리 ${a.radius * 2 + 1}×${a.radius * 2 + 1} 의 다른 슬라임 모두 최대 체력의 ${pct(a.pctBp)} 피해 (방어 무시 · 왕도 · 폭발로 죽은 슬라임은 다시 안 터짐)`
    case 'mine':
      return `${pct(a.chanceBp)} 확률로 길 무작위 칸에 지뢰 ${a.count}개 (슬라임이 처음 밟으면 그 자리 3×3 슬라임 모두 최대 체력의 ${pct(a.amountBp)} — 방어 무시, 지뢰마다 마리당 한 번, 판 전체 최대 ${MINE_MAX}개) · 판당 1회`
    case 'construction':
      return `${pct(a.chanceBp)} 확률로 길 무작위 칸에 공사중 구역 ${a.count}개 (들어갈 때 ${pct(SWAMP_HIT_BP)} 확률로 지나가는 동안 속도 −${pct(a.slowBp)}, 판 전체 최대 ${SWAMP_MAX}개) · 판당 1회`
    case 'recall':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임을 출발지로 (쿨타임 ${sec(a.cooldownMs ?? 18_000)})`
    case 'teamLevel': {
      const tcd = a.cooldownMs ?? (a.stat === 'all' ? 8000 : 12_000)
      return `${pct(a.chanceBp)} 확률로 ${sec(TEAM_LEVEL_MS)} 동안 아군 전체 레벨 +${a.level}: ${levelText('all', a.level)} (중첩 없음, 쿨타임 ${sec(tcd)})`
    }
    case 'allAttack':
      return `${pct(a.chanceBp)} 확률로 맵에 있는 슬라임 전체 공격 (피해 = 공격력 − 방어력)${tail}`
    case 'poison':
      return `${pct(a.chanceBp)} 확률로 맹독: 죽을 때까지 1초마다 공격력의 ${pct(a.pctBp)} (방어 무시, 슬라임당 한 번)`
    case 'boostAll':
      return `공격력·사거리·공속·명중률·저항 모두 × ${a.mulBp / 10000}, 반올림 (최대를 넘을 수 있음, 봉인되면 원래 값)`
    case 'frenzy':
      return `${pct(a.chanceBp)} 확률로 ${sec(FRENZY_MS)} 동안 공속 2배 · 명중률 2배 (쿨타임 ${sec(a.cooldownMs)})`
    case 'hawkeye':
      return `사거리 +${a.plus} (항상, 봉인되면 원래 사거리)`
    case 'hypnosis':
      return `${pct(a.chanceBp)} 확률로 최면: 때린 슬라임이 ${HYPNOSIS_CELLS}칸 뒤로 갔다가 다시 옴 (슬라임당 한 번)`
    case 'instakill':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임 즉사 (왕에겐 안 통함)`
    case 'iceTile':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임이 있는 칸의 슬라임 모두 ${sec(ICE_TILE_MS)} 얼림 (쿨타임 ${sec(a.cooldownMs ?? 3000)})`
    case 'lullaby':
      return `${pct(a.chanceBp)} 확률로 슬라임 모두 ${sec(LULLABY_MS)} 잠듦 (${LULLABY_WAKE_HITS}대 맞으면 깸)${tail}`
    case 'agiCopy':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임의 회피를 ${sec(AGI_COPY_MS)} 동안 내 명중률에 더함${tail}`
    case 'pierce':
      return `${pct(a.chanceBp)} 확률로 관통: 병사 → 맞은 슬라임 방향 레이저가 판 끝까지 양쪽으로 — 레이저가 지나가는 칸의 슬라임 모두 피해 (피해 = 공격력 − 방어력, 슬라임마다 명중 판정)`
    case 'multishot':
      return `${pct(a.chanceBp)} 확률로 멀티샷: 사거리 안 슬라임을 최대 ${a.count}마리 함께 공격 (맞힌 대상 포함, 슬라임마다 명중 판정, 피해 = 공격력 − 방어력)`
    case 'mark':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임에 표적 (공격력 × ${(a.mulBp ?? 10_000) / 10000}배): 그 슬라임이 죽거나 통과할 때까지 사거리와 상관없이 그것만 공격 (표적이 있는 동안 다시 안 걸림)`
    case 'random':
      return `${pct(a.chanceBp)} 확률로 흉내내기: 광역·2배 데미지·맹독·최면·즉사·관통·멀티샷 중 하나를 가장 낮은 수치로 씀`
    case 'squareRange':
      return `사거리 모양이 네모 (사거리 1 = 3×3 · 2 = 5×5 · 3 = 7×7 · 4 = 9×9 · 5 = 11×11, 항상). 레벨업·사기 충전으로 오른 사거리도 네모 (봉인되면 원래 마름모)`
    case 'danger':
      return `${pct(a.chanceBp)} 확률로 길 무작위 빈칸에 위험지역 1칸: 판 끝까지 그 칸의 슬라임은 모든 병사의 공격이 무조건 명중 (판당 1회, 판 전체 최대 ${DANGER_MAX}칸)`
    case 'goldSpoon':
      return `전투 효과 없음. 출전해서 탄을 깨면 탄 골드 × ${a.mulBp / 10000} (금수저가 여럿이면 가장 높은 것 하나)`
    case 'checkpoint':
      return `${pct(a.chanceBp)} 확률로 길 무작위 빈칸에 검문 차단기 ${a.count}개: 지나가는 슬라임마다 ${pct(CHECKPOINT_HIT_BP)} 확률로 ${sec(CHECKPOINT_MS)} 멈추고 그동안 방어·회피·속도 절반 (판당 1회, 판 전체 최대 ${CHECKPOINT_MAX}개, 보스도)`
    case 'chill':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임 이동 속도 −${pct(a.slowBp)}, ${sec(CHILL_MS)} 동안 (여러 번이면 센 쪽 하나, 공사중과도 센 쪽 하나). 슬라임의 얼림에 안 걸림${tail}`
    case 'scatter':
      return `평타 공격력 ${pct(a.mainBp)} · 맞힌 슬라임 둘레 ${SCATTER_RADIUS * 2 + 1}×${SCATTER_RADIUS * 2 + 1} 슬라임 모두 공격력 ${pct(a.splashBp)} 피해 (피해 = 공격력×% − 방어력, 명중할 때만 둘레 피해, 항상, 봉인되면 원래 평타)`
    case 'shock':
      return `${pct(a.chanceBp)} 확률로 벼락 발동: 평타와 따로 때린 슬라임 지금 체력의 ${pct(a.pctBp)}를 더 깎음 (방어 무시, 왕도, 빗나가도 발동)`
    case 'armorBreak':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임 방어력 −${pct(a.amountBp)}, ${sec(ARMOR_BREAK_MS)} 동안 (여러 번이면 센 쪽 하나, 왕도, 빗나가도 발동, 슬라임 회피로 저항)`
    case 'curse':
      return `${pct(a.chanceBp)} 확률로 때린 슬라임 약점 노출: ${sec(CURSE_MS)} 동안 병사에게 받는 피해 × ${a.mulBp / 10000} (여러 번이면 센 쪽 하나, 왕도, 빗나가도 발동, 슬라임 회피로 저항)`
    case 'heavyStrike':
      return `사거리 1칸 · 공속 1. 명중한 평타 피해 = 공격력 × ${a.multiplier} − 슬라임 방어력. 호크아이 보너스(+1/+2/+3칸)를 더하면 사거리가 2/3/4칸이 돼요. 슬롯 순서는 상관없어요. 봉인 중에는 원래 평타로 돌아가요.`
    case 'ghost':
      return `출전 인원에 세지 않아요 (한 명 더 출전, 깍두기가 여럿이면 한 명만). 다른 효과 없음`
  }
}

/**
 * 출전 인원 (2026-12-01 spec 24 깍두기): 배치된 병사 수 − (깍두기가 하나라도 있으면 1).
 * 화면·판정·자동 배치가 모두 이걸로 셈
 */
export function deployCount(units: readonly { id: string; ability: Ability | null; ability2?: Ability | null }[], ids: readonly string[]): number {
  const set = new Set(ids)
  const ghost = units.some((u) => set.has(u.id) && (u.ability?.kind === 'ghost' || u.ability2?.kind === 'ghost'))
  // 병사만 셈 — 구조물(structures.ts) 등 병사가 아닌 id 는 인원 밖 (2026-12-15)
  return units.filter((u) => set.has(u.id)).length - (ghost ? 1 : 0)
}
