import { ABILITY_KINDS, ROLL_TABLE, type Ability } from './abilities.ts'
import { IMAGES, type UnitInstance } from './roster.ts'

/**
 * 탄 난이도의 기준이 되는 덱 (2026-11-26 사용자 결정).
 * - 특수능력 없는 10명. 1탄 = 능력치 모두 최하, REFERENCE_MAX_STAGE 탄 = 보통 무지개 5 + 보통 보라 5 (아래 TOTALS, 2026-12-02)
 * - 그 사이는 10명 **합계**가 고르게 오름 (사거리는 2칸짜리 인원이 한 명씩 늘어남)
 * - n탄 몬스터 체력 = "n탄 기준 덱이 겨우 깨는(2마리까지 통과) 최대 체력" (scripts/calibrate.ts)
 */
export const REFERENCE_SIZE = 10
/** 2026-11-30 사용자: 70 → 50 — 50탄 = 특수능력 없는 기준 덱이 겨우 깸 (맵 테마가 바뀌는 곳). 2026-12-02: 무지개 10 → 무지개 5 · 보라 5 */
export const REFERENCE_MAX_STAGE = 50
/**
 * "겨우 깬다" = 깸 (2마리까지 통과, 별 1개 이상). 2026-11-27 몬스터 수 규칙으로 바뀜 (예전: 목숨 20 중 절반)
 * → 기준 덱은 별 1개로 겨우 깨고, 별 2~3개는 더 좋은 덱·배치·특수능력의 몫
 */
export function referencePasses(r: { cleared: boolean }): boolean {
  return r.cleared
}

/**
 * 2026-11-30 사용자: **1~20탄은 흰색 병사 5~10명으로 깰 수 있게** — 1탄 = 보통 흰색 5명 → 20탄 = 보통 흰색 10명 (인원만 늘어남).
 * 21탄부터 50탄까지 합계가 고르게 올라 50탄 = 보통 무지개 5 + 보통 보라 5 (2026-12-02 사용자: 무과금 경제 시뮬레이션에서 보통 사람이 48~49탄에서 끝남 → 50탄 벽 낮춤).
 * 보통 흰색 = 공격 15 · 사거리 1 · 공속 2 · 민첩 7 (점수 약 22, 흰색 0~34)
 */
export const WHITE_UNTIL = 20
const WHITE = { atk: 15, attackSpeed: 2, agility: 7, resist: 4 }
/**
 * 21~50탄 합계 범위 [20탄 = 흰색 10명, 50탄 = 보통 무지개 5 + 보통 보라 5].
 * 등급별 실제 평균(뽑기 15만 명, 2026-12-02): 무지개 공격 26.9 · 공속 4.69 · 명중 9.53 · 저항 8.86 · 사거리 2 100% / 보라 24.1 · 4.13 · 8.81 · 7.62 · 98%
 * → 5명씩 합계 공격 255 · 공속 44 · 명중 92 · 저항 82 · 사거리 2 열 명 (예전 무지개 10 기준: 270 · 46 · 95 · 95)
 */
const TOTALS = {
  atk: [WHITE.atk * REFERENCE_SIZE, 255],
  attackSpeed: [WHITE.attackSpeed * REFERENCE_SIZE, 44],
  agility: [WHITE.agility * REFERENCE_SIZE, 92],
  /** 저항: 흰색 4 → 50탄 8.2 */
  resist: [WHITE.resist * REFERENCE_SIZE, 82],
  range2: [0, REFERENCE_SIZE],
} as const

/** 20탄 a → 최고 탄 b 사이를 정수로 고르게 (반올림) */
function lerp(a: number, b: number, n: number): number {
  const k = Math.min(Math.max(n, WHITE_UNTIL), REFERENCE_MAX_STAGE) - WHITE_UNTIL
  const span = REFERENCE_MAX_STAGE - WHITE_UNTIL
  return a + Math.floor(((b - a) * k * 2 + span) / (span * 2))
}

/** 합계 total 을 10명에게 나눔. 남는 +1 은 offset 부터 차례로 (능력치마다 다른 캐릭에게 몰리지 않게) */
const share = (total: number, i: number, offset: number) => Math.floor(total / REFERENCE_SIZE) + ((i + offset) % REFERENCE_SIZE < total % REFERENCE_SIZE ? 1 : 0)

export function referenceDeck(n: number): UnitInstance[] {
  // 1~20탄: 보통 흰색 5명 → 10명
  if (n <= WHITE_UNTIL) {
    const count = 5 + Math.round((5 * (Math.max(1, n) - 1)) / (WHITE_UNTIL - 1))
    return Array.from({ length: count }, (_, i) => ({ id: `ref${i + 1}`, image: IMAGES[i % IMAGES.length]!, atk: WHITE.atk, range: 1, attackSpeed: WHITE.attackSpeed, agility: WHITE.agility, resist: WHITE.resist, ability: null }))
  }
  const atk = lerp(...TOTALS.atk, n)
  const attackSpeed = lerp(...TOTALS.attackSpeed, n)
  const agility = lerp(...TOTALS.agility, n)
  const resist = lerp(...TOTALS.resist, n)
  const range2 = lerp(...TOTALS.range2, n)
  return Array.from({ length: REFERENCE_SIZE }, (_, i) => ({
    id: `ref${i + 1}`,
    image: IMAGES[i % IMAGES.length]!,
    atk: share(atk, i, 0),
    range: (i + 5) % REFERENCE_SIZE < range2 ? 2 : 1,
    attackSpeed: share(attackSpeed, i, 3),
    agility: share(agility, i, 7),
    resist: share(resist, i, 1),
    ability: null,
  }))
}

/** 화면·로그용 요약: 평균 능력치 */
export function referenceSummary(n: number): string {
  const d = referenceDeck(n)
  const avg = (f: (u: UnitInstance) => number) => (d.reduce((s, u) => s + f(u), 0) / d.length).toFixed(1)
  return `${d.length}명 · 공격 ${avg((u) => u.atk)} · 사거리2 ${d.filter((u) => u.range === 2).length}명 · 공속 ${avg((u) => u.attackSpeed)} · 명중률 ${avg((u) => u.agility)} · 저항 ${avg((u) => u.resist ?? 10)}`
}

/** 71~100탄 목표 덱 (2026-11-28 사용자: 100탄 = 무지개 10명 모두 특수능력 상급이어야 깸) */
export const TOP_TARGET_STAGE = 100

/**
 * 특수능력 상급 = 그 종류에서 뽑힐 수 있는 가장 좋은 값. kindIndex 로 종류를 골라 덱마다 고르게 섞음 (보정·시험용)
 */
/** 보정 덱에 넣는 특수능력 종류: 금수저는 전투 효과가 없어 뺌 (넣으면 51~100탄 체력이 낮게 잡힘, 2026-11-30) */
// 몰빵은 별도 고정 배치로 검증한다. 기준 덱의 순서와 기존 탄 난이도는 유지한다.
// 지뢰(2026-12-19)도 기준 덱 순서를 안 바꾸려고 뺌
const COMBAT_KINDS = ABILITY_KINDS.filter((k) => k !== 'goldSpoon' && k !== 'ghost' && k !== 'heavyStrike' && k !== 'mine' && k !== 'blast' && k !== 'knockback')
export function topAbility(kindIndex: number): Ability {
  return topAbilityOf(COMBAT_KINDS[((kindIndex % COMBAT_KINDS.length) + COMBAT_KINDS.length) % COMBAT_KINDS.length]!)
}

/**
 * 그 종류의 최상급 특수능력 (2026-12-01 전설 합성에도 씀): 확률·피해·시간·개수는 가장 큰 값, 쿨타임은 가장 짧은 값,
 * 아군 전체 레벨업은 "전체 +3", 장애물은 늪(가장 센 감속)
 */
export function topAbilityOf(kind: Ability['kind']): Ability {
  const t = ROLL_TABLE
  const max = (xs: readonly number[]) => Math.max(...xs)
  switch (kind) {
    case 'stun':
      return { kind, chanceBp: max(t.stun.chanceBp), durationMs: max(t.stun.durationMs) }
    case 'obstacle':
      return { kind, chanceBp: max(t.obstacle.chanceBp), obstacle: 'damage', amountBp: max(t.obstacle.damageBp), count: max(t.obstacle.count) }
    case 'mine':
      return { kind, chanceBp: max(t.mine.chanceBp), amountBp: max(t.mine.amountBp), count: max(t.mine.count) }
    case 'knockback':
      return { kind, chanceBp: max(t.knockback.chanceBp), cells: max(t.knockback.cells) }
    case 'blast':
      return { kind, chanceBp: 0, pctBp: max(t.blast.pctBp), radius: max(t.blast.radius) }
    case 'construction':
      return { kind, chanceBp: max(t.construction.chanceBp), slowBp: max(t.construction.slowBp), count: max(t.construction.count) }
    case 'recall':
      return { kind, chanceBp: max(t.recall.chanceBp), cooldownMs: Math.min(...t.recall.cooldownMs) }
    case 'teamLevel':
      return { kind, chanceBp: max(t.teamLevel.chanceBp), stat: 'all', level: max(t.teamLevel.level), cooldownMs: Math.min(...t.teamLevel.cooldownMs) }
    case 'poison':
      return { kind, chanceBp: max(t.poison.chanceBp), pctBp: max(t.poison.pctBp) }
    case 'boostAll':
      return { kind, chanceBp: 0, mulBp: max(t.boost.mulBp) }
    case 'frenzy':
      return { kind, chanceBp: max(t.frenzy.chanceBp), cooldownMs: Math.min(...t.frenzy.cooldownMs) }
    case 'hawkeye':
      return { kind, chanceBp: 0, plus: max(t.hawkeye.plus) }
    case 'iceTile':
      return { kind, chanceBp: max(t.iceTile.chanceBp), cooldownMs: Math.min(...t.iceTile.cooldownMs) }
    case 'squareRange':
      return { kind, chanceBp: 0 }
    case 'goldSpoon':
      return { kind, chanceBp: 0, mulBp: max(t.goldSpoon.mulBp) }
    case 'ghost':
      return { kind, chanceBp: 0 }
    case 'checkpoint':
      return { kind, chanceBp: max(t.checkpoint.chanceBp), count: max(t.checkpoint.count) }
    case 'chill':
      return { kind, chanceBp: max(t.chill.chanceBp), slowBp: max(t.chill.slowBp) }
    case 'multishot':
      return { kind, chanceBp: max(t.multishot.chanceBp), count: max(t.multishot.count) }
    case 'mark':
      return { kind, chanceBp: max(t.mark.chanceBp), mulBp: max(t.mark.mulBp) }
    case 'scatter':
      return { kind, chanceBp: 0, mainBp: max(t.scatter.mainBp), splashBp: max(t.scatter.splashBp) }
    case 'shock':
      return { kind, chanceBp: max(t.shock.chanceBp), pctBp: max(t.shock.pctBp) }
    case 'armorBreak':
      return { kind, chanceBp: max(t.armorBreak.chanceBp), amountBp: max(t.armorBreak.amountBp) }
    case 'curse':
      return { kind, chanceBp: max(t.curse.chanceBp), mulBp: max(t.curse.mulBp) }
    case 'heavyStrike':
      return { kind, chanceBp: 0, multiplier: max(t.heavyStrike.multiplier) }
    default:
      return { kind, chanceBp: max((t[kind] as { chanceBp: readonly number[] }).chanceBp) } as Ability
  }
}
