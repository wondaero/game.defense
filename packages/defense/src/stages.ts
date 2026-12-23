import type { AbilityKind } from './abilities.ts'
import { MAP_DEFS } from './maps.ts'
import { MAP_ORDER } from './mapOrder.ts'
import { seedFromString, Rng } from './rng.ts'
import { BOSS_HP_BP, STAGE_HP_BP } from './stageHp.ts'

/**
 * 탄(스테이지) = 웨이브 하나. 1~100탄 + 101탄부터 무한. 같은 탄 번호면 항상 같은 구성 (공유 기록 검증용).
 *
 * 난이도 (2026-11-26 사용자 결정):
 * - 마릿수·방어·민첩·속도·몬스터 능력은 공식
 * - **체력은 기준 덱(reference.ts)으로 보정한 표**(stageHp.ts, `npm run calibrate` 로 생성):
 *   n탄 체력 = n탄 기준 덱(특수능력 없는 10명, 1탄 최하 → 70탄 최고)이 목숨 절반을 남기고 겨우 깨는 최대 체력
 * - 71탄부터(무한 포함) 70탄 체력에서 탄마다 +3% (능력치 최고 덱도 특수능력 없이는 못 깸)
 */

/**
 * 몬스터 12종 (사용자 docs/spec, 2026-11-27): 능력치 4가지(체력·방어·민첩·속도) 조합
 * 보통 1 + 한 가지 높은 4 + 두 가지 높은 6 = 11 + 보스(3가지 이상 섞음) = 12
 */
export type MonsterId =
  | 'normal'
  | 'hp'
  | 'armor'
  | 'agi'
  | 'spd'
  | 'hp_armor'
  | 'hp_agi'
  | 'hp_spd'
  | 'armor_agi'
  | 'armor_spd'
  | 'agi_spd'
  | 'boss'
/** 몬스터 능력치 특성 */
export type MonsterTrait = 'hp' | 'armor' | 'agi' | 'spd'
export const MONSTER_TRAITS: readonly MonsterTrait[] = ['hp', 'armor', 'agi', 'spd']
export const TRAIT_NAMES: Readonly<Record<MonsterTrait, string>> = { hp: '체력', armor: '방어', agi: '회피', spd: '속도' }
/** 몬스터 특수능력 (사용자 작성 docs/spec 1~8번 + 예전 단단해지기) */
export type MonsterAbilityKind = 'freeze' | 'fullHeal' | 'groupHeal' | 'haste' | 'blink' | 'invincible' | 'scatter' | 'weaken' | 'armorUp' | 'seal' | 'agiSteal' | 'absorb' | 'split' | 'headset' | 'siren' | 'portal' | 'safeZone' | 'cleanse' | 'selfCleanse' | 'banana' | 'giant' | 'decoy' | 'revive' | 'bigRevive' | 'reflect' | 'rescue' | 'bigScatter' | 'letterOff' | 'whiten' | 'campZone' | 'groupBlink'

/** 몬스터 종류의 기본값 (1탄 기준) */
export interface MonsterBase {
  id: MonsterId
  name: string
  hp: number
  armor: number
  /** 민첩. 내 명중률 = 내 민첩 ÷ (내 민첩 + 몬스터 민첩) */
  agility: number
  /** 1초에 가는 거리 (1000 = 1초에 1칸) */
  speed: number
  /** 출구까지 가면 깎이는 목숨 */
  leak: number
  /** 높은 능력치 (그림의 소품도 이걸로 정함: 체력 = 배낭, 방어 = 갑옷, 민첩 = 깃털 모자, 속도 = 운동화) */
  traits: MonsterTrait[]
  color: string
  size: number
}

/**
 * 기본 능력치 (*임시*, 2026-11-27). 체력은 종류끼리의 비율이고 실제 체력은 탄별 배율(stageHpBp)을 곱함.
 * - 한 가지만 높으면 크게, 두 가지면 둘 다 중간쯤 높게
 * - 빠르거나 민첩한 종류는 체력이 낮고, 체력·방어가 높은 종류는 느림 (서로 대가)
 */
export const MONSTER_BASES: Readonly<Record<MonsterId, MonsterBase>> = {
  normal: { id: 'normal', name: '보통', hp: 60, armor: 2, agility: 5, speed: 1000, leak: 1, traits: [], color: '#7cb342', size: 0.22 },
  hp: { id: 'hp', name: '튼튼이', hp: 140, armor: 2, agility: 5, speed: 850, leak: 1, traits: ['hp'], color: '#a1887f', size: 0.27 },
  armor: { id: 'armor', name: '단단이', hp: 70, armor: 7, agility: 4, speed: 850, leak: 1, traits: ['armor'], color: '#90a4ae', size: 0.24 },
  agi: { id: 'agi', name: '날렵이', hp: 50, armor: 2, agility: 10, speed: 1000, leak: 1, traits: ['agi'], color: '#4db6ac', size: 0.21 },
  spd: { id: 'spd', name: '날쌘돌이', hp: 40, armor: 1, agility: 6, speed: 1800, leak: 1, traits: ['spd'], color: '#ffd54f', size: 0.19 },
  hp_armor: { id: 'hp_armor', name: '철벽이', hp: 110, armor: 5, agility: 4, speed: 750, leak: 2, traits: ['hp', 'armor'], color: '#78909c', size: 0.28 },
  hp_agi: { id: 'hp_agi', name: '끈질이', hp: 95, armor: 2, agility: 8, speed: 900, leak: 1, traits: ['hp', 'agi'], color: '#81c784', size: 0.25 },
  hp_spd: { id: 'hp_spd', name: '돌진이', hp: 80, armor: 1, agility: 5, speed: 1400, leak: 1, traits: ['hp', 'spd'], color: '#ff8a65', size: 0.24 },
  armor_agi: { id: 'armor_agi', name: '방패꾼', hp: 60, armor: 5, agility: 8, speed: 900, leak: 1, traits: ['armor', 'agi'], color: '#9575cd', size: 0.23 },
  armor_spd: { id: 'armor_spd', name: '기사', hp: 50, armor: 5, agility: 5, speed: 1400, leak: 1, traits: ['armor', 'spd'], color: '#64b5f6', size: 0.22 },
  agi_spd: { id: 'agi_spd', name: '바람이', hp: 40, armor: 1, agility: 8, speed: 1500, leak: 1, traits: ['agi', 'spd'], color: '#f06292', size: 0.19 },
  boss: { id: 'boss', name: '보스', hp: 700, armor: 5, agility: 6, speed: 700, leak: 5, traits: [], color: '#e53935', size: 0.36 },
}

/** 보스에 섞이는 특성 하나당 올라가는 양 (*임시*) */
export const BOSS_TRAIT_BONUS = { hpBp: 14_000, armor: 3, agility: 3, speedBp: 13_000 } as const

/**
 * 종류가 처음 나오는 탄 (*임시*). 보통 → 한 가지 높은 4종 → 20탄부터 두 가지 높은 6종
 * 처음 나오는 탄엔 그 종류가 꼭 섞임 (새 몬스터 소개)
 */
export const MONSTER_UNLOCK: readonly [MonsterId, number][] = [
  ['normal', 1],
  ['spd', 3],
  ['armor', 6],
  ['hp', 9],
  ['agi', 12],
  ['hp_armor', 20],
  ['armor_spd', 24],
  ['hp_spd', 28],
  ['agi_spd', 32],
  ['armor_agi', 36],
  ['hp_agi', 40],
]

/**
 * 몬스터 특수능력. 모두 **캐릭에게 공격받을 때(빗나가도) 판정** (2026-11-26 사용자 결정).
 * - chanceBp: 발동 확률 / cooldownMs: 쿨타임 / uses: 몬스터 한 마리당 횟수 (0 = 제한 없음)
 * - 캐릭에게 거는 것(얼리기·날려 보내기·약화)은 캐릭이 민첩으로 피할 수 있음
 */
export interface MonsterAbilityDef {
  name: string
  icon: string
  chanceBp: number
  cooldownMs: number
  durationMs: number
  uses: number
}

export const MONSTER_ABILITIES: Readonly<Record<MonsterAbilityKind, MonsterAbilityDef>> = {
  // 1. 30% 확률로 주변 3×3 캐릭 1초 얼림 / 쿨 2초
  freeze: { name: '얼리기', icon: '❄', chanceBp: 3000, cooldownMs: 2000, durationMs: 1000, uses: 0 },
  // 2. 20% 확률로 체력 완전 회복 / 판당 1회
  fullHeal: { name: '완전 회복', icon: '✚', chanceBp: 2000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 3. 몬스터 전체 최대 체력 10% 회복 / 판당 1회 (확률은 spec 에 없어 *임시* 10%)
  groupHeal: { name: '전체 회복', icon: '♥', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 4. 10% 확률로 이동속도 2배 / 판당 1회 (지속 *임시* 3초)
  haste: { name: '질주', icon: '»', chanceBp: 1000, cooldownMs: 0, durationMs: 3000, uses: 1 },
  // 5. 10% 확률로 앞으로 3칸 순간이동 / 판당 2회
  blink: { name: '순간이동', icon: '↯', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 2 },
  // 6. 5% 확률로 2초 무적 / 쿨 10초
  invincible: { name: '무적', icon: '★', chanceBp: 500, cooldownMs: 10_000, durationMs: 2000, uses: 0 },
  // 7. 3% 확률로 때린 캐릭을 무작위 빈칸으로 / 쿨 5초
  scatter: { name: '날려 보내기', icon: '⤴', chanceBp: 300, cooldownMs: 5000, durationMs: 0, uses: 0 },
  // 8. 10% 확률로 때린 캐릭 5초간 공속·명중률 절반 / 쿨 20초
  weaken: { name: '약화', icon: '↓', chanceBp: 1000, cooldownMs: 20_000, durationMs: 5000, uses: 0 },
  // 9. (예전) 맞으면 3초간 방어력 + / 쿨 10초
  armorUp: { name: '단단해지기', icon: '◆', chanceBp: 10_000, cooldownMs: 10_000, durationMs: 3000, uses: 0 },
  // 10. 20% 확률로 때린 캐릭 3초 봉인(특수능력 발동 안 됨 · 강화 효과도 꺼짐) / 쿨 10초 (2026-11-27)
  seal: { name: '봉인', icon: '⊘', chanceBp: 2000, cooldownMs: 10_000, durationMs: 3000, uses: 0 },
  // 11. 때린 캐릭 민첩을 3초간 1로 만들고 뺏은 만큼 자기 민첩에 더함 / 쿨 10초 (2026-11-28, spec 20% → 추천대로 10%, 민첩으로 피함)
  agiSteal: { name: '명중률 빼앗기', icon: '⇄', chanceBp: 1000, cooldownMs: 10_000, durationMs: 3000, uses: 0 },
  // 12. 1초 동안 받는 피해를 모두 체력으로 (최대 체력까지) / 쿨 10초
  absorb: { name: '흡수', icon: '◎', chanceBp: 1000, cooldownMs: 10_000, durationMs: 1000, uses: 0 },
  // 13. 분열: 현재 체력을 반씩 나눠 두 마리 (나온 쪽은 능력 없음, 왕은 안 가짐) / 마리당 1회
  split: { name: '분열', icon: '◐', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 14. 헤드셋 (2026-11-29 spec): 자장가 면역 — 항상 (발동 없음)
  headset: { name: '헤드셋', icon: '♫', chanceBp: 0, cooldownMs: 0, durationMs: 0, uses: 0 },
  // 15. 사이렌 (spec 20% · 4배): 맞으면 1.5초 동안 이동속도 4배 / 마리당 1회 (시간·횟수 2026-11-29 사용자)
  siren: { name: '사이렌', icon: '!', chanceBp: 2000, cooldownMs: 0, durationMs: 1500, uses: 1 },
  // 16. 차원이동 (spec 사다리 → 2026-11-29 사용자): 맞으면 5% 확률로 지금 칸에 입구, PORTAL_CELLS 칸 앞에 출구 블랙홀
  //     → 판이 끝날 때까지 모든 슬라임이 입구에 닿으면 바로 출구로 / 마리당 1회 · 한 판 최대 PORTAL_MAX(2)개
  portal: { name: '차원이동', icon: '◉', chanceBp: 500, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 20. 바나나 껍질 (spec, 2026-11-30): 맞으면 10% 확률로 길의 빈 칸 중 무작위에 바나나 껍질 — 판 끝까지 남는 구조물. 밟은 슬라임은 BANANA_CELLS 칸 동안 이속 1.3배(다시 밟으면 새로 3칸), 슬라임당 1회, 한 판 최대 BANANA_MAX 개
  banana: { name: '바나나 껍질', icon: '◖', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 17. 안전공간 (2026-11-30 spec): 맞으면 10% 확률로 지금 칸이 판 끝까지 안전칸 — 그 칸의 슬라임은 병사 사거리에서 빠지고 모든 피해·새 특수능력 안 받음 / 마리당 1회
  safeZone: { name: '안전공간', icon: '⛨', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 18. 정화 (spec): 맞으면 3% 확률로 판 위 슬라임 모두의 스턴·빙결·잠·맹독·최면 풀림 + 표적 지워짐 / 마리당 1회
  cleanse: { name: '모두정화', icon: '✧', chanceBp: 300, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 19. 자가정화 (spec, 2026-11-30 이름 확정): 맞으면 10% 확률로 자기에게 걸린 스턴·빙결·잠·맹독·최면·표적을 풂 / 쿨타임 5초 (2026-11-30 시뮬레이션 보고 결정)
  selfCleanse: { name: '자가정화', icon: '↯', chanceBp: 1000, cooldownMs: 5000, durationMs: 0, uses: 0 },
  // 21. 거대화 (2026-12-04 사용자): 맞으면 10% 확률로 2초 동안 체력(지금·최대)·방어·민첩·속도 × GIANT_MUL_BP, 끝나면 체력 ÷ 같은 배율 / 쿨 20초 · 보스는 안 가짐
  // 22. 미끼 (2026-12-11 사용자): 맞으면 10% 확률로 미끼 — 죽거나 빠져나갈 때까지 방어 × DECOY_ARMOR_BP, 미끼가 사거리에 닿는 병사는 미끼만 공격.
  //     판 위에 미끼는 하나만 (지금 미끼가 없어져야 다음). 왕도 가짐 (시뮬레이션: 보스 탄 50→43%)
  decoy: { name: '미끼', icon: '⇩', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 0 },
  giant: { name: '거대화', icon: '⬤', chanceBp: 1000, cooldownMs: 20_000, durationMs: 2000, uses: 0 },
  // 23·24. 부활 · 강한 부활 (2026-12-15 사용자: 두 가지 다): 죽을 때 확률로 그 자리에서 최대 체력의 REVIVE_HP_BP / BIG_REVIVE_HP_BP 로 되살아남.
  //     확률은 탄 따라 안 오름(FIXED_CHANCE_MONSTER_ABILITIES) · 마리당 1회 · 저항 없음 · 왕도. 둘 다 가지면 강한 부활 먼저 굴리고 부활은 한 번만
  revive: { name: '부활', icon: '↺', chanceBp: 500, cooldownMs: 0, durationMs: 0, uses: 1 },
  bigRevive: { name: '강한 부활', icon: '↺', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 25. 반사 (2026-12-15 사용자): 병사의 스턴·빙결이 이 슬라임에 걸릴 때 30%(탄 따라 오름) 확률로 튕겨 그 병사가 같은 시간 멈춤 (스턴 = 스턴 시간, 빙결 = 1초).
  //     병사 저항으로 막을 수 있음 · 왕도. 시뮬레이션: 스턴 덱 37→27%(능력 없는 덱 29% 수준), 다른 덱엔 영향 없음
  reflect: { name: '반사', icon: '◇', chanceBp: 3000, cooldownMs: 0, durationMs: 0, uses: 0 },
  rescue: { name: '응급처치', icon: '+', chanceBp: 2000, cooldownMs: 3000, durationMs: 1000, uses: 0 },
  // 26. 더 날려 보내기 (2026-12-20 사용자): 날려 보내기와 같은 3% · 쿨 5초 — 때린 병사 둘레 3×3(자기 포함) 병사·알파벳 병사를 모두 무작위 빈칸으로.
  //     저항은 때린 병사로 한 번(얼리기처럼 터지면 범위 안 모두) · 빈칸은 한 칸씩 꺼내 줘서 겹치지 않음, 모자라면 남은 병사는 제자리.
  //     시뮬레이션(날려 보내기 붙은 28~100탄): 기술 없음 29.1% · 날려 보내기 24.2 · 더 날려 보내기 20.8 (판당 2.6번 · 한 번에 2.5명)
  bigScatter: { name: '더 날려 보내기', icon: '⇈', chanceBp: 300, cooldownMs: 5000, durationMs: 0, uses: 0 },
  // 27. 글자 끄기 (2026-12-20 사용자: 20% → 10%·5% 가능, 지속·쿨은 맡김): 맞으면 10% 확률로 때린 사령관의 알파벳을 2초 동안 끔 → 그 글자가 든 단어가 꺼짐 / 쿨 5초.
  //     글자 없는 병사가 때리면 안 터짐(쿨 안 씀) · 저항으로 막음. 시뮬레이션(사령관 CRITICAL+BUFF 덱, 160~166탄, 모든 슬라임에 붙인 최악): 단어 40% → 10%·2초·쿨5 27.5% (단어 없음 6%)
  letterOff: { name: '글자 끄기', icon: '⌫', chanceBp: 1000, cooldownMs: 5000, durationMs: 2000, uses: 0 },
  // 28. 하얗게 만들기 (2026-12-23 사용자): 때린 병사 능력치를 하얀 병사 수준(WHITE_STATS)으로, 원래 더 낮은 값은 그대로 · 특수능력은 그대로 · 저항으로 막음
  whiten: { name: '하얗게 만들기', icon: '○', chanceBp: 1000, cooldownMs: 10_000, durationMs: 2000, uses: 0 },
  // 29. 구조물 점거 (2026-12-23 사용자): 길 위 구조물 칸에 들어서면 확률로 그 칸이 안전지대 — 기존 안전공간과 따로 한 판 CAMP_ZONE_MAX 칸 · 마리당 1회
  campZone: { name: '구조물 점거', icon: '⚑', chanceBp: 2000, cooldownMs: 0, durationMs: 0, uses: 1 },
  // 30. 단체 순간이동 (2026-12-23 사용자): 순간이동과 같은데 같은 칸과 앞뒤 1칸의 슬라임 모두 앞으로 BLINK_CELLS 칸 (10% · 마리당 2회, 순간이동보다 조금 세게 — 시뮬 54→25%, 순간이동 31%)
  groupBlink: { name: '단체 순간이동', icon: '⇶', chanceBp: 1000, cooldownMs: 0, durationMs: 0, uses: 2 },
}
/** 단체 순간이동: 맞은 슬라임 칸 앞뒤 몇 칸까지 · 같이 옮겨진 슬라임이 이 기술을 못 쓰는 시간 (2026-12-23 사용자) */
export const GROUP_BLINK_REACH = 1
export const GROUP_BLINK_LOCK_MS = 10_000
/** 하얗게 만들기: 보통 하얀 병사 (reference.ts 와 같은 값) */
export const WHITE_STATS = { atk: 15, range: 1, attackSpeed: 2, agility: 7, resist: 4 } as const
/** 구조물 점거로 생기는 안전지대 한 판 최대 (기존 안전공간 SAFE_ZONE_MAX 와 따로) */
export const CAMP_ZONE_MAX = 2
/** 부활 체력 (최대 체력의 basis point): 부활 30% · 강한 부활 50% */
export const REVIVE_HP_BP = 3000
export const BIG_REVIVE_HP_BP = 5000
/** 탄 따라 확률이 오르지 않는 슬라임 기술 (2026-12-14 사용자: 부활 5% 고정) */
export const FIXED_CHANCE_MONSTER_ABILITIES: readonly MonsterAbilityKind[] = ['revive', 'bigRevive', 'rescue']
/** 미끼 방어력 배율 (2026-12-11 사용자: 시뮬레이션 ×1.2 = 거의 효과 없음, ×1.5 = 안전공간·거대화쯤 → ×1.5) */
export const DECOY_ARMOR_BP = 15_000
/** 거대화 배율 (2026-12-04 사용자: 1.5배 — 시뮬레이션: 무적의 절반쯤, 2배면 무적과 같음). 그림도 이 배율로 커짐 */
export const GIANT_MUL_BP = 15_000

/** 판정 순서 (한 공격에 여러 능력이 있으면 이 순서로 굴림 → 결정성) */
export const MONSTER_ABILITY_KINDS: readonly MonsterAbilityKind[] = [
  'invincible',
  'absorb',
  'fullHeal',
  'groupHeal',
  'haste',
  'blink',
  'split',
  'freeze',
  'scatter',
  'weaken',
  'seal',
  'agiSteal',
  'armorUp',
  'siren',
  'portal',
  'headset',
  'safeZone',
  'cleanse',
  'selfCleanse',
  'banana',
  'giant',
  'decoy',
  'revive',
  'bigRevive',
  'reflect',
  'rescue',
  'bigScatter',
  'letterOff',
  'whiten',
  'campZone',
  'groupBlink',
]
/** 맞을 때 굴리지 않는 능력 (항상 켜져 있거나 다른 때 굴림: 부활 = 죽을 때, 반사 = 스턴·빙결이 걸릴 때) */
export const PASSIVE_MONSTER_ABILITIES: readonly MonsterAbilityKind[] = ['headset', 'revive', 'bigRevive', 'reflect', 'rescue', 'campZone']
/**
 * 차원이동 한 판 최대 개수 (2026-12-20 사용자): 무한 300탄(전체 460탄)부터 무한 100탄마다 +1, 최대 PORTAL_MAX_CAP.
 * 무한 299탄까지 PORTAL_MAX(2) · 무한 300~399탄 3 · 400~499탄 4 · 500탄~ 5
 */
export const PORTAL_MAX_CAP = 5
export function portalMaxAt(stage: number): number {
  const inf = stage - LAST_NORMAL_STAGE
  return inf >= 300 ? Math.min(PORTAL_MAX_CAP, Math.floor(inf / 100)) : PORTAL_MAX
}
/** 차원이동: 입구에서 출구까지 칸 수 (*임시* 3칸, 출구 칸 바로 앞까지만) */
export const PORTAL_CELLS = 3
/** 차원이동: 한 판에 생기는 통로 최대 개수 (2026-12-02 사용자: 예전엔 상한이 없어 한 판 2~5개 · 길 40~60% 를 건너뛰어 그 탄만 못 깸) */
export const PORTAL_MAX = 2
/** 바나나 껍질: 밟으면 이 칸 수만큼 이속 BANANA_SPEED_BP (1.3배) — 질주·사이렌과 곱함 */
export const BANANA_CELLS = 3
export const BANANA_SPEED_BP = 13_000 // 2026-11-30 시뮬레이션 보고 1.5배 → 1.3배 (사용자 결정)
/** 한 판에 놓일 수 있는 바나나 최대 개수 (*임시*, 판 끝까지 남아 쌓이면 너무 셈 — 시뮬레이션) */
export const BANANA_MAX = 3
/** 사이렌 속도 배율 */
export const SIREN_SPEED_MUL = 4
/** 안전공간: 한 판 최대 칸 수 (*임시*, 계속 남아서 쌓이면 너무 셈) */
export const SAFE_ZONE_MAX = 2
/** 왕(보스)은 갖지 않는 능력 */
/** 거대화(2026-12-04): 보스에 붙이면 보스 탄 깨는 비율이 20~25%p 떨어져서 뺌 */
export const NOT_FOR_BOSS: readonly MonsterAbilityKind[] = ['split', 'giant']
/**
 * 슬라임 한 마리 기술 3개 (2026-12-21 사용자): 무한 1000탄(= 전체 1160탄)부터. 그 전엔 70탄부터 2개
 * 3개째는 STRONG_MONSTER_ABILITIES 를 뺀 약한 기술에서만 뽑음 (센 기술 3개가 한 마리에 겹쳐 그 탄만 튀지 않게)
 */
export const THIRD_SKILL_STAGE = 1160 // LAST_NORMAL_STAGE(160) + 1000 — 아래에서 선언돼 숫자로
/**
 * 센 슬라임 기술 — npm run skill -- --rank (2026-12-21, 모든 슬라임에 붙였을 때 진행도 -10%p 이상 깎는 것)
 * + 차원이동(모든 슬라임에 붙이면 상한 때문에 약해 보이지만 실제 붙은 탄에선 깨는 비율을 크게 깎음, 2026-12-02 시뮬)
 */
export const STRONG_MONSTER_ABILITIES: readonly MonsterAbilityKind[] = ['groupHeal', 'bigScatter', 'absorb', 'armorUp', 'invincible', 'weaken', 'agiSteal', 'giant', 'scatter', 'siren', 'blink', 'portal', 'groupBlink', 'whiten']

/** 얼었다 풀린 캐릭은 이 시간 동안 다시 얼지 않음 (계속 얼어 있는 것 방지, *임시*) */
export const FREEZE_IMMUNE_MS = 3000
/** 순간이동 거리 (칸) */
export const BLINK_CELLS = 3
/** 전체 회복량 (최대 체력의 basis point) */
export const GROUP_HEAL_BP = 1000

/** 이 탄에서 실제로 쓰는 몬스터 능력치 */
export interface MonsterSpec {
  id: MonsterId
  name: string
  /** 중력: 체력·방어·회피·단단해지기가 10^gravity 로 나눠진 값 (실제 = 값 × 10^gravity). 없으면 0 */
  gravity?: number
  hp: number
  armor: number
  agility: number
  speed: number
  leak: number
  abilities: MonsterAbilityKind[]
  /** 단단해지기: 올라가는 방어력 */
  armorUpAmount: number
  /** 높은 능력치 (보스는 탄마다 섞인 것) — 그림의 소품 */
  traits: MonsterTrait[]
  /** 이 캐릭 특수능력에 안 걸림 (몬스터 성질, 아직 쓰는 탄 없음) */
  immunities: AbilityKind[]
  color: string
  size: number
}

export interface StageGroup {
  monster: MonsterId
  count: number
  delayMs: number
  intervalMs: number
}

export interface StageDef {
  stage: number
  mapId: string
  /** 판 안 확률(명중 등)에 쓰는 시드 */
  seed: number
  monsters: Partial<Record<MonsterId, MonsterSpec>>
  groups: StageGroup[]
  isBoss: boolean
  /** 중력: 체력·방어·회피·위력이 10^gravity 로 나눠져 있음 (실제 값 = 값 × 10^gravity). 없으면 0 */
  gravity?: number
  /** 슬라임 기술 위력 (중력 적용). 없으면 stageSkillPower(stage) */
  skillPower?: number
}

export const LAST_NORMAL_STAGE = 160
/** 101탄부터 체력이 탄마다 오르는 비율 — 2026-12-02 사용자: ×1.025 (1~100탄 보정 표 뒤부터 계속 이어짐, 161탄부터 무한) */
export const HP_GROWTH_AFTER_BP = 10_250
/**
 * 중력 (2026-12-18 사용자): 숫자에 상한을 두지 않고, 값이 커지면 판 계산에서만 양쪽(병사·슬라임)을 같은 10^중력 으로 나눔.
 * 난이도는 그대로 (비율 계산) — 이 탄의 가장 큰 슬라임 값이 GRAVITY_LIMIT 이하가 되는 가장 작은 중력.
 * 1000억: ×10000 bp 계산을 해도 JS 안전 정수(9e15) 안, 유효 숫자 10자리 이상. 공속·사거리·이동속도는 안 나눔
 */
export const GRAVITY_LIMIT = 100_000_000_000n
/** 1~160탄 슬라임 기술 위력 기본값 (저항 차단 공식: 병사 저항 / (병사 저항 + 슬라임 위력)) */
export const BASE_SKILL_POWER = 20

const INF_SCALE_UNIT = 1_000_000n
/** 무한 탄 복리 배수 (×1e6 고정소수, 상한 없음). 탄마다 한 번씩만 계산해 둠 */
const infMulCache: bigint[] = [INF_SCALE_UNIT]
function infMulScaled(n: number): bigint {
  const k = Math.max(0, n - LAST_NORMAL_STAGE)
  while (infMulCache.length <= k) infMulCache.push((infMulCache[infMulCache.length - 1]! * BigInt(HP_GROWTH_AFTER_BP) + 5000n) / 10_000n)
  return infMulCache[k]!
}
/** 160탄 값을 n탄 실제 값으로 (161탄~ ×1.025 복리, 상한 없음) */
function infScaleBig(base160: number, n: number): bigint {
  if (n <= LAST_NORMAL_STAGE) return BigInt(base160)
  return (BigInt(base160) * infMulScaled(n) + INF_SCALE_UNIT / 2n) / INF_SCALE_UNIT
}
/** n탄 슬라임 기술 위력 실제 값 (1~160탄 = 20 고정, 161탄~ 무한 = 20 × 1.025^(n-160) 복리). 아주 크면 근삿값 — 판 계산은 StageDef.skillPower(중력 적용) */
export const stageSkillPower = (n: number): number => Number(infScaleBig(BASE_SKILL_POWER, n))

/** 10^g (bigint), 자주 쓰는 것만 기억 */
const powCache: bigint[] = [1n]
export function pow10n(g: number): bigint {
  while (powCache.length <= g) powCache.push(powCache[powCache.length - 1]! * 10n)
  return powCache[g]!
}
/** 가장 큰 값이 GRAVITY_LIMIT 이하가 되는 가장 작은 중력 */
export function gravityFor(max: bigint): number {
  let g = 0
  while (max > GRAVITY_LIMIT * pow10n(g)) g++
  return g
}

/**
 * n 탄 체력 배율 (basis point, MONSTER_BASES 기본 체력에 곱함). 표가 없으면(보정 전) 100%
 * 아주 큰 탄은 근삿값 (정확한 값은 stageHpBpBig)
 */
export function stageHpBp(n: number): number {
  return Number(stageHpBpBig(n))
}
/** 표(1~100탄, npm run calibrate)에 있으면 그대로. 그 뒤(무한 탄)는 마지막 10탄 평균에서 탄마다 × HP_GROWTH_AFTER_BP (상한 없음) */
export function stageHpBpBig(n: number): bigint {
  const last = STAGE_HP_BP.length
  if (n <= last || !last) return BigInt(STAGE_HP_BP[Math.min(n, last) - 1] ?? 10_000)
  const tail = STAGE_HP_BP.slice(last - 10, last - 1)
  const normalBase = Math.floor(tail.reduce((s, v) => s + v, 0) / tail.length)
  // 보스 탄도 같은 배율 (2026-11-30: 표의 보스 탄 값 = 보스 뺀 잔몹 기준이라 일반 탄과 같은 눈금)
  return grow(normalHpCache, normalBase, last, n)
}
const normalHpCache: bigint[] = []
const bossHpCache: bigint[] = []
/** from 탄의 bp 에서 탄마다 ×HP_GROWTH_AFTER_BP (내림). cache[k] = from+k 탄 */
const grow = (cache: bigint[], bp: number, from: number, n: number) => {
  if (!cache.length) cache.push(BigInt(bp))
  while (cache.length <= n - from) cache.push((cache[cache.length - 1]! * BigInt(HP_GROWTH_AFTER_BP)) / 10_000n)
  return cache[n - from]!
}

/**
 * 보스 탄의 **보스** 체력 배율 (2026-11-30 사용자: 보스 탄 = 평소 탄 + 보스). 잔몹은 stageHpBp, 보스만 이 값.
 * 표(BOSS_HP_BP, 10·20·…·100탄)는 npm run calibrate 가 만듦: 1~50탄은 5탄 뒤 기준 덱이 겨우 깸, 51~100탄은 무지개 덱의 35% 가 깸.
 * 무한은 마지막 보스 값에서 탄마다 × HP_GROWTH_AFTER_BP (잔몹과 같이)
 */
export function bossHpBp(n: number): number {
  return Number(bossHpBpBig(n))
}
export function bossHpBpBig(n: number): bigint {
  const k = Math.floor(n / 10)
  if (k >= 1 && k <= BOSS_HP_BP.length) return BigInt(BOSS_HP_BP[k - 1]!)
  if (!BOSS_HP_BP.length) return stageHpBpBig(n)
  return grow(bossHpCache, BOSS_HP_BP[BOSS_HP_BP.length - 1]!, BOSS_HP_BP.length * 10, n)
}

/** 탄이 오를수록 슬라임 기술이 더 자주 터짐 (2026-12-01 사용자 확정, 비례): 기본 확률 × (1 + 탄/200), 최대 100%. 예) 30% → 100탄 45% */
export const SKILL_STAGE_DIV = 200
export const monsterSkillChanceBp = (baseBp: number, stage: number) => Math.min(10_000, Math.floor((baseBp * (SKILL_STAGE_DIV + Math.max(0, stage))) / SKILL_STAGE_DIV))

/** 슬라임 기술 설명. stage 를 주면 그 탄의 실제 확률(탄 따라 오른 값)로 — 기본과 다르면 "(기본 N%)" 를 붙임 */
export function monsterAbilityDesc(kind: MonsterAbilityKind, spec: MonsterSpec, stage?: number): string {
  const d = MONSTER_ABILITIES[kind]
  const sec = (ms: number) => `${ms / 1000}초`
  const now = stage && !FIXED_CHANCE_MONSTER_ABILITIES.includes(kind) ? monsterSkillChanceBp(d.chanceBp, stage) : d.chanceBp
  const pct = `${Math.round(now / 10) / 10}%${now !== d.chanceBp ? ` (기본 ${d.chanceBp / 100}%)` : ''}`
  const tail = d.uses ? ` · 마리당 ${d.uses}회` : d.cooldownMs ? ` (쿨타임 ${sec(d.cooldownMs)})` : ''
  switch (kind) {
    case 'freeze':
      return `맞으면 ${pct} 확률로 주변 3×3 병사를 ${sec(d.durationMs)} 얼림${tail}, 풀린 병사는 ${FREEZE_IMMUNE_MS / 1000}초간 안 얼음`
    case 'fullHeal':
      return `맞으면 ${pct} 확률로 체력을 전부 회복${tail}`
    case 'groupHeal':
      return `맞으면 ${pct} 확률로 판 위 슬라임 전체가 최대 체력의 ${GROUP_HEAL_BP / 100}% 회복${tail}`
    case 'haste':
      return `맞으면 ${pct} 확률로 ${sec(d.durationMs)} 동안 이동속도 2배${tail}`
    case 'blink':
      return `맞으면 ${pct} 확률로 앞으로 ${BLINK_CELLS}칸 순간이동${tail}`
    case 'groupBlink':
      return `맞으면 ${pct} 확률로 같은 칸과 앞뒤 ${GROUP_BLINK_REACH}칸의 슬라임 모두 앞으로 ${BLINK_CELLS}칸 순간이동 (같이 옮겨진 슬라임은 ${sec(GROUP_BLINK_LOCK_MS)} 동안 이 기술을 못 씀)${tail}`
    case 'invincible':
      return `맞으면 ${pct} 확률로 ${sec(d.durationMs)} 동안 무적 (피해·스턴·출발지로 보내기 안 통함)${tail}`
    case 'scatter':
      return `맞으면 ${pct} 확률로 때린 병사를 무작위 빈 배치 칸으로 날려 보냄${tail}`
    case 'bigScatter':
      return `맞으면 ${pct} 확률로 때린 병사 둘레 3×3(자기 포함)의 병사·알파벳 병사를 모두 무작위 빈 배치 칸으로 날려 보냄 (빈칸이 모자라면 남은 병사는 제자리)${tail}`
    case 'letterOff':
      return `맞으면 ${pct} 확률로 때린 사령관의 알파벳을 ${sec(d.durationMs)} 동안 끔 — 그 글자가 든 단어도 꺼짐 (글자 없는 병사엔 안 통함)${tail}`
    case 'whiten':
      return `맞으면 ${pct} 확률로 때린 병사의 능력치를 ${sec(d.durationMs)} 동안 하얀 병사 수준으로 (공격 ${WHITE_STATS.atk} · 사거리 ${WHITE_STATS.range} · 공속 ${WHITE_STATS.attackSpeed} · 명중률 ${WHITE_STATS.agility} · 저항 ${WHITE_STATS.resist}, 특수능력은 그대로)${tail}`
    case 'campZone':
      return `길 위 구조물(철조망·공사중·지뢰·검문·위험지역)에 닿으면 ${pct} 확률로 그 칸을 안전지대로 (한 판 최대 ${CAMP_ZONE_MAX}칸, 안전공간과 따로)${tail}`
    case 'weaken':
      return `맞으면 ${pct} 확률로 때린 병사의 공속·명중률을 ${sec(d.durationMs)} 동안 절반으로${tail}`
    case 'armorUp':
      return `맞으면 ${sec(d.durationMs)} 동안 방어력 +${spec.armorUpAmount}${tail}`
    case 'seal':
      return `맞으면 ${pct} 확률로 때린 병사의 특수능력을 ${sec(d.durationMs)} 동안 봉인 (강화 효과도 꺼짐)${tail}`
    case 'agiSteal':
      return `맞으면 ${pct} 확률로 때린 병사의 명중률을 ${sec(d.durationMs)} 동안 1로 만들고 뺏은 만큼 자기 회피에 더함${tail}`
    case 'absorb':
      return `맞으면 ${pct} 확률로 ${sec(d.durationMs)} 동안 받는 피해를 모두 체력으로 회복 (최대 체력까지)${tail}`
    case 'split':
      return `맞으면 ${pct} 확률로 분열: 지금 체력을 반씩 나눠 두 마리가 됨 (나온 쪽은 능력 없음)${tail}`
    case 'headset':
      return '헤드셋을 써서 자장가에 안 걸림 (항상)'
    case 'siren':
      return `맞으면 ${pct} 확률로 사이렌을 켜고 ${sec(d.durationMs)} 동안 이동속도 ${SIREN_SPEED_MUL}배${tail}`
    case 'safeZone':
      return `맞으면 ${pct} 확률로 지금 칸이 판 끝까지 안전공간: 그 칸의 슬라임은 병사가 공격하지 않고 피해·새 특수능력도 안 받음 (한 판 최대 ${SAFE_ZONE_MAX}칸, 출발·도착 칸 제외)${tail}`
    case 'cleanse':
      return `맞으면 ${pct} 확률로 모두정화: 판 위 슬라임 모두의 스턴·빙결·잠·맹독·최면이 풀리고 표적도 지워짐${tail}`
    case 'selfCleanse':
      return `맞으면 ${pct} 확률로 자가정화: 자기에게 걸린 스턴·빙결·잠·맹독·최면·표적이 풀림 (걸린 게 없으면 안 씀)${tail}`
    case 'banana':
      return `맞으면 ${pct} 확률로 길의 빈 칸 중 무작위에 바나나 껍질 — 판 끝까지 남음. 밟은 슬라임은 ${BANANA_CELLS}칸 동안 이동속도 ${BANANA_SPEED_BP / 10000}배 (다시 밟으면 새로 ${BANANA_CELLS}칸, 질주·사이렌과 곱함)${tail}`
    case 'decoy':
      return `맞으면 ${pct} 확률로 미끼가 됨: 죽거나 빠져나갈 때까지 방어력 ${DECOY_ARMOR_BP / 10000}배, 미끼가 사거리에 닿는 병사는 미끼만 공격 (판 위에 미끼는 하나만, 표적이 걸린 병사는 표적을 계속 공격)`
    case 'giant':
      return `맞으면 ${pct} 확률로 ${sec(d.durationMs)} 동안 ${GIANT_MUL_BP / 10000}배로 커짐: 체력·방어·회피·이동속도 모두 ${GIANT_MUL_BP / 10000}배, 끝나면 남은 체력도 ÷${GIANT_MUL_BP / 10000}${tail}`
    case 'revive':
      return `죽을 때 ${pct} 확률로 그 자리에서 부활: 최대 체력의 ${REVIVE_HP_BP / 100}% (확률은 탄 따라 안 오름, 왕도)${tail}`
    case 'bigRevive':
      return `죽을 때 ${pct} 확률로 그 자리에서 강한 부활: 최대 체력의 ${BIG_REVIVE_HP_BP / 100}% (확률은 탄 따라 안 오름, 왕도)${tail}`
    case 'rescue':
      return `맞고 살아남으면 ${pct} 확률로 발동. 이후 1초간 막은 피해를 모아, 1초 뒤 살아 있는 슬라임 각각을 그 총합의 20%만큼 회복해요. 판 전체 재발동 대기 3초.`
    case 'reflect':
      return `병사의 스턴·빙결이 걸릴 때 ${pct} 확률로 거울처럼 튕겨 냄: 그 병사가 대신 같은 시간 멈춤 (병사 저항으로 막을 수 있음, 왕도)`
    case 'portal':
      return `맞으면 ${pct} 확률로 차원이동 통로: 지금 칸에 입구, ${PORTAL_CELLS}칸 앞에 출구 — 판이 끝날 때까지 모든 슬라임이 입구에 닿으면 바로 출구로 (한 판 최대 ${stage ? portalMaxAt(stage) : PORTAL_MAX}개${stage ? '' : ` · 무한 300탄부터 100탄마다 +1, 최대 ${PORTAL_MAX_CAP}개`})${tail}`
  }
}

/** n 탄 구성 */
export function stageDef(n: number): StageDef {
  return stageDefWithHp(n, stageHpBpBig(n), n % 10 === 0 ? bossHpBpBig(n) : undefined)
}

/** 맵 하나가 몇 탄씩 쓰이나 (알파벳 26개 × 4 = 104탄) */
export const STAGES_PER_MAP = 4

/** 난이도 순서의 맵 목록 (순서 파일에 없는 맵은 뒤에 붙임) */
export function orderedMapIds(): string[] {
  const ids = MAP_DEFS.map((d) => d.id)
  const ordered = MAP_ORDER.filter((id) => ids.includes(id))
  return [...ordered, ...ids.filter((id) => !ordered.includes(id))]
}

/** n탄의 맵 */
export function stageMapId(n: number): string {
  const ids = orderedMapIds()
  return ids[Math.floor((n - 1) / STAGES_PER_MAP) % ids.length]!
}

/** 체력 배율을 직접 주는 n 탄 구성 (보정 스크립트용). bossBp = 보스만 다른 배율 (없으면 hpBp) */
export function stageDefWithHp(n: number, hpBp: number | bigint, bossBp: number | bigint = hpBp): StageDef {
  if (!Number.isInteger(n) || n < 1) throw new Error(`잘못된 탄: ${n}`)
  const seed = seedFromString(`stage-${n}`)
  const rng = new Rng({ s: seed })
  // 맵: 쉬운 맵 → 어려운 맵 순서(mapOrder.ts, npm run rank-maps)로 STAGES_PER_MAP 탄씩, 104탄 뒤엔 처음부터 다시
  const mapId = stageMapId(n)
  const isBoss = n % 10 === 0

  const armorAdd = Math.floor(n / 10)
  const speedMulBp = Math.min(14_000, 10_000 + n * 40)

  // 몬스터 능력 (탄마다 어느 종류가 무엇을 갖는지 바뀜)
  //   1~9탄: 보스만 / 10~29탄: 한 종류만 1개 / 30~49탄: 두 종류가 1개씩
  //   50~69탄: 모든 종류가 1개씩 / 70탄부터: 모든 종류가 2개씩 (*임시*, 예전엔 '전부')
  const abilityPool = MONSTER_ABILITY_KINDS.filter(kind => kind !== 'rescue')
  // 나올 종류: 열린 종류 중 최대 (2 + n/20)종. 이 탄에 처음 열린 종류는 꼭, 나머지는 무작위
  const unlocked = MONSTER_UNLOCK.filter(([, at]) => n >= at).map(([id]) => id)
  const debut = MONSTER_UNLOCK.find(([, at]) => at === n)?.[0]
  const kinds = Math.min(unlocked.length, 2 + Math.floor(n / 20))
  const rest = unlocked.filter((t) => t !== debut)
  const types: MonsterId[] = debut ? [debut] : []
  while (types.length < kinds && rest.length) types.push(rest.splice(rng.int(rest.length), 1)[0]!)
  types.sort((a, b) => unlocked.indexOf(a) - unlocked.indexOf(b))
  // 보스: 특성 3개 이상 섞음 (50탄부터 4개 전부)
  const bossTraits: MonsterTrait[] = []
  if (isBoss) {
    const pool = [...MONSTER_TRAITS]
    const k = n >= 50 ? 4 : 3
    while (bossTraits.length < k) bossTraits.push(pool.splice(rng.int(pool.length), 1)[0]!)
    bossTraits.sort((a, b) => MONSTER_TRAITS.indexOf(a) - MONSTER_TRAITS.indexOf(b))
    types.push('boss')
  }
  const order = [...types]
  for (let i = order.length - 1; i > 0; i--) {
    const j = rng.int(i + 1)
    ;[order[i], order[j]] = [order[j]!, order[i]!]
  }
  const withAbility = n < 10 ? 0 : n < 30 ? 1 : n < 50 ? 2 : order.length
  const abilitiesFor = (t: MonsterId): MonsterAbilityKind[] => {
    if (n < 10) return t === 'boss' ? ['armorUp'] : []
    if (order.indexOf(t) >= withAbility) return []
    // 겹치지 않게 뽑고, 판정 순서(MONSTER_ABILITY_KINDS)대로 정렬
    const pool = abilityPool.filter((a) => t !== 'boss' || !NOT_FOR_BOSS.includes(a))
    const picked: MonsterAbilityKind[] = []
    for (let k = 0; k < (n >= 70 ? 2 : 1); k++) picked.push(pool.splice(rng.int(pool.length), 1)[0]!)
    // 무한 1000탄부터 3개째 — 센 기술끼리 3개가 겹치지 않게 3개째는 약한 기술에서만 (2026-12-21)
    if (n >= THIRD_SKILL_STAGE) {
      const weak = pool.filter((a) => !STRONG_MONSTER_ABILITIES.includes(a))
      if (weak.length) picked.push(weak[rng.int(weak.length)]!)
    }
    return abilityPool.filter((a) => picked.includes(a))
  }

  const monsters: StageDef['monsters'] = {}
  const inf = n > LAST_NORMAL_STAGE
  const baseArmorAdd = inf ? Math.floor(LAST_NORMAL_STAGE / 10) : armorAdd
  const baseAgiAdd = Math.floor((inf ? LAST_NORMAL_STAGE : n) / 25)
  const bpBig = (v: number | bigint) => (typeof v === 'bigint' ? v : BigInt(Math.floor(v)))
  // 실제 값(상한 없음)을 먼저 모두 구한 뒤, 가장 큰 값으로 중력을 정해 같이 나눔
  const armorUpReal = infScaleBig(4 + baseArmorAdd, n)
  const powerReal = infScaleBig(BASE_SKILL_POWER, n)
  const real: { t: MonsterId; hp: bigint; armor: bigint; agility: bigint }[] = []
  for (const t of types) {
    const b = MONSTER_BASES[t]
    const bt = t === 'boss' ? bossTraits : []
    const has = (k: MonsterTrait) => bt.includes(k)
    const baseHp = has('hp') ? Math.floor((b.hp * BOSS_TRAIT_BONUS.hpBp) / 10_000) : b.hp
    const armor160 = b.armor + (has('armor') ? BOSS_TRAIT_BONUS.armor : 0) + baseArmorAdd
    // 민첩: 1~160탄은 25탄마다 +1, 161탄~ 무한은 160탄 기준에서 ×1.025 복리
    const agi160 = b.agility + (has('agi') ? BOSS_TRAIT_BONUS.agility : 0) + baseAgiAdd
    real.push({ t, hp: (BigInt(baseHp) * bpBig(t === 'boss' ? bossBp : hpBp)) / 10_000n, armor: infScaleBig(armor160, n), agility: infScaleBig(agi160, n) })
  }
  let max = armorUpReal > powerReal ? armorUpReal : powerReal
  for (const r of real) for (const v of [r.hp, r.armor, r.agility]) if (v > max) max = v
  const gravity = gravityFor(max)
  const div = pow10n(gravity)
  const g = (v: bigint) => Number(v / div)
  for (const { t, hp, armor, agility } of real) {
    const b = MONSTER_BASES[t]
    const bt = t === 'boss' ? bossTraits : []
    const baseSpeed = bt.includes('spd') ? Math.floor((b.speed * BOSS_TRAIT_BONUS.speedBp) / 10_000) : b.speed
    monsters[t] = {
      id: t,
      name: t === 'boss' ? `보스 (${bt.map((k) => TRAIT_NAMES[k]).join('·')})` : b.name,
      gravity,
      hp: Math.max(1, g(hp)),
      armor: g(armor),
      agility: g(agility),
      speed: Math.floor((baseSpeed * speedMulBp) / 10_000),
      traits: t === 'boss' ? bt : [...b.traits],
      leak: b.leak,
      abilities: abilitiesFor(t),
      armorUpAmount: g(armorUpReal),
      immunities: [],
      color: b.color,
      size: b.size,
    }
  }

  // 마릿수·간격
  // 보스 탄 = 평소 탄 + 보스 (2026-11-30 사용자: 예전엔 잔몹 60% + 체력도 보스 몫까지 한 배율로 맞춰 잔몹이 옆 탄의 1/4~1/8 → 보스만 잡으면 늘 ★★★)
  const count = Math.min(35, 10 + Math.floor(n / 4))
  const interval = Math.max(500, 1200 - n * 5)
  const groups: StageGroup[] = []
  // 일반 종류끼리 마릿수를 고르게 나눔 (남는 건 앞 종류부터 +1). 종류마다 2초씩 엇갈려 출발
  const normals = types.filter((t) => t !== 'boss')
  normals.forEach((t, i) => {
    const c = Math.floor(count / normals.length) + (i < count % normals.length ? 1 : 0)
    if (c > 0) groups.push({ monster: t, count: c, delayMs: i * 2000, intervalMs: Math.floor(interval * normals.length * (MONSTER_BASES[t].speed >= 1400 ? 0.8 : 1)) })
  })
  // 후반 일부 탄에만 한 종류에게 배정하고 기존 난수 순서를 유지한다.
  if (n >= 145 && n % 10 === 5 && groups[0]) monsters[groups[0].monster]!.abilities.push('rescue')
  if (isBoss) groups.push({ monster: 'boss', count: n >= 50 ? 2 : 1, delayMs: Math.floor((count * interval) / 2), intervalMs: 4000 })

  return { stage: n, mapId, seed, monsters, groups, isBoss, gravity, skillPower: g(powerReal) }
}

/** 탄 정보 화면용: 종류별 마릿수 */
export function stageSummary(s: StageDef): { spec: MonsterSpec; count: number }[] {
  const by = new Map<MonsterId, number>()
  for (const g of s.groups) by.set(g.monster, (by.get(g.monster) ?? 0) + g.count)
  return [...by].map(([id, count]) => ({ spec: s.monsters[id]!, count }))
}
