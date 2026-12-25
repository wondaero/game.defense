import {
  COMMANDER_ABILITY2_LEVEL,
  drawUnit,
  drawRainbowUnit,
  mergeReward,
  rerollAbility,
  rerollStats,
  rollTopAbilityExcluding,
  sameAbility,
  TOP_TICKET_KINDS,
  TOP_TICKET_SELL,
  START_TICKETS,
  STAT_TICKET_KEEP,
  TICKET_NAMES,
  UNIT_TICKET_RANK,
  type UnitTicketKind,
  type StatKey,
  type ShopTicketKind,
  type TicketKind,
  type Tickets,
  MERGE_COST,
  mergeRewards,
  PROMOTE,
  promoteInput,
  promoteUnit,
  type PromoteTo,
} from './barracks.ts'
import { deployCount, migrateAbilityV1, migrateAbilityV2, migrateAbilityV3, normalizeAbility, rollAbility, type Ability, type AbilityKind } from './abilities.ts'
import type { DefenseConfig } from './config.ts'
import { topAbilityOf } from './reference.ts'
import { parseMap } from './map.ts'
import { MAP_DEFS } from './maps.ts'
import type { Rng } from './rng.ts'
import { commanderDeployCount, statScore, commanderFailsOf, commanderLevelOf, unitAbilities, type UnitInstance } from './roster.ts'
import { createWave, runWave, type Placements, type WaveResult } from './sim.ts'
import { LAST_NORMAL_STAGE, stageDef } from './stages.ts'
import { boundLetters, GOLD_BOXES, GOLD_BOX_MAX_COUNT, GOLD_BOX_TICKET_SET, isBoundStructure, STRUCTURE_BIND_BP, STRUCTURE_BIND_MAX, isGoldPrize, isStructureId, placedStructureLetters, rerollStructureLetter, rollGoldBoxPrize, rollStructureLetter, STRUCTURE_ID_PREFIX, STRUCTURE_REROLL_RAINBOWS, type GoldBoxKind, type GoldBoxPrize, type Structure } from './structures.ts'
import { deployedWords, LETTER_SWAP_COST, WORD_MONEY_BP, legacyLetter, letterMaterialTier, rollSwapLetter, unitLetter } from './words.ts'

/**
 * 계정 = 서버가 지키는 것 (2026-11-27, design.md 7장).
 * 화면은 계정을 직접 고치지 않고 "요청(action)"만 보냄 → 이 파일의 함수가 검사하고 결과를 돌려줌.
 * 지금은 브라우저(apps/web/src/api/localApi.ts)가 이 함수를 돌리고, 서버를 붙이면 서버가 같은 함수를 돌림.
 * 난수(Rng)는 부르는 쪽이 줌: 시험판 = 브라우저, 진짜 = 서버 (앱에서 굴리면 조작 가능)
 */
import { recordWeeklyReplay, weeklyRewardView, WEEKLY_DAILY_TICKETS, WEEKLY_MILESTONES, WEEKLY_REPLAY_TARGET, type WeeklyRewardState } from './weeklyRewards.ts'
import { BUFF_DURATION_MS, buffEndsAt, isBuffTicket, type BuffTicketKind, type BuffTicketState } from './buffTickets.ts'

export interface Account {
  weeklyRewards?: WeeklyRewardState
  buffTickets?: BuffTicketState
  units: UnitInstance[]
  tickets: Tickets
  /** 다음 캐릭 번호 (u1, u2, …) */
  nextUnitId: number
  /** 최고 기록 (깬 탄) */
  best: number
  /** 탄별 가장 좋은 별 1~3 */
  stars: Record<number, number>
  /** 화폐 (이름 *임시* 골드) — 탄을 깨면 얻음, 상점에서 씀 */
  gold: number
  /** 10탄 묶음(0 = 1~10탄, 1 = 11~20탄 …)을 모두 ★★★ 로 깨서 보너스 티켓을 이미 받은 묶음 (2026-11-29) */
  perfectBlocks?: number[]
  /** 막사 확장 공사 완료 (2026-12-03 사용자: 첫 전설을 얻으면 막사 최대 인원 EXPANDED_ROSTER 명, 한번 늘면 계속) */
  barracksExpanded?: boolean
  /** 40탄 돌파 선물(무지개 티켓 1장)을 이미 받음 (2026-12-04 사용자) */
  gift40?: boolean
  /** 100탄 돌파 선물(무지개 티켓 1장)을 이미 받음 (2026-12-07 사용자) */
  gift100?: boolean
  /** 구조물 (2026-12-15, structures.ts): 황금 상자에서만 나옴 · 알파벳 1자 · 글자 못 바꿈 */
  structures?: Structure[]
  /** 최상급 특수능력 티켓 (2026-12-23): 능력 종류별 장 수 */
  topTickets?: Partial<Record<AbilityKind, number>>
  /** 다음 구조물 번호 (st1, st2, …) */
  nextStructureId?: number
  /** 계정 데이터 1회성 마이그레이션 버전 (1 = 버팀 6종 개편, 2 = 나머지 12종 능력표 개편, 3 = 넉백 확률 3~8% → 8~15%) */
  migrateV?: number
}

/** 현재 계정 마이그레이션 최신 버전 */
export const CURRENT_MIGRATE_V = 3

/** 이 탄을 처음 넘으면 무지개 티켓 1장 선물 (2026-12-04 사용자) */
export const GIFT_STAGE = 40
/** 선물을 받을 차례인데 아직 못 받은 계정 (선물이 생기기 전에 이미 40탄을 넘은 계정 → 늦은 선물) */
export const gift40Pending = (acc: Pick<Account, 'best' | 'gift40'>) => acc.best >= GIFT_STAGE && !acc.gift40
/** 100탄 돌파 선물 (무지개 티켓 1장, 2026-12-07 사용자) */
export const GIFT100_STAGE = 100
export const gift100Pending = (acc: Pick<Account, 'best' | 'gift100'>) => acc.best >= GIFT100_STAGE && !acc.gift100
/** 총사령관 확정 레벨업 최대 목표 레벨 (1→2 … 9→10렙은 100% 확정, 11렙부터 확률 적용 — 2026-12-08 사용자) */
export const COMMANDER_GUARANTEED_MAX_LEVEL = 10
/** 총사령관 11렙+ 레벨업 최소 성공 확률 (bp, 100 = 1% — 99렙 이상 1%) */
export const COMMANDER_MIN_SUCCESS_BP = 100
/** 총사령관 Lv.n → Lv.(n+1) 기본 티켓 비용 (2렙 2장 · 3렙 3장…) */
export const commanderBaseLevelCost = (level: number) => Math.max(2, level + 1)
/**
 * 총사령관 Lv.n → Lv.(n+1) 현재 시도 티켓 비용 (실패 할인 적용).
 * 실패할 때마다 반값 반올림(⌊(현재+1)/2⌋), 최소 1장 — 1장부터는 성공할 때까지 1장씩 (2026-12-25 사용자, 예전엔 무료 확정).
 * 예) 11 → 6 → 3 → 2 → 1 → 1 → 1 …
 */
export function commanderLevelCost(level: number, fails = 0): number {
  let c = commanderBaseLevelCost(level)
  const n = Math.max(0, Math.floor(fails))
  for (let i = 0; i < n && c > 1; i++) c = Math.floor((c + 1) / 2)
  return c
}
/**
 * 총사령관 Lv.n → Lv.(n+1) 성공 확률 (bp, 10000 = 100%).
 * - 목표 2~10렙: 100% 확정
 * - 목표 11~99렙: (100 - 목표레벨)% (11렙 89% · 12렙 88% … 50렙 50% … 99렙 1%), 100렙+ 1% 하한
 */
export function commanderLevelChanceBp(level: number): number {
  const target = level + 1
  if (target <= COMMANDER_GUARANTEED_MAX_LEVEL) return 10_000
  return Math.max(COMMANDER_MIN_SUCCESS_BP, (100 - target) * 100)
}
/** 총사령관 분해로 나오는 사령관 수 (2026-12-10 사용자: 만들 땐 5명, 분해하면 4명) */
export const DISBAND_COUNT = 4
/** 마지막 일반탄(160탄) 첫 돌파 시 지급하는 총사령관 레벨업 티켓 수 */
export const COMMANDER_UNLOCK_TICKETS = 2
/**
 * 무한 탄(161탄~) 총사령관 레벨업 티켓 드랍 확률 (bp, 10000 = 100%, 상한 없음).
 * - 기본 % = round(n / (10 * 2^(3-별))) (예: 161탄 ★★★ 16% · ★★ 8% · ★ 4%, 170탄 ★★★ 17% · ★★ 9% · ★ 4%)
 * - 뉴클리어 보스탄(n % 10 === 0)만 × 2 (170보스 34/18/8%, 500보스 100/50/26%)
 * - 리클리어(이미 깬 탄, 별 갱신 포함): 보스 보너스 없이 기본 % ÷ 10
 * - 100% 초과는 100%마다 1장 확정 + 나머지 %로 1장 추가 판정 (예: 102% = 1장 확정 + 2%로 2장)
 */
export function commanderTicketBp(n: number, stars: number, firstClear: boolean): number {
  if (n <= LAST_NORMAL_STAGE || stars <= 0) return 0
  const s = Math.min(3, Math.max(1, stars))
  const denom = 10 * (1 << (3 - s))
  const basePct = Math.floor((n + denom / 2) / denom)
  if (!firstClear) return basePct * 10
  return basePct * 100 * (n % 10 === 0 ? 2 : 1)
}

/** 막사 확장 뒤 최대 인원 (2026-12-03 사용자) */
export const EXPANDED_ROSTER = 200
/** 이 계정의 막사 최대 인원: 첫 전설을 얻었으면(또는 이미 전설이 있으면) EXPANDED_ROSTER, 아니면 cfg.rosterSize */
export function rosterCap(cfg: DefenseConfig, acc: Pick<Account, 'units' | 'barracksExpanded'>): number {
  const expanded = acc.barracksExpanded || acc.units.some((u) => u.rank === 'legend')
  return expanded ? Math.max(cfg.rosterSize, EXPANDED_ROSTER) : cfg.rosterSize
}

function grantBuffGift(state?: BuffTicketState): BuffTicketState {
  if (state?.giftClaimed) return state
  const counts = { ...state?.counts, rewardBoost: (state?.counts?.rewardBoost ?? 0) + 1, autoSpeed2: (state?.counts?.autoSpeed2 ?? 0) + 1 }
  return { ...state, giftClaimed: true, counts }
}

export function newAccount(units: UnitInstance[] = []): Account {
  return { units, buffTickets: grantBuffGift(), tickets: { ...START_TICKETS }, nextUnitId: units.length + 1, best: 0, stars: {}, gold: 0, perfectBlocks: [], migrateV: CURRENT_MIGRATE_V }
}

/** 저장된 계정 → 지금 모양 (2026-12-25, 브라우저 · 서버 공통): 없던 칸 · 새 티켓 종류를 채우고 1회성 마이그레이션까지. 바뀐 게 없어도 새 객체 */
export function restoreAccount(a: Partial<Account>): Account {
  const base = newAccount()
  const zero = Object.fromEntries(Object.keys(base.tickets).map((k) => [k, 0])) as Account['tickets']
  // 구 저장(migrateV 누락)은 0으로 넘겨 1회성 마이그레이션(migrateAccount)이 정확히 1번만 실행되게 함
  return migrateAccount({ ...base, ...a, buffTickets: a.buffTickets, migrateV: a.migrateV ?? 0, tickets: { ...zero, ...(a.tickets ?? base.tickets) } })
}

/**
 * 구 저장 계정 무손실 마이그레이션:
 * - 모든 병사(1·2번 슬롯)에 멱등 normalizeAbility(공사중·레벨업·출발지·빙결·표적) 적용
 * - migrateV < 1: 버팀 6종 1회성 전환(migrateAbilityV1)
 * - migrateV < 2: 나머지 12종 1회성 전환(migrateAbilityV2)
 * - migrateV < 3: 넉백 확률 3~8% → 8~15%(migrateAbilityV3)
 * - 변경점이 없으면 원래 객체 참조 그대로 반환
 */
export function migrateAccount(acc: Account): Account {
  const v = acc.migrateV ?? 0
  const runV1 = v < 1
  const runV2 = v < 2
  const runV3 = v < 3
  const transform = (a: Ability | null | undefined) => {
    let cur = normalizeAbility(a)
    if (runV1) cur = migrateAbilityV1(cur)
    if (runV2) cur = migrateAbilityV2(cur)
    if (runV3) cur = migrateAbilityV3(cur)
    return cur
  }
  let changed = acc.migrateV !== CURRENT_MIGRATE_V
  const units = (acc.units ?? []).map((u0) => {
    // 사령관 알파벳 (2026-12-11): 글자 없는 사령관에 한 번 정해 줌 (병사 id 로 정해서 몇 번 불러도 같음)
    const u = u0.rank === 'supreme' && !unitLetter(u0) ? { ...u0, letter: legacyLetter(u0.id) } : u0
    if (u !== u0) changed = true
    const ab1 = transform(u.ability)
    const ab2 = u.ability2 === undefined ? undefined : transform(u.ability2)
    if (ab1 !== u.ability || ab2 !== u.ability2) {
      changed = true
      return { ...u, ability: ab1, ...(ab2 !== undefined ? { ability2: ab2 } : {}) }
    }
    return u
  })
  const buffTickets = grantBuffGift(acc.buffTickets)
  return changed || buffTickets !== acc.buffTickets ? { ...acc, units, migrateV: CURRENT_MIGRATE_V, buffTickets } : acc
}

export type StatGrade = 'statNormal' | 'statHigh' | 'statTop' | 'statRare' | 'statLegend'

/** 막사 요청 — 캐릭은 id 로만 가리킴 (화면이 보낸 캐릭 내용은 믿지 않음) */
/** 병사 뽑기 덤: 뽑을 때마다 이 확률로 능력치 변경 티켓(보통) +1 (2026-11-29 사용자, 1%) */
export const DRAW_BONUS_BP = 100

export type BarracksAction =
  | { type: 'claimWeeklyReward' }
  | { type: 'useBuffTicket'; kind: BuffTicketKind }
  | { type: 'draw' }
  /** 모두 뽑기 (2026-11-29): 뽑기 티켓을 막사 자리가 허락하는 만큼 한 번에 */
  | { type: 'drawAll' }
  | { type: 'rerollStats'; unitId: string; grade: StatGrade; keep: StatKey[] }
  | { type: 'rerollAbility'; unitId: string; slot?: 1 | 2 }
  /** 특수능력 부여: 특수능력 없는 캐릭에 하나 붙임 (2026-11-28) */
  | { type: 'grantAbility'; unitId: string }
  /** 합성: 만들 권(target)을 고르고 그 필요 인원의 배수만큼 (2026-11-28) */
  | { type: 'merge'; unitIds: string[]; target: ShopTicketKind }
  /** 승급 합성 (2026-12-01): 무지개 10 → 사령관 · 사령관 3 → 총사령관 · 총사령관 5 → 전설 */
  /** name = 전설 이름 (전설만, 최대 6글자, 한 번 정하면 못 바꿈) */
  /** name: 예전 전설 이름 짓기 — 2026-12-04 없앰, 와도 무시 */
  | { type: 'promote'; unitIds: string[]; to: PromoteTo; name?: string }
  /** 상점에서 골드로 권 사기 (2026-11-28) */
  /** count = 한 번에 몇 장 (없으면 1). 상점 "최대로 사기" (2026-12-01 사용자) */
  | { type: 'buy'; kind: ShopTicketKind; count?: number }
  /** 상점에서 권 팔기 (2026-12-01 사용자): 살 때 값의 SELL_RATE_BP(70%), count 장 */
  | { type: 'sell'; kind: ShopTicketKind; count?: number }
  /** 10탄 묶음(block 0 = 1~10탄)을 모두 ★★★ 로 깬 선물 상자 열기 (2026-11-29) */
  | { type: 'claimPerfect'; block: number }
  /** 무지개 티켓으로 뽑기 (2026-12-04 사용자): 능력치 점수 88 이상이 나올 때까지 다시 굴림 */
  | { type: 'drawRainbow' }
  /** 무지개 · 모범병사 티켓 모두 쓰기 (2026-12-23 사용자): 막사 빈칸만큼, 남는 티켓은 그대로 */
  | { type: 'drawTickets'; kind: 'rainbow' | 'unitCommander' }
  /** 병사 티켓 쓰기 (2026-12-15 사용자, v184): 모범병사 · 사령관 · 총사령관 1명 */
  | { type: 'useUnitTicket'; kind: UnitTicketKind }
  /** 40탄 돌파 선물 받기 — 선물이 생기기 전에 이미 40탄을 넘은 계정용 (새로 넘으면 judgeStage 가 바로 줌) */
  | { type: 'claimGift40' }
  /** 100탄 돌파 선물 받기 — 선물이 생기기 전에 이미 100탄을 넘은 계정용 (2026-12-07 사용자) */
  | { type: 'claimGift100' }
  | { type: 'levelCommander'; unitId: string }
  /** 총사령관 분해 (2026-12-10 사용자): 총사령관 1명 → 사령관 DISBAND_COUNT명(능력치 최고 · 특수능력 각자 무작위). 레벨 상관없음 · 티켓 환급 없음 · 막사 자리 모자라면 거절 */
  | { type: 'disband'; unitId: string }
  /** 사령관 글자 바꾸기 (2026-12-11 사용자): 같은 색 병사 LETTER_SWAP_COST 명 → 그 색 구간 안 무작위 글자 */
  | { type: 'swapLetter'; unitId: string; materialIds: string[] }
  /** 10만 · 5만 상자 (2026-12-15 사용자, structures.ts GOLD_BOXES): 골드로 바로 열기 — 총사령관 · 레벨업 티켓 · 알파벳 · 사령관 · 모범병사 · 무지개 · 골드 · 티켓 세트 */
  | { type: 'goldBox'; /** 없으면 10만 상자 (v183) */ box?: GoldBoxKind; /** 한 번에 여러 개 (1~GOLD_BOX_MAX_COUNT, 2026-12-23 사용자) — 2개부터 goldBoxes 로 답 */ count?: number }
  /** 최상급 특수능력 티켓 쓰기 (2026-12-23 사용자): 적힌 능력을 최상급으로. 특수능력이 없는 병사도 됨 · 2슬롯 총사령관은 slot */
  | { type: 'useTopTicket'; kind: AbilityKind; unitId: string; slot?: 1 | 2 }
  /** 최상급 특수능력 티켓 1장 팔기 */
  | { type: 'sellTopTicket'; kind: AbilityKind }
  /** 알파벳 바꾸기 (2026-12-16 사용자): 알파벳 5개 이상 → 새 알파벳 1개 (넣은 글자 제외) */
  /** 글자 묶기 (2026-12-23 사용자): 한 글자 병사 2~3명 → 1명, 실패하면 모두 사라짐 */
  | { type: 'bindStructures'; ids: string[] }
  /** 무지개로 알파벳 바꾸기 (2026-12-17 사용자): 알파벳 1개 + 같은 점수 무지개 5명 → 그 알파벳 글자만 새로 (A~Z 중 지금 글자 빼고) */
  | { type: 'rerollStructure'; structureId: string; materialIds: string[] }

/**
 * 상점 값 (골드, 2026-11-28 *임시*). 합성 비율(능력치 보통 3명 · 뽑기 5명 · 상급 8명 · 특수능력 10명 · 최상급 12명)에 맞춰
 * "캐릭 1명 몫 = 100 골드" 로 매김 → 50탄 처음 ★★★(120) 약 4번 = 뽑기권 1장
 */
/** 무지개 티켓은 상점에서 사고팔 수 없음 (2026-12-04 사용자) */
export const SHOP_PRICES: Readonly<Record<ShopTicketKind, number>> = {
  statNormal: MERGE_COST.statNormal * 100,
  draw: MERGE_COST.draw * 100,
  statHigh: MERGE_COST.statHigh * 100,
  ability: MERGE_COST.ability * 100,
  statTop: MERGE_COST.statTop * 100,
  abilityGrant: MERGE_COST.abilityGrant * 100,
}
/** 팔 때 받는 비율 (2026-12-01 사용자: 70%). 사서 바로 팔면 30% 손해 · 합성해서 팔아도 병사 1명당 80골드 안쪽이라 골드가 불어나는 길은 없음 */
export const SELL_RATE_BP = 7000
/** 권 한 장 파는 값 (골드, 내림) */
export const sellPrice = (kind: ShopTicketKind) => Math.floor((SHOP_PRICES[kind] * SELL_RATE_BP) / 10_000)

export type BarracksOutcome =
  /** bonus = 뽑기 덤으로 받은 능력치 변경 티켓(보통) 장 수 (2026-11-29, 뽑을 때마다 DRAW_BONUS_BP) */
  | { type: 'drawn'; unit: UnitInstance; bonus: number }
  | { type: 'drawnMany'; units: UnitInstance[]; bonus: number }
  | { type: 'changed'; before: UnitInstance; after: UnitInstance; used: TicketKind; gainedAbility: boolean; slot?: 1 | 2 }
  | { type: 'merged'; count: number; target: ShopTicketKind; rewards: TicketKind[] }
  | { type: 'giftClaimed'; ticket: TicketKind }
  | { type: 'disbanded'; from: UnitInstance; units: UnitInstance[] }
  | { type: 'letterSwapped'; unit: UnitInstance; from: string | null; to: string }
  | { type: 'commanderLeveled'; level: number; success: boolean; unlockedAbility2?: Ability; nextCost?: number }
  /** expandedTo = 이번 전설로 막사 확장 공사가 끝났으면 새 최대 인원 */
  | { type: 'promoted'; to: PromoteTo; unit: UnitInstance; count: number; expandedTo?: number }
  | { type: 'bought'; kind: ShopTicketKind; price: number; count: number }
  | { type: 'sold'; kind: ShopTicketKind; gold: number; count: number }
  | { type: 'perfectClaimed'; ticket: TicketKind; from: number; to: number }
  /** 황금 상자 결과: unit = 병사 상품 · structure = 구조물 · tickets = 받은 티켓 */
  /** 알파벳 바꾸기 결과: removed = 없어진 알파벳 id (배치에서도 빼야 함) */
  /** structure null = 실패 (넣은 병사는 모두 사라짐) */
  | { type: 'structuresBound'; removed: string[]; structure: Structure | null }
  /** 무지개로 알파벳 바꾸기 결과 (자리 · id 그대로, 글자만 from → to) */
  | { type: 'structureRerolled'; structure: Structure; from: string; to: string }
  | { type: 'weeklyRewardClaimed' }
  | { type: 'buffTicketsChanged' }
  | { type: 'topAbilitySet'; kind: AbilityKind; before: UnitInstance; after: UnitInstance; slot: 1 | 2 }
  | { type: 'topTicketSold'; kind: AbilityKind; gold: number }
  | { type: 'goldBoxes'; box: GoldBoxKind; results: Extract<BarracksOutcome, { type: 'goldBox' }>[] }
  | { type: 'goldBox'; box: GoldBoxKind; prize: GoldBoxPrize; unit?: UnitInstance; structure?: Structure; tickets: TicketKind[]; /** 골드 결과로 받은 골드 */ gold?: number; /** 최상급 특수능력 티켓에 적힌 능력 */ topKind?: AbilityKind }

export type Answer<T> = { ok: true; account: Account; value: T } | { ok: false; error: string }

const fail = (error: string) => ({ ok: false as const, error })

/** 막사 요청 처리 (검사 → 권 쓰기 → 결과). 계정은 고치지 않고 새 계정을 돌려줌 */
/** 이 묶음(0 = 1~10탄)을 모두 ★★★ 로 깼나 */
export const perfectBlockDone = (acc: Pick<Account, 'stars'>, block: number) => Array.from({ length: PERFECT_BLOCK }, (_, i) => acc.stars[block * PERFECT_BLOCK + 1 + i] ?? 0).every((s) => s >= 3)

export function applyBarracks(cfg: DefenseConfig, acc: Account, action: BarracksAction, rng: Rng, now = Date.now()): Answer<BarracksOutcome> {
  if (action.type === 'claimWeeklyReward') {
    const view = weeklyRewardView(acc.weeklyRewards, now)
    if (!view.enabled || view.claimed || view.count < WEEKLY_REPLAY_TARGET) return fail('지금 받을 주간 보상이 없어요.')
    const milestone = WEEKLY_MILESTONES.find(item => item.days === view.claimedDays + 1)
    const tickets = addTickets(acc.tickets, [WEEKLY_DAILY_TICKETS[view.weekday]!, ...(milestone?.tickets ?? [])])
    const weeklyRewards: WeeklyRewardState = {
      week: view.week, days: { ...view.days, [view.weekday]: { count: view.count, claimed: true } },
    }
    const buffs = acc.buffTickets
    const buffTickets = milestone?.days === 7 ? {
      ...buffs, counts: {
        ...buffs?.counts, rewardBoost: (buffs?.counts?.rewardBoost ?? 0) + 1, autoSpeed2: (buffs?.counts?.autoSpeed2 ?? 0) + 1,
      },
    } : buffs
    return { ok: true, account: { ...acc, tickets, weeklyRewards, buffTickets }, value: { type: 'weeklyRewardClaimed' } }
  }
  if (action.type === 'useBuffTicket') {
    const { kind } = action
    if (!isBuffTicket(kind)) return fail('없는 버프 티켓이에요.')
    const buffs = acc.buffTickets
    const count = buffs?.counts?.[kind] ?? 0
    if (count < 1) return fail('보유한 티켓이 없어요.')
    if (buffEndsAt(buffs, kind) > now) return fail('같은 효과가 이미 적용 중이에요.')
    const until = now + BUFF_DURATION_MS
    const active = kind === 'rewardBoost' ? { rewardUntil: until } : { auto: { until, speed: kind === 'autoSpeed2' ? 2 as const : 4 as const } }
    const buffTickets = { ...buffs, ...active, counts: { ...buffs?.counts, [kind]: count - 1 } }
    return { ok: true, account: { ...acc, buffTickets }, value: { type: 'buffTicketsChanged' } }
  }
  const unit = (id: string) => acc.units.find((u) => u.id === id)
  if (action.type === 'claimPerfect') {
    const b = action.block
    if (!Number.isInteger(b) || b < 0) return fail('잘못된 선물 상자예요.')
    if ((acc.perfectBlocks ?? []).includes(b)) return fail('이미 받은 선물이에요.')
    if (!perfectBlockDone(acc, b)) return fail(`${b * PERFECT_BLOCK + 1}~${(b + 1) * PERFECT_BLOCK}탄을 모두 ★★★ 로 깨야 열 수 있어요.`)
    const ticket = rollTicketKind(rng)
    return {
      ok: true,
      account: { ...acc, tickets: addTickets(acc.tickets, [ticket]), perfectBlocks: [...(acc.perfectBlocks ?? []), b] },
      value: { type: 'perfectClaimed', ticket, from: b * PERFECT_BLOCK + 1, to: (b + 1) * PERFECT_BLOCK },
    }
  }
  if (action.type === 'claimGift40') {
    if (!gift40Pending(acc)) return fail(acc.gift40 ? '이미 받은 선물이에요.' : `${GIFT_STAGE}탄을 깨면 받을 수 있어요.`)
    return { ok: true, account: { ...acc, gift40: true, tickets: addTickets(acc.tickets, ['rainbow']) }, value: { type: 'giftClaimed', ticket: 'rainbow' } }
  }
  if (action.type === 'claimGift100') {
    if (!gift100Pending(acc)) return fail(acc.gift100 ? '이미 받은 선물이에요.' : `${GIFT100_STAGE}탄을 깨면 받을 수 있어요.`)
    return { ok: true, account: { ...acc, gift100: true, tickets: addTickets(acc.tickets, ['rainbow']) }, value: { type: 'giftClaimed', ticket: 'rainbow' } }
  }
  const spend = (k: TicketKind): Tickets => ({ ...acc.tickets, [k]: (acc.tickets[k] ?? 0) - 1 })
  switch (action.type) {
    case 'swapLetter': {
      const u = unit(action.unitId)
      if (u?.rank !== 'supreme') return fail('사령관만 알파벳을 바꿀 수 있어요.')
      const ids = [...new Set(action.materialIds)]
      if (ids.includes(u.id)) return fail('바꿀 사령관은 재료로 못 넣어요.')
      if (ids.length !== LETTER_SWAP_COST) return fail(`병사 ${LETTER_SWAP_COST}명을 넣어 주세요.`)
      const mats = ids.map(unit)
      if (mats.some((m) => !m)) return fail('없는 병사가 섞여 있어요.')
      const tiers = new Set(mats.map((m) => letterMaterialTier(cfg, m!)))
      if (tiers.has(null)) return fail('무지개·계급 병사는 재료로 못 넣어요.')
      // 같은 색 = 그 색 구간 · 섞이면 A~Z 전체 (2026-12-16 사용자)
      const tier = tiers.size === 1 ? [...tiers][0]! : null
      const from = unitLetter(u)
      const to = rollSwapLetter(rng, tier, from)
      const after: UnitInstance = { ...u, letter: to }
      return {
        ok: true,
        account: { ...acc, units: acc.units.filter((x) => !ids.includes(x.id)).map((x) => (x.id === u.id ? after : x)) },
        value: { type: 'letterSwapped', unit: after, from, to },
      }
    }
    case 'disband': {
      const u = unit(action.unitId)
      if (u?.rank !== 'legend') return fail('총사령관만 분해할 수 있어요.')
      const cap = rosterCap(cfg, acc)
      const need = acc.units.length - 1 + DISBAND_COUNT - cap
      if (need > 0) return fail(`막사 자리가 ${need}칸 모자라요. 병사를 비우고 다시 분해해 주세요.`)
      const made = Array.from({ length: DISBAND_COUNT }, (_, i) => promoteUnit(cfg, rng, 'supreme', `u${acc.nextUnitId + i}`))
      return {
        ok: true,
        // barracksExpanded: 표시 없는 옛 계정이 마지막 총사령관을 분해해도 막사 200칸 유지 (2026-12-10 버그 수정)
        account: { ...acc, units: [...acc.units.filter((x) => x.id !== u.id), ...made], nextUnitId: acc.nextUnitId + DISBAND_COUNT, barracksExpanded: true },
        value: { type: 'disbanded', from: u, units: made },
      }
    }
    case 'levelCommander': {
      const u = unit(action.unitId)
      if (u?.rank !== 'legend') return fail('총사령관만 레벨업할 수 있어요.')
      const level = commanderLevelOf(u)
      const fails = commanderFailsOf(u)
      const cost = commanderLevelCost(level, fails)
      const chanceBp = commanderLevelChanceBp(level)
      if ((acc.tickets.commanderLevel ?? 0) < cost) return fail(`총사령관 레벨업 티켓이 ${cost}장 필요해요.`)
      const tickets = { ...acc.tickets, commanderLevel: (acc.tickets.commanderLevel ?? 0) - cost }
      const success = chanceBp >= 10_000 || rng.int(10_000) < chanceBp
      if (!success) {
        const nextFails = fails + 1
        const nextCost = commanderLevelCost(level, nextFails)
        return {
          ok: true,
          account: {
            ...acc,
            tickets,
            units: acc.units.map((x) => (x.id === u.id ? { ...x, commanderFails: nextFails } : x)),
          },
          value: { type: 'commanderLeveled', level, success: false, nextCost },
        }
      }
      const nextLevel = level + 1
      // Lv.10 최초 도달 시 1번 능력과 중복되지 않는 최상급 특수능력 1개 해금 (2026-12-08 사용자)
      const unlockedAbility2 = nextLevel >= COMMANDER_ABILITY2_LEVEL && !u.ability2 ? rollTopAbilityExcluding(rng, u.ability?.kind) : undefined
      return {
        ok: true,
        account: {
          ...acc,
          tickets,
          units: acc.units.map((x) => {
            if (x.id !== u.id) return x
            const next: UnitInstance = { ...x, commanderLevel: nextLevel, ...(unlockedAbility2 ? { ability2: unlockedAbility2 } : {}) }
            delete next.commanderFails
            return next
          }),
        },
        value: { type: 'commanderLeveled', level: nextLevel, success: true, ...(unlockedAbility2 ? { unlockedAbility2 } : {}) },
      }
    }
    case 'drawRainbow': {
      if ((acc.tickets.rainbow ?? 0) < 1) return fail('무지개 티켓이 없어요.')
      if (acc.units.length >= rosterCap(cfg, acc)) return fail(`막사가 꽉 찼어요 (${rosterCap(cfg, acc)}명). 합성으로 자리를 비워 주세요.`)
      const u = drawRainbowUnit(cfg, rng, `u${acc.nextUnitId}`)
      return { ok: true, account: { ...acc, units: [...acc.units, u], tickets: spend('rainbow'), nextUnitId: acc.nextUnitId + 1 }, value: { type: 'drawn', unit: u, bonus: 0 } }
    }
    case 'drawTickets': {
      const { kind } = action
      if (kind !== 'rainbow' && kind !== 'unitCommander') return fail('한 번에 쓸 수 없는 티켓이에요.')
      const n = Math.max(1, Math.min(acc.tickets[kind] ?? 0, rosterCap(cfg, acc) - acc.units.length))
      let cur = acc
      const units: UnitInstance[] = []
      for (let i = 0; i < n; i++) {
        // 티켓 없음 · 막사 꽉 참은 첫 장에서 1장 쓰기와 같은 말로 거절
        const r = applyBarracks(cfg, cur, kind === 'rainbow' ? { type: 'drawRainbow' } : { type: 'useUnitTicket', kind }, rng, now)
        if (!r.ok) return r
        cur = r.account
        if (r.value.type === 'drawn') units.push(r.value.unit)
      }
      return { ok: true, account: cur, value: { type: 'drawnMany', units, bonus: 0 } }
    }
    case 'useUnitTicket': {
      const kind = action.kind
      const rank = UNIT_TICKET_RANK[kind]
      if (!rank) return fail('없는 티켓이에요.')
      if ((acc.tickets[kind] ?? 0) < 1) return fail(`${TICKET_NAMES[kind].replace(/\u00a0/g, ' ')}이 없어요.`)
      if (acc.units.length >= rosterCap(cfg, acc)) return fail(`막사가 꽉 찼어요 (${rosterCap(cfg, acc)}명). 합성으로 자리를 비워 주세요.`)
      const u = promoteUnit(cfg, rng, rank, `u${acc.nextUnitId}`)
      return {
        ok: true,
        // 첫 총사령관이면 막사 확장 (승급과 같음)
        account: { ...acc, units: [...acc.units, u], tickets: spend(kind), nextUnitId: acc.nextUnitId + 1, ...(rank === 'legend' ? { barracksExpanded: true } : {}) },
        value: { type: 'drawn', unit: u, bonus: 0 },
      }
    }
    case 'draw': {
      if (acc.tickets.draw < 1) return fail('뽑기 티켓이 없어요.')
      if (acc.units.length >= rosterCap(cfg, acc)) return fail(`막사가 꽉 찼어요 (${rosterCap(cfg, acc)}명). 합성으로 자리를 비워 주세요.`)
      const u = drawUnit(cfg, rng, `u${acc.nextUnitId}`)
      const bonus = rng.int(10_000) < DRAW_BONUS_BP ? 1 : 0
      const tickets = { ...spend('draw'), statNormal: acc.tickets.statNormal + bonus }
      return { ok: true, account: { ...acc, units: [...acc.units, u], tickets, nextUnitId: acc.nextUnitId + 1 }, value: { type: 'drawn', unit: u, bonus } }
    }
    case 'drawAll': {
      const room = rosterCap(cfg, acc) - acc.units.length
      const n = Math.min(acc.tickets.draw, room)
      if (acc.tickets.draw < 1) return fail('뽑기 티켓이 없어요.')
      if (n < 1) return fail(`막사가 꽉 찼어요 (${rosterCap(cfg, acc)}명). 합성으로 자리를 비워 주세요.`)
      let bonus = 0
      const units = Array.from({ length: n }, (_, i) => {
        const u = drawUnit(cfg, rng, `u${acc.nextUnitId + i}`)
        if (rng.int(10_000) < DRAW_BONUS_BP) bonus++
        return u
      })
      return {
        ok: true,
        account: { ...acc, units: [...acc.units, ...units], tickets: { ...acc.tickets, draw: acc.tickets.draw - n, statNormal: acc.tickets.statNormal + bonus }, nextUnitId: acc.nextUnitId + n },
        value: { type: 'drawnMany', units, bonus },
      }
    }
    case 'rerollStats': {
      const u = unit(action.unitId)
      if (!u) return fail('없는 병사예요.')
      if (!(action.grade in STAT_TICKET_KEEP)) return fail('잘못된 변경 티켓이에요.')
      if ((acc.tickets[action.grade] ?? 0) < 1) return fail(`${TICKET_NAMES[action.grade]}이 없어요.`)
      if (u.rank) return fail('사령관·총사령관은 능력치를 바꿀 수 없어요.')
      const keep = [...new Set(action.keep)]
      if (keep.length !== STAT_TICKET_KEEP[action.grade]) return fail(`유지할 능력치를 ${STAT_TICKET_KEEP[action.grade]}개 골라 주세요.`)
      const after = rerollStats(cfg, rng, u, keep)
      return {
        ok: true,
        account: { ...acc, units: acc.units.map((x) => (x.id === u.id ? after : x)), tickets: spend(action.grade) },
        value: { type: 'changed', before: u, after, used: action.grade, gainedAbility: !u.ability && !!after.ability },
      }
    }
    case 'rerollAbility': {
      const u = unit(action.unitId)
      if (!u) return fail('없는 병사예요.')
      if (acc.tickets.ability < 1) return fail('특수능력 변경 티켓이 없어요.')
      const slot = action.slot ?? 1
      const after = rerollAbility(rng, u, slot)
      if (!after) return fail(slot === 2 ? '두 번째 특수능력이 아직 없어요.' : '특수능력이 없는 병사엔 못 써요.')
      return {
        ok: true,
        account: { ...acc, units: acc.units.map((x) => (x.id === u.id ? after : x)), tickets: spend('ability') },
        value: { type: 'changed', before: u, after, used: 'ability', gainedAbility: false, slot },
      }
    }
    case 'grantAbility': {
      const u = unit(action.unitId)
      if (!u) return fail('없는 병사예요.')
      if (u.ability) return fail('이미 특수능력이 있는 병사예요.')
      if ((acc.tickets.abilityGrant ?? 0) < 1) return fail('특수능력 부여 티켓이 없어요.')
      const after = { ...u, ability: rollAbility(rng) }
      return {
        ok: true,
        account: { ...acc, units: acc.units.map((x) => (x.id === u.id ? after : x)), tickets: spend('abilityGrant') },
        value: { type: 'changed', before: u, after, used: 'abilityGrant', gainedAbility: true },
      }
    }
    case 'useTopTicket': {
      const { kind } = action
      const u = unit(action.unitId)
      if (!u) return fail('없는 병사예요.')
      if (!TOP_TICKET_KINDS.includes(kind) || (acc.topTickets?.[kind] ?? 0) < 1) return fail('최상급 특수능력 티켓이 없어요.')
      const slot = action.slot ?? 1
      if (slot === 2 && !u.ability2) return fail('두 번째 특수능력이 아직 없어요.')
      const cur = slot === 2 ? u.ability2 : u.ability
      const other = slot === 2 ? u.ability : u.ability2
      const top = topAbilityOf(kind)
      if (other?.kind === kind) return fail('다른 칸에 같은 특수능력이 있어요.')
      if (cur && sameAbility(cur, top)) return fail('이미 그 특수능력의 최상급이에요.')
      const after: UnitInstance = slot === 2 ? { ...u, ability2: top } : { ...u, ability: top }
      return {
        ok: true,
        account: { ...acc, units: acc.units.map((x) => (x.id === u.id ? after : x)), topTickets: { ...acc.topTickets, [kind]: acc.topTickets![kind]! - 1 } },
        value: { type: 'topAbilitySet', kind, before: u, after, slot },
      }
    }
    case 'sellTopTicket': {
      const have = acc.topTickets?.[action.kind] ?? 0
      if (have < 1) return fail('최상급 특수능력 티켓이 없어요.')
      return {
        ok: true,
        account: { ...acc, gold: (acc.gold ?? 0) + TOP_TICKET_SELL, topTickets: { ...acc.topTickets, [action.kind]: have - 1 } },
        value: { type: 'topTicketSold', kind: action.kind, gold: TOP_TICKET_SELL },
      }
    }
    case 'bindStructures': {
      const ids = action.ids
      const own = acc.structures ?? []
      const chance = STRUCTURE_BIND_BP[ids.length]
      if (!chance || new Set(ids).size !== ids.length) return fail(`알파벳 병사를 2~${STRUCTURE_BIND_MAX}명 골라 주세요.`)
      const picked = ids.map((id) => own.find((st) => st.id === id))
      if (picked.some((st) => !st)) return fail('없는 알파벳 병사가 있어요.')
      if (picked.some((st) => isBoundStructure(st!))) return fail('이미 글자를 묶은 병사는 다시 묶을 수 없어요.')
      const rest = own.filter((x) => !ids.includes(x.id))
      if (rng.int(10_000) >= chance) return { ok: true, account: { ...acc, structures: rest }, value: { type: 'structuresBound', removed: [...ids], structure: null } }
      const n = acc.nextStructureId ?? 1
      const st: Structure = { id: `${STRUCTURE_ID_PREFIX}${n}`, letter: boundLetters(picked.map((x) => x!.letter)) }
      return { ok: true, account: { ...acc, structures: [...rest, st], nextStructureId: n + 1 }, value: { type: 'structuresBound', removed: [...ids], structure: st } }
    }
    case 'rerollStructure': {
      const own = acc.structures ?? []
      const st = own.find((x) => x.id === action.structureId)
      if (!st) return fail('없는 알파벳 병사예요.')
      if (isBoundStructure(st)) return fail('글자를 묶은 병사는 바꿀 수 없어요.')
      const ids = [...new Set(action.materialIds)]
      if (ids.length !== STRUCTURE_REROLL_RAINBOWS) return fail(`같은 점수 무지개 ${STRUCTURE_REROLL_RAINBOWS}명을 넣어 주세요.`)
      const mats = ids.map(unit)
      if (mats.some((m) => !m)) return fail('없는 병사가 섞여 있어요.')
      if (mats.some((m) => !promoteInput(cfg, 'commander', m!))) return fail('무지개 병사만 넣을 수 있어요.')
      if (new Set(mats.map((m) => statScore(cfg, { ...m!, ability: null }))).size !== 1) return fail('같은 점수 무지개끼리만 넣을 수 있어요.')
      const to = rerollStructureLetter(rng, st.letter)
      const after: Structure = { ...st, letter: to }
      return {
        ok: true,
        account: { ...acc, units: acc.units.filter((x) => !ids.includes(x.id)), structures: own.map((x) => (x.id === st.id ? after : x)) },
        value: { type: 'structureRerolled', structure: after, from: st.letter, to },
      }
    }
    case 'goldBox': {
      const box: GoldBoxKind = action.box ?? 'b100k'
      const spec = GOLD_BOXES[box]
      if (!spec) return fail('없는 상자예요.')
      const count = action.count ?? 1
      if (!Number.isInteger(count) || count < 1 || count > GOLD_BOX_MAX_COUNT) return fail(`상자는 한 번에 ${GOLD_BOX_MAX_COUNT}개까지 열 수 있어요.`)
      if (count > 1) {
        // 값은 처음 가진 골드로 모두 낼 수 있어야 함 (상자에서 나온 골드로 이어 사지 않음)
        if ((acc.gold ?? 0) < spec.price * count) return fail(`골드가 모자라요 (${spec.price * count} 골드 필요).`)
        let cur = acc
        const results: Extract<BarracksOutcome, { type: 'goldBox' }>[] = []
        for (let i = 0; i < count; i++) {
          const r = applyBarracks(cfg, cur, { type: 'goldBox', box }, rng, now)
          if (!r.ok) return r
          cur = r.account
          if (r.value.type === 'goldBox') results.push(r.value)
        }
        return { ok: true, account: cur, value: { type: 'goldBoxes', box, results } }
      }
      if ((acc.gold ?? 0) < spec.price) return fail(`골드가 모자라요 (${spec.price} 골드 필요).`)
      // 병사 결과는 늘 티켓으로 (2026-12-15 사용자, v184) → 막사가 꽉 차도 열 수 있음
      const prize = rollGoldBoxPrize(rng, box)
      const paid: Account = { ...acc, gold: acc.gold - spec.price }
      if (isBuffTicket(prize)) {
        const buffs = paid.buffTickets
        const counts = { ...buffs?.counts, [prize]: (buffs?.counts?.[prize] ?? 0) + 1 }
        return { ok: true, account: { ...paid, buffTickets: { ...buffs, counts } }, value: { type: 'goldBox', box, prize, tickets: [] } }
      }
      const unitTicket: Partial<Record<GoldBoxPrize, TicketKind>> = { legend: 'unitLegend', supreme: 'unitSupreme', commander: 'unitCommander', rainbow: 'rainbow' }
      const ut = unitTicket[prize]
      if (ut) return { ok: true, account: { ...paid, tickets: addTickets(acc.tickets, [ut]) }, value: { type: 'goldBox', box, prize, tickets: [ut] } }
      if (prize === 'topAbility') {
        const topKind = TOP_TICKET_KINDS[rng.int(TOP_TICKET_KINDS.length)]!
        return { ok: true, account: { ...paid, topTickets: { ...acc.topTickets, [topKind]: (acc.topTickets?.[topKind] ?? 0) + 1 } }, value: { type: 'goldBox', box, prize, topKind, tickets: [] } }
      }
      if (prize === 'structure') {
        const n = acc.nextStructureId ?? 1
        const st: Structure = { id: `${STRUCTURE_ID_PREFIX}${n}`, letter: rollStructureLetter(rng) }
        return { ok: true, account: { ...paid, structures: [...(acc.structures ?? []), st], nextStructureId: n + 1 }, value: { type: 'goldBox', box, prize, structure: st, tickets: [] } }
      }
      if (isGoldPrize(prize)) {
        const g = spec.gold[prize]
        return { ok: true, account: { ...paid, gold: paid.gold + g }, value: { type: 'goldBox', box, prize, tickets: [], gold: g } }
      }
      const tickets: TicketKind[] = prize === 'levelTicket' ? ['commanderLevel'] : Array.from({ length: spec.ticketSets }, () => GOLD_BOX_TICKET_SET).flat()
      return { ok: true, account: { ...paid, tickets: addTickets(acc.tickets, tickets) }, value: { type: 'goldBox', box, prize, tickets } }
    }
    case 'buy': {
      const one = SHOP_PRICES[action.kind]
      if (one === undefined) return fail('파는 물건이 아니에요.')
      const count = action.count ?? 1
      if (!Number.isInteger(count) || count < 1 || count > 9999) return fail('살 장수가 잘못됐어요.')
      const price = one * count
      if ((acc.gold ?? 0) < price) return fail(`골드가 모자라요 (${price} 골드 필요).`)
      return {
        ok: true,
        account: { ...acc, gold: acc.gold - price, tickets: { ...acc.tickets, [action.kind]: (acc.tickets[action.kind] ?? 0) + count } },
        value: { type: 'bought', kind: action.kind, price, count },
      }
    }
    case 'sell': {
      if (SHOP_PRICES[action.kind] === undefined) return fail('팔 수 없는 물건이에요.')
      const count = action.count ?? 1
      if (!Number.isInteger(count) || count < 1 || count > 9999) return fail('팔 장수가 잘못됐어요.')
      if ((acc.tickets[action.kind] ?? 0) < count) return fail('티켓이 모자라요.')
      const gold = sellPrice(action.kind) * count
      return {
        ok: true,
        account: { ...acc, gold: (acc.gold ?? 0) + gold, tickets: { ...acc.tickets, [action.kind]: acc.tickets[action.kind] - count } },
        value: { type: 'sold', kind: action.kind, gold, count },
      }
    }
    case 'promote': {
      const p = PROMOTE[action.to]
      if (!p) return fail('잘못된 승급이에요.')
      const ids = [...new Set(action.unitIds)]
      const us = ids.map(unit)
      if (us.some((u) => !u)) return fail('없는 병사가 섞여 있어요.')
      if (ids.length !== p.count) return fail(`${p.name}${p.particle} ${p.from} ${p.count}명으로 만들어요.`)
      if (us.some((u) => !promoteInput(cfg, action.to, u!))) return fail(`${p.name}${p.particle} ${p.from}만 넣을 수 있어요.`)
      // 이름 짓기는 없앰 (2026-12-04 사용자, 계급 이름 바꿀 때) — 예전 요청의 name 은 무시
      const made = promoteUnit(cfg, rng, action.to, `u${acc.nextUnitId}`)
      // 첫 전설이면 막사 확장 공사 (한번 늘면 계속, 2026-12-03 사용자)
      const expandedNow = action.to === 'legend' && rosterCap(cfg, acc) < EXPANDED_ROSTER
      return {
        ok: true,
        account: { ...acc, units: [...acc.units.filter((u) => !ids.includes(u.id)), made], nextUnitId: acc.nextUnitId + 1, ...(action.to === 'legend' ? { barracksExpanded: true } : {}) },
        value: { type: 'promoted', to: action.to, unit: made, count: ids.length, ...(expandedNow ? { expandedTo: EXPANDED_ROSTER } : {}) },
      }
    }
    case 'merge': {
      const ids = [...new Set(action.unitIds)]
      if (ids.some((id) => !unit(id))) return fail('없는 병사가 섞여 있어요.')
      const rewards = mergeRewards(rng, action.target, ids.length)
      if (!rewards) return fail(`${TICKET_NAMES[action.target] ?? '티켓'}은 ${MERGE_COST[action.target] ?? '?'}명 단위로 합성해요.`)
      const tickets = { ...acc.tickets }
      for (const k of rewards) tickets[k] = (tickets[k] ?? 0) + 1
      return {
        ok: true,
        account: { ...acc, units: acc.units.filter((u) => !ids.includes(u.id)), tickets },
        value: { type: 'merged', count: ids.length, target: action.target, rewards },
      }
    }
  }
}

/** 열린 탄인지: 다음 탄까지 (무한 탄은 101탄 이상 중 best + 1 까지) */
export function stageOpen(acc: Account, n: number): boolean {
  if (n < 1) return false
  if (n <= LAST_NORMAL_STAGE) return n <= acc.best + 1
  return acc.best >= LAST_NORMAL_STAGE && n <= Math.max(LAST_NORMAL_STAGE + 1, acc.best + 1)
}

export interface StageReport {
  stageNo: number
  placements: Placements
  /** 판 씨앗 — 탄 시작 때 (서버가) 정해 준 값 */
  seed: number
}

/**
 * 탄 보상 (2026-11-28 사용자 결정):
 * - 골드 = 기본 × 별 배율(★★★ 100% · ★★ 80% · ★ 50% · 실패 5%)
 * - 이미 깬 탄이면 그 1/10 (★★★ 다시 깸 10% · 실패 0.5%)
 * - 기본 = 6 × (10 + 탄 번호) (2026-11-30 사용자: 처음 값 2 × 의 3배 — 1.5배 → 2배 → 3배) → 50탄 처음 ★★★ 360. 골드로 특수능력 변경 티켓도 살 수 있음(상점)
 * - 깨면 LUCKY_GOLD_BP(5%) 확률로 골드 2배 (보스 +100 은 고정, 2배 안 됨)
 * - 처음 깬 탄은 + 낮은 확률로 권 1장 (어느 탄이든 같은 확률). 내림 (작은 탄의 실패는 0 일 수 있음)
 */
export const CURRENCY_NAME = '골드'
/** 기본 골드 = 처음 ★★★ 로 깼을 때: 1~100탄 1배 · 101~160탄(빙산) 1.5배 · 161탄~(무한) 2배 (2026-12-08 사용자) */
export const stageBaseGold = (n: number) =>
  n > LAST_NORMAL_STAGE ? 12 * (10 + n) : n > GIFT100_STAGE ? 9 * (10 + n) : 6 * (10 + n)
/** 별 개수별 골드 배율 (basis point): [실패, ★, ★★, ★★★] */
export const STAR_GOLD_BP: readonly number[] = [500, 5000, 8000, 10_000]
/** 이미 깬 탄을 다시 할 때 나누는 수 */
export const REPLAY_GOLD_DIV = 10
/** 별 · 처음 여부에 따른 골드 (내림) */
export const stageGold = (n: number, stars = 3, replay = false) =>
  Math.floor((stageBaseGold(n) * STAR_GOLD_BP[Math.max(0, Math.min(3, stars))]!) / 10_000 / (replay ? REPLAY_GOLD_DIV : 1))
/** 처음 깬 탄에서 권이 나올 확률 — 별 개수별 (basis point): [실패, ★ 10%, ★★ 20%, ★★★ 30%] (2026-11-30 사용자: 2배, 예전 5/10/15%) */
export const STAR_TICKET_BP: readonly number[] = [0, 1000, 2000, 3000]
/** 탄마다 티켓 확률 + 0.05% (2026-12-07 사용자) — 상한 없음(확률 자연 한계 100%), 리클리어는 1/10 */
export const TICKET_BP_PER_STAGE = 5
export const stageTicketBp = (n: number, stars: number) => (stars > 0 ? Math.min(10_000, STAR_TICKET_BP[Math.min(3, stars)]! + Math.max(0, n) * TICKET_BP_PER_STAGE) : 0)
/** 깨면 이 확률로 탄 골드 2배 (2026-11-30 사용자, 보스 +100 은 그대로) */
export const LUCKY_GOLD_BP = 500
/** 보스 탄(10·20·30…)을 처음 깨면 골드 추가 (별 상관없이, 2026-11-28) */
export const BOSS_FIRST_CLEAR_GOLD = 100
/** 다시 깬 탄의 권 확률 = 처음의 1/이만큼 (2026-11-28) */
export const REPLAY_TICKET_DIV = 10
/** 권이 나오면 어떤 권인지 (합 10000) */
export const FIRST_CLEAR_TICKET_TABLE: readonly (readonly [TicketKind, number])[] = [
  // 2026-12-04 사용자: 무지개 티켓 0.1% (뽑기 티켓 몫에서 뺌 → 합 10000 그대로)
  // 2026-12-07 사용자: 능력치 변경 희귀급(3개 유지)·전설급(4개 유지) 합 0.1% (뽑기 몫에서, 둘 나누기 7:3 은 *임시*)
  ['draw', 4930],
  ['statNormal', 3500],
  ['ability', 1000],
  ['statHigh', 400],
  ['statTop', 100],
  // 2026-11-29 사용자: 특수능력 부여 티켓도 0.5% (뽑기 티켓 몫에서 뺌 → 합 10000 그대로)
  ['abilityGrant', 50],
  ['rainbow', 10],
  ['statRare', 7],
  ['statLegend', 3],
]
export interface StageReward {
  ticketCount?: number
  gold: number
  /** 그중 보스 첫 처치 보너스 */
  bossBonus: number
  ticket: TicketKind | null
  /** 티켓이 나온 까닭: luck = 별 확률 · boss = 보스 탄 첫 클리어 확정 (2026-11-29) */
  ticketReason: 'luck' | 'boss' | null
  firstClear: boolean
  /** 골드 2배 행운 (2026-11-30) */
  luckyGold?: boolean
  /** 단어 MONEY 로 골드 2배 (2026-12-14) */
  moneyGold?: boolean
  /** 금수저 배율 (0 = 없음) — 결과 창 뱃지 */
  spoonBp?: number
  /** 40탄·100탄 돌파 선물로 받은 티켓 */
  gift?: TicketKind
  /** 어느 탄 돌파 선물인지 (40 또는 100) */
  giftStage?: number
  commanderLevelTicket?: 'unlock' | 'clear'
  /** 받은 총사령관 레벨업 티켓 수 (160탄 돌파 2장, 무한 드랍 1장) */
  commanderLevelCount?: number
}

/** ⚠ 시험용 스위치 (2026-11-29): true 면 탄을 깰 때마다 능력치 변경 티켓(최상급) 확정. 난수는 그대로 굴려서 끄면 원래 흐름 */
const TEST_FORCE_TOP_TICKET = false

/** 티켓 종류 뽑기 (FIRST_CLEAR_TICKET_TABLE 비율) */
function rollTicketKind(rng: Rng): TicketKind {
  let r = rng.int(10_000)
  for (const [k, w] of FIRST_CLEAR_TICKET_TABLE) {
    if (r < w) return k
    r -= w
  }
  return FIRST_CLEAR_TICKET_TABLE[0]![0]
}

/** 10탄 묶음 모두 ★★★ 보너스: 묶음 크기 */
export const PERFECT_BLOCK = 10

/** spoonBp = 출전한 금수저 중 가장 높은 골드 배율 (10000 = 없음) */
function rollStageReward(acc: Account, n: number, cleared: boolean, stars: number, rng: Rng, spoonBp = 10_000, money = false): StageReward {
  const replay = acc.stars[n]! > 0
  // 단어 MONEY (2026-12-14 사용자): 10% 로 탄 골드 2배. 실패 · 다시 깸도. MONEY 가 켜졌을 때만 난수를 써서 다른 판의 보상 흐름은 그대로
  if (!cleared) {
    const moneyGold = money && rng.int(10_000) < WORD_MONEY_BP
    return { gold: stageGold(n, 0, replay) * (moneyGold ? 2 : 1), bossBonus: 0, ticket: null, ticketReason: null, firstClear: false, ...(moneyGold ? { moneyGold } : {}) }
  }
  const firstClear = !replay
  // 권: 별에 따라 처음 ★ 5% · ★★ 10% · ★★★ 15%, 다시 깬 탄은 1/10 — 어떤 권인지 비율은 같음 (2026-11-28)
  let ticket: TicketKind | null = null
  let ticketReason: StageReward['ticketReason'] = null
  if (rng.int(firstClear ? 10_000 : 10_000 * REPLAY_TICKET_DIV) < stageTicketBp(n, stars)) {
    ticket = rollTicketKind(rng)
    ticketReason = 'luck'
  }
  // 보스 탄(10·20·30…) 첫 클리어 = 티켓 확정 (2026-11-29 사용자, 종류 비율은 같음). 별 확률로 이미 나왔으면 그것으로
  if (!ticket && firstClear && n % 10 === 0) {
    ticket = rollTicketKind(rng)
    ticketReason = 'boss'
  }
  // 10탄 묶음 ★★★ 보너스는 결과에서 바로 주지 않고, 스테이지 지도의 선물 상자를 눌러 받음 (claimPerfect, 2026-11-29 사용자)
  // ⚠ 시험용 (2026-11-29 사용자): 깨면 무조건 최상급 티켓 — 시험 끝나면 false 로 되돌릴 것
  if (TEST_FORCE_TOP_TICKET) ticket = 'statTop'
  const bossBonus = firstClear && n % 10 === 0 ? BOSS_FIRST_CLEAR_GOLD : 0
  // 골드 2배 행운 (5%, 2026-11-30 사용자) — 탄 골드만 2배, 보스 +100 은 고정
  const luckyGold = rng.int(10_000) < LUCKY_GOLD_BP
  // 금수저: 탄 골드만 × 배율 (보스 +100 은 그대로, 티켓 확률엔 영향 없음)
  const moneyGold = money && rng.int(10_000) < WORD_MONEY_BP
  // 행운 2배 × MONEY 2배 × 금수저(최대 1.5) — 모두 겹치면 6배
  const gold = Math.floor((stageGold(n, stars, replay) * (luckyGold ? 2 : 1) * (moneyGold ? 2 : 1) * spoonBp) / 10_000)
  return { gold: gold + bossBonus, bossBonus, ticket, ticketReason, firstClear, luckyGold, ...(moneyGold ? { moneyGold } : {}), spoonBp: spoonBp > 10_000 ? spoonBp : 0 }
}

export type StageJudgement = WaveResult & { bossLeaked: boolean; newBest: boolean; reward: StageReward }

/**
 * 탄 결과 판정: 화면이 보낸 건 탄 번호 + 배치 + 씨앗뿐. 같은 엔진으로 처음부터 다시 돌려 결과를 정함.
 * rng = 보상 난수 (서버가 굴림). skipOpenCheck = 시험판 "모든 탄 열기" 용 (서버엔 없음)
 */
const addTickets = (t: Tickets, ks: (TicketKind | null)[]): Tickets => {
  const out = { ...t }
  for (const k of ks) if (k) out[k] = (out[k] ?? 0) + 1
  return out
}

export function judgeStage(cfg: DefenseConfig, acc: Account, rep: StageReport, rng: Rng, skipOpenCheck = false, finishedAt?: number, manualStartedAt?: number): Answer<StageJudgement> {
  if (!skipOpenCheck && !stageOpen(acc, rep.stageNo)) return fail('아직 열리지 않은 탄이에요.')
  const allIds = Object.keys(rep.placements)
  // 구조물(2026-12-15)은 병사와 따로: 출전 인원 밖, 글자만
  const ids = allIds.filter((id) => !isStructureId(id))
  const structures = acc.structures ?? []
  if (allIds.some((id) => isStructureId(id) && !structures.some((st) => st.id === id))) return fail('없는 구조물이 배치돼 있어요.')
  if (commanderDeployCount(acc.units, ids) > 1) return fail('총사령관은 한 판에 한 명만 출전할 수 있어요.')
  if (ids.length === 0) return fail('병사를 한 명 이상 배치해 주세요.')
  // 깍두기(spec 24) 한 명은 인원에 안 셈
  if (deployCount(acc.units, ids) > cfg.maxDeploy) return fail(`최대 ${cfg.maxDeploy}명까지 출전할 수 있어요.`)
  if (ids.some((id) => !acc.units.some((u) => u.id === id))) return fail('없는 병사가 배치돼 있어요.')
  const stage = stageDef(rep.stageNo)
  const map = parseMap(MAP_DEFS.find((m) => m.id === stage.mapId)!)
  const cells = Object.values(rep.placements)
  if (cells.some((c) => map.tiles[c.y]?.[c.x] !== 'slot')) return fail('배치할 수 없는 칸이에요.')
  if (new Set(cells.map((c) => `${c.x},${c.y}`)).size !== cells.length) return fail('한 칸에 한 명만 놓을 수 있어요.')
  const sim = createWave(cfg, map, stage, acc.units, rep.placements, cfg.startLives, rep.seed, structures)
  const r = runWave(sim)
  const n = rep.stageNo
  // 출전한 금수저 중 가장 높은 배율 (2026-11-30 spec 22, 총사령관 2번 슬롯 포함)
  let spoonBp = 10_000
  for (const id of ids) {
    const u = acc.units.find((x) => x.id === id)
    if (!u) continue
    for (const a of unitAbilities(u)) if (a.kind === 'goldSpoon' && a.mulBp > spoonBp) spoonBp = a.mulBp
  }
  const money = deployedWords(acc.units.filter((u) => ids.includes(u.id)), placedStructureLetters(structures, rep.placements)).includes('MONEY')
  const rolled = rollStageReward(acc, n, r.cleared, r.stars, rng, spoonBp, money)
  // 40탄·100탄 돌파 선물: 처음 해당 탄 이상을 깨면 무지개 티켓 1장 확정 (난수 안 씀)
  const gift40Now = r.cleared && !acc.gift40 && acc.best < GIFT_STAGE && n >= GIFT_STAGE
  const gift100Now = r.cleared && !acc.gift100 && acc.best < GIFT100_STAGE && n >= GIFT100_STAGE
  const reward: StageReward = gift100Now
    ? { ...rolled, gift: 'rainbow', giftStage: GIFT100_STAGE }
    : gift40Now
      ? { ...rolled, gift: 'rainbow', giftStage: GIFT_STAGE }
      : rolled
  if (r.cleared) {
    if (acc.best < LAST_NORMAL_STAGE && n >= LAST_NORMAL_STAGE) {
      reward.commanderLevelTicket = 'unlock'
      reward.commanderLevelCount = COMMANDER_UNLOCK_TICKETS
    } else if (n > LAST_NORMAL_STAGE) {
      const bp = commanderTicketBp(n, r.stars, rolled.firstClear)
      const guaranteed = Math.floor(bp / 10_000)
      const rem = bp % 10_000
      const count = guaranteed + (rem > 0 && rng.int(10_000) < rem ? 1 : 0)
      if (count > 0) {
        reward.commanderLevelTicket = 'clear'
        reward.commanderLevelCount = count
      }
    }
  }
  if (r.cleared && finishedAt !== undefined && (acc.buffTickets?.rewardUntil ?? 0) > finishedAt) {
    reward.gold *= 2
    reward.bossBonus *= 2
    if (reward.ticket) reward.ticketCount = 2
    if (reward.commanderLevelTicket === 'clear') reward.commanderLevelCount = (reward.commanderLevelCount ?? 1) * 2
  }
  const extraTickets: (TicketKind | null)[] = [
    reward.ticket,
    ...(reward.ticketCount === 2 ? [reward.ticket] : []),
    gift40Now ? 'rainbow' : null,
    gift100Now ? 'rainbow' : null,
    ...Array.from({ length: reward.commanderLevelCount ?? 0 }, () => 'commanderLevel' as const),
  ]
  const weeklyRewards = r.cleared && !reward.firstClear && finishedAt !== undefined && manualStartedAt !== undefined
    ? recordWeeklyReplay(acc.weeklyRewards, manualStartedAt, finishedAt) : acc.weeklyRewards
  const next: Account = r.cleared
    ? {
        ...acc,
        weeklyRewards,
        best: Math.max(acc.best, n),
        stars: { ...acc.stars, [n]: Math.max(acc.stars[n] ?? 0, r.stars) },
        gold: (acc.gold ?? 0) + reward.gold,
        tickets: addTickets(acc.tickets, extraTickets),
        ...(gift40Now ? { gift40: true } : {}),
        ...(gift100Now ? { gift100: true } : {}),
      }
    : { ...acc, gold: (acc.gold ?? 0) + reward.gold } // 실패도 조금 (위로금)
  return { ok: true, account: next, value: { ...r, bossLeaked: sim.bossLeaked, newBest: r.cleared && n > acc.best, reward } }
}
