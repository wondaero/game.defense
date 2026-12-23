import { ABILITY_KINDS, ABILITY_NAMES, rollAbility, type Ability, type AbilityKind } from './abilities.ts'
import type { DefenseConfig } from './config.ts'
import type { Rng } from './rng.ts'
import { IMAGES, rollUnit, statScore, unitResist, type UnitInstance } from './roster.ts'
import { topAbilityOf } from './reference.ts'
import { rollLetter } from './words.ts'

/**
 * 막사 (2026-11-27): 캐릭 뽑기 · 능력치 변경 · 특수능력 변경 · 합성. 규칙은 docs/design.md 6장.
 * 나중에 서버가 같은 함수를 돌림 (난수는 Rng 로만 → 같은 씨앗이면 같은 결과)
 */

/** 권 종류 */
export type TicketKind = 'draw' | 'statNormal' | 'statHigh' | 'statTop' | 'statRare' | 'statLegend' | 'ability' | 'abilityGrant' | 'rainbow' | 'commanderLevel' | UnitTicketKind
/** 병사 티켓 (2026-12-15 사용자, v184): 10만 · 5만 상자에서만 나옴 · 막사에서 써서 그 등급 병사 1명 받기 (무지개 티켓과 같은 방식) · 상점 · 합성 · 되팔기 없음 */
export type UnitTicketKind = 'unitCommander' | 'unitSupreme' | 'unitLegend'
export const UNIT_TICKET_KINDS: readonly UnitTicketKind[] = ['unitLegend', 'unitSupreme', 'unitCommander']
/** 병사 티켓 → 받는 등급 (모범병사 commander · 사령관 supreme · 총사령관 legend) */
export const UNIT_TICKET_RANK: Readonly<Record<UnitTicketKind, 'commander' | 'supreme' | 'legend'>> = { unitCommander: 'commander', unitSupreme: 'supreme', unitLegend: 'legend' }
/** 상점·합성에서 다루는 티켓 (무지개 티켓 · 능력치 변경 희귀급·전설급은 탄 보상으로만, 2026-12-04 · 12-07 사용자) */
export type ShopTicketKind = Exclude<TicketKind, 'rainbow' | 'statRare' | 'statLegend' | 'commanderLevel' | UnitTicketKind>
export type Tickets = Record<TicketKind, number>

export const TICKET_NAMES: Readonly<Record<TicketKind, string>> = {
  // '변경 티켓' 사이는 줄바꿈 안 되는 빈칸(\u00a0): 좁은 화면에서 "특수능력 변경 / 티켓" 처럼 티켓만 떨어지지 않게 (2026-11-28 권 → 티켓)
  draw: '뽑기\u00a0티켓',
  statNormal: '능력치 변경\u00a0티켓(보통)',
  /** 2026-12-07 사용자: 이름을 글자 등급으로 — 보통 · B급(1개 유지) · A급(2개) · S급(3개) · SS급(4개). 안쪽 키는 그대로 (예전 상급·최상급) */
  statHigh: '능력치 변경\u00a0티켓(B급)',
  statTop: '능력치 변경\u00a0티켓(A급)',
  /** 2026-12-07 사용자: 3개 유지 · 4개 유지. 탄 보상으로만 (합 0.1%, 무지개 티켓처럼) */
  statRare: '능력치 변경\u00a0티켓(S급)',
  statLegend: '능력치 변경\u00a0티켓(SS급)',
  ability: '특수능력 변경\u00a0티켓',
  /** 2026-11-28: 특수능력 없는 캐릭에 특수능력을 하나 붙임 (합성 30명 · 상점 3000) */
  abilityGrant: '특수능력 부여\u00a0티켓',
  /** 2026-12-04: 무지개(88점 이상) 확정 뽑기. 40탄 돌파 선물 · 탄 보상 0.1%. 상점·합성·되팔기 없음 */
  commanderLevel: '총사령관 레벨업\u00a0티켓',
  rainbow: '무지개\u00a0티켓',
  unitCommander: '모범병사\u00a0티켓',
  unitSupreme: '사령관\u00a0티켓',
  unitLegend: '총사령관\u00a0티켓',
}

/** 첫 시작 지급 (확정): 뽑기권 5 · 특수능력 변경권 1 · 능력치 변경권(보통) 3 */
export const START_TICKETS: Readonly<Tickets> = { draw: 5, statNormal: 3, statHigh: 0, statTop: 0, statRare: 0, statLegend: 0, ability: 1, abilityGrant: 0, rainbow: 0, commanderLevel: 0, unitCommander: 0, unitSupreme: 0, unitLegend: 0 }

/** 막사 최대 인원 = cfg.rosterSize (100) */
export const barracksFull = (cfg: DefenseConfig, units: readonly UnitInstance[]) => units.length >= cfg.rosterSize

/** 능력치 4개 */
export type StatKey = 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist'
export const STAT_KEYS: readonly StatKey[] = ['atk', 'range', 'attackSpeed', 'agility', 'resist']
export const STAT_KEY_NAMES: Readonly<Record<StatKey, string>> = { atk: '공격력', range: '사거리', attackSpeed: '공속', agility: '명중률', resist: '저항' }

/** 능력치 변경권마다 골라서 유지하는 개수: 보통 0 · 상급 1 · 최상급 2 · 희귀급 3 · 전설급 4 (2026-12-07) */
export const STAT_TICKET_KEEP: Readonly<Record<'statNormal' | 'statHigh' | 'statTop' | 'statRare' | 'statLegend', number>> = { statNormal: 0, statHigh: 1, statTop: 2, statRare: 3, statLegend: 4 }

/** 특수능력 없는 캐릭에 능력치 변경권을 쓰면 이 확률로 특수능력이 생김 (5%) */
export const STAT_TICKET_ABILITY_BP = 500

/** 캐릭 뽑기: 그림은 8종 중 아무거나 */
export function drawUnit(cfg: DefenseConfig, rng: Rng, id: string): UnitInstance {
  const image = IMAGES[rng.int(IMAGES.length)]!
  return rollUnit(cfg, rng, id, image)
}

/** 무지개 티켓 기준 점수 (무지개 = 88점 이상) */
export const RAINBOW_MIN_SCORE = 88
/**
 * 무지개 티켓 뽑기 (2026-12-04 사용자): 일반 뽑기와 똑같이 굴려서 무지개(88점 이상)가 나올 때까지 다시.
 * → 일반 뽑기의 무지개와 분포가 같음: 특수능력 30%, 능력치가 모두 최고면 자연스럽게 사령관(무지개 중 약 1%)
 */
/** 무지개 티켓에서 사령관이 나올 확률 (만분율, 10 = 0.1% — 2026-12-05 사용자) */
export const RAINBOW_SUPREME_BP = 10

export function drawRainbowUnit(cfg: DefenseConfig, rng: Rng, id: string): UnitInstance {
  if (rng.int(10_000) < RAINBOW_SUPREME_BP) return promoteUnit(cfg, rng, 'supreme', id)
  for (;;) {
    const u = drawUnit(cfg, rng, id)
    if (statScore(cfg, { ...u, ability: null }) >= RAINBOW_MIN_SCORE) return u
  }
}

/**
 * 능력치 변경권: keep 에 든 능력치는 그대로, 나머지는 다시 뽑음 (각각 균등).
 * 다시 뽑은 능력치가 전부 전과 같으면(아무것도 안 바뀜) 바뀔 때까지 다시 뽑음 (2026-11-30 사용자 — 최상급은 10% 가까이 허탕이었음).
 * 특수능력은 그대로 (없어지지 않음). 없던 캐릭은 5% 확률로 새로 생김 (이건 한 번만 굴림)
 */
export function rerollStats(cfg: DefenseConfig, rng: Rng, u: UnitInstance, keep: readonly StatKey[]): UnitInstance {
  const range = { atk: cfg.atk, range: cfg.range, attackSpeed: cfg.attackSpeed, agility: cfg.agility, resist: cfg.resist }
  const out: UnitInstance = { ...u, resist: unitResist(u) }
  const rolled = STAT_KEYS.filter((k) => !keep.includes(k))
  // 바뀔 수 있는 능력치가 하나도 없으면(범위가 한 값뿐) 그냥 한 번만
  const canChange = rolled.some((k) => range[k].max > range[k].min)
  for (let tries = 0; tries < 100; tries++) {
    for (const k of rolled) out[k] = rng.range(range[k].min, range[k].max)
    if (!canChange || rolled.some((k) => out[k] !== (k === 'resist' ? unitResist(u) : u[k]))) break
  }
  if (!u.ability && rng.int(10_000) < STAT_TICKET_ABILITY_BP) out.ability = rollAbility(rng)
  return out
}

/** 총사령관 두 번째 특수능력 해금 레벨 (최상급 1개, 1번 능력과 중복 금지 — 2026-12-08 사용자) */
export const COMMANDER_ABILITY2_LEVEL = 10

/** 제외할 종류(excludeKind)를 뺀 나머지 중 무작위 종류의 최상급 특수능력 1개 */
export function rollTopAbilityExcluding(rng: Rng, excludeKind?: AbilityKind): Ability {
  const pool = excludeKind ? ABILITY_KINDS.filter((k) => k !== excludeKind) : ABILITY_KINDS
  return topAbilityOf(pool[rng.int(pool.length)]!)
}

/** 최상급 특수능력 티켓으로 나오는 능력 (2026-12-23 사용자): 값이 한 가지뿐이라 최상급이 따로 없는 깍두기 · 네모 사거리 · 위험지역은 뺌 */
export const TOP_TICKET_KINDS: readonly AbilityKind[] = ABILITY_KINDS.filter((k) => k !== 'ghost' && k !== 'squareRange' && k !== 'danger')
/** 티켓 이름 — "호크아이 최상급 티켓" */
export const topTicketName = (kind: AbilityKind) => `${ABILITY_NAMES[kind]} 최상급 티켓`
/** 안 쓰는 최상급 특수능력 티켓 1장을 팔 때 받는 골드 (2026-12-23 사용자 확정) */
export const TOP_TICKET_SELL = 30_000

/** 특수능력 변경권: 지정 슬롯(기본 1, 총사령관 10렙+는 1 또는 2)의 특수능력만 다시 뽑음 (종류·수치 새로).
 * 종류·수치가 전과 완전히 같거나 상대 슬롯과 종류가 겹치면 바뀔 때까지 다시 뽑음. */
export function rerollAbility(rng: Rng, u: UnitInstance, slot: 1 | 2 = 1): UnitInstance | null {
  const cur = slot === 2 ? u.ability2 : u.ability
  const other = slot === 2 ? u.ability : u.ability2
  if (!cur) return null
  let a = rollAbility(rng)
  for (let tries = 0; tries < 200 && (sameAbility(a, cur) || (other && a.kind === other.kind)); tries++) a = rollAbility(rng)
  return slot === 2 ? { ...u, ability2: a } : { ...u, ability: a }
}

/** 특수능력 두 개가 종류·수치까지 같은가 */
export function sameAbility(a: Ability, b: Ability): boolean {
  const ra = a as unknown as Record<string, unknown>
  const rb = b as unknown as Record<string, unknown>
  // 빠진 칸(없는 값)과 undefined 는 같은 것으로
  for (const k of new Set([...Object.keys(ra), ...Object.keys(rb)])) if (ra[k] !== rb[k]) return false
  return true
}

/**
 * 승급 합성 (2026-12-01 사용자): 무지개 10 → 사령관 · 사령관 3 → 총사령관 · 총사령관 5 → 전설.
 * 나온 병사는 능력치 모두 최고, 특수능력은 새로 무작위 (넣은 병사들의 능력은 사라짐). 전설만 수치가 최상급(종류는 무작위, 금수저 포함)
 */
export type PromoteTo = 'commander' | 'supreme' | 'legend'
/** 표시 이름 (2026-12-04 사용자): 모범병사(예전 사령관) · 사령관(예전 총사령관) · 총사령관(예전 전설). 안쪽 이름(commander·supreme·legend)은 그대로. particle = 이름 뒤 은/는 */
export const PROMOTE: Readonly<Record<PromoteTo, { count: number; from: string; name: string; particle: string }>> = {
  commander: { count: 10, from: '무지개', name: '모범병사', particle: '는' },
  supreme: { count: 3, from: '모범병사', name: '사령관', particle: '은' },
  legend: { count: 5, from: '사령관', name: '총사령관', particle: '은' },
}
/**
 * 이 병사를 그 승급의 재료로 넣을 수 있나: 사령관 ← 무지개(88~99점) · 총사령관 ← 사령관(100점) · 전설 ← 총사령관.
 * 2026-12-03 사용자: 사령관 재료에서 사령관(100점)을 뺌 — 예전엔 "88점 이상"이라 사령관도 세져서 "무지개 12 + 사령관 2 = 14"로 보여 버그 같았음
 */
export function promoteInput(cfg: DefenseConfig, to: PromoteTo, u: UnitInstance): boolean {
  if (to === 'legend') return u.rank === 'supreme'
  if (u.rank) return false
  const s = statScore(cfg, { ...u, ability: null })
  return to === 'supreme' ? s >= 100 : s >= 88 && s < 100
}
/** 승급으로 나오는 병사 (id 는 부르는 쪽이 정함) */
export function promoteUnit(cfg: DefenseConfig, rng: Rng, to: PromoteTo, id: string): UnitInstance {
  const image = IMAGES[rng.int(IMAGES.length)]!
  const ability = to === 'legend' ? rollTopAbilityExcluding(rng) : rollAbility(rng)
  const top = { atk: cfg.atk.max, range: cfg.range.max, attackSpeed: cfg.attackSpeed.max, agility: cfg.agility.max, resist: cfg.resist.max }
  // 사령관은 알파벳 1자 (A~Z 무작위, 2026-12-11 — 다른 난수 다음에 굴려 예전 흐름은 그대로)
  return { id, image, ...top, ability, ...(to === 'commander' ? {} : { rank: to }), ...(to === 'supreme' ? { letter: rollLetter(rng) } : {}) }
}

/** 합성: 넣는 캐릭 수 → 받는 권 (확정). 이 수 말고는 합성 안 됨 */
export const MERGE_TABLE: Readonly<Record<number, ShopTicketKind>> = { 3: 'statNormal', 5: 'draw', 8: 'statHigh', 10: 'ability', 12: 'statTop', 30: 'abilityGrant' }
export const MERGE_COUNTS = [3, 5, 8, 10, 12] as const

/**
 * 합성 (2026-11-28 바꿈): 만들 권을 먼저 고르고 → 그 권의 필요 인원 배수만큼 넣으면 그 수만큼 받음.
 * 예) 능력치 변경권(보통) 3명 몫 → 12명 넣으면 4장. 보통은 장마다 따로 1% 최상급 · 5% 상급 행운
 */
export const MERGE_COST: Readonly<Record<ShopTicketKind, number>> = { statNormal: 3, draw: 5, statHigh: 8, ability: 10, statTop: 12, abilityGrant: 30 }

/** target 권으로 count 명 합성 → 받는 권 목록. 배수가 아니면 null */
export function mergeRewards(rng: Rng, target: ShopTicketKind, count: number): TicketKind[] | null {
  const cost = (MERGE_COST as Partial<Record<TicketKind, number>>)[target]
  if (!cost || count < cost || count % cost !== 0) return null
  return Array.from({ length: count / cost }, () => (target === 'statNormal' ? mergeReward(rng, 3)! : target))
}

/** 능력치 변경권(보통) 합성 행운 (basis point): 최상급 1% · 상급 5% (확률 안내 화면도 이 값을 씀) */
export const MERGE_LUCK_TOP_BP = 100
export const MERGE_LUCK_HIGH_BP = 500

/** 3명 합성 = 능력치 변경권(보통), 단 1% 최상급 · 5% 상급이 대신 나옴 */
export function mergeReward(rng: Rng, count: number): TicketKind | null {
  const base = MERGE_TABLE[count]
  if (!base) return null
  if (count !== 3) return base
  const r = rng.int(10_000)
  return r < MERGE_LUCK_TOP_BP ? 'statTop' : r < MERGE_LUCK_TOP_BP + MERGE_LUCK_HIGH_BP ? 'statHigh' : 'statNormal'
}
