import type { Rng } from './rng.ts'
import type { TicketKind } from './barracks.ts'
import { BUFF_TICKET_NAMES, type BuffTicketKind } from './buffTickets.ts'
import { LETTERS } from './words.ts'

/**
 * 구조물 · 황금 상자 (2026-12-15 사용자, docs/design.md "황금 상자 · 구조물").
 * - 구조물 = 알파벳 1자만 가진 배치물 (기능 없음 — 사용자 확정 · 추천). 글자는 처음 정해지면 못 바꿈
 * - 판의 배치 칸을 차지 · 출전 인원(10명)엔 안 셈 · 판에 놓는 개수 제한 없음(빈 배치 칸까지)
 * - 출전한 사령관 글자 + 놓인 구조물 글자로 단어가 켜짐 (words.ts)
 * - 얻는 곳: 상점 10만 · 5만 상자(골드)로만
 */
export interface Structure {
  id: string
  /** 보통 1자. 글자 묶기(2026-12-23)로 만든 병사는 2~3자, 알파벳순 (예: 'LOS') */
  letter: string
}

/** 글자 묶기로 만든 병사인가 (다시 묶기 · 합치기 · 무지개로 바꾸기 불가) */
export const isBoundStructure = (s: Structure) => s.letter.length > 1

/** 구조물 id 머리 ("st1", "st2" …) — 병사 id("u1")와 겹치지 않게 */
export const STRUCTURE_ID_PREFIX = 'st'
export const isStructureId = (id: string) => id.startsWith(STRUCTURE_ID_PREFIX)

export type GoldBoxPrize =
  | BuffTicketKind
  | 'legend'
  | 'levelTicket'
  | 'structure'
  | 'supreme'
  /** 최상급 특수능력 티켓 (2026-12-23 사용자): 능력 이름이 적혀 나옴 */
  | 'topAbility'
  | 'commander'
  | 'rainbow'
  | 'gold1'
  | 'gold2'
  | 'gold3'
  | 'gold4'
  | 'ticketSet'

/** 상자 종류 (2026-12-15 사용자, v183): 10만 상자 · 5만 상자 (예전 "황금 상자" = 10만 상자) */
export type GoldBoxKind = 'b100k' | 'b50k'
export const GOLD_BOX_KINDS: readonly GoldBoxKind[] = ['b100k', 'b50k']

export interface GoldBoxSpec {
  name: string
  price: number
  /** 확률 (bp, 합 10000) */
  table: readonly (readonly [GoldBoxPrize, number])[]
  /** 골드 결과 금액 (gold1 → gold4) */
  gold: Readonly<Record<'gold1' | 'gold2' | 'gold3' | 'gold4', number>>
  /** 티켓 세트 결과에 주는 세트 수 */
  ticketSets: number
}

/**
 * 상자 표 (2026-12-15 사용자 확정, v183 — docs/design.md "10만 · 5만 상자").
 * 10만: 총사령관 0.5 · 레벨업 티켓 5 · 알파벳 5 · 사령관 1 · 모범 10 · 무지개 30 · 골드 3만/5만/10만/20만 5/3/2/1 · 티켓 세트 2세트 37.5
 * 5만: 총사령관 0.2 · 레벨업 티켓 2 · 알파벳 2 · 사령관 0.5 · 모범 5 · 무지개 12 · 골드 1만/3만/5만/10만 5/3/2/1 · 티켓 세트 1세트 67.3
 * 원칙: 같은 골드면 10만 상자가 더 좋음 (평균 가치 무지개 2.53명 대 2.30명 / 10만 골드, 사령관·모범은 같음)
 * 2026-12-23: 최상급 특수능력 티켓 10만 1% · 5만 0.4% (티켓 세트 몫에서 뺌 → 25.5% · 62.9%)
 */
export const GOLD_BOXES: Readonly<Record<GoldBoxKind, GoldBoxSpec>> = {
  b100k: {
    name: '10만 상자',
    price: 100_000,
    table: [
      ['legend', 50],
      ['levelTicket', 500],
      ['structure', 500],
      ['supreme', 100],
      ['topAbility', 100],
      ['commander', 1000],
      ['rainbow', 3000],
      ['gold1', 500],
      ['gold2', 300],
      ['gold3', 200],
      ['gold4', 100],
      ['rewardBoost', 300],
      ['autoSpeed2', 500],
      ['autoSpeed4', 300],
      ['ticketSet', 2550],
    ],
    gold: { gold1: 30_000, gold2: 50_000, gold3: 100_000, gold4: 200_000 },
    ticketSets: 2,
  },
  b50k: {
    name: '5만 상자',
    price: 50_000,
    table: [
      ['legend', 20],
      ['levelTicket', 200],
      ['structure', 200],
      ['supreme', 50],
      ['topAbility', 40],
      ['commander', 500],
      ['rainbow', 1200],
      ['gold1', 500],
      ['gold2', 300],
      ['gold3', 200],
      ['gold4', 100],
      ['rewardBoost', 100],
      ['autoSpeed2', 200],
      ['autoSpeed4', 100],
      ['ticketSet', 6290],
    ],
    gold: { gold1: 10_000, gold2: 30_000, gold3: 50_000, gold4: 100_000 },
    ticketSets: 1,
  },
}

/** 10만 상자 값 · 표 (예전 이름 유지) */
export const GOLD_BOX_PRICE = GOLD_BOXES.b100k.price
export const GOLD_BOX_TABLE = GOLD_BOXES.b100k.table

/** 티켓 세트 1세트 (2026-12-15 사용자, v178): 뽑기 · 능력치 변경 보통 · B급 · A급 · 특수능력 변경 · 특수능력 부여 각 1장 */
export const GOLD_BOX_TICKET_SET: readonly TicketKind[] = ['draw', 'statNormal', 'statHigh', 'statTop', 'ability', 'abilityGrant']

export const isGoldPrize = (p: GoldBoxPrize): p is 'gold1' | 'gold2' | 'gold3' | 'gold4' => p.startsWith('gold')

/** 결과 이름 (상자마다 골드 금액 · 세트 수가 다름) */
export function goldBoxPrizeName(box: GoldBoxKind, p: GoldBoxPrize): string {
  const spec = GOLD_BOXES[box]
  if (isGoldPrize(p)) return `${(spec.gold[p] / 10_000).toLocaleString()}만 골드`
  if (p === 'ticketSet') return spec.ticketSets > 1 ? `티켓 세트 ${spec.ticketSets}세트` : '티켓 세트'
  return GOLD_BOX_PRIZE_NAMES[p]
}

export const GOLD_BOX_PRIZE_NAMES: Readonly<Record<Exclude<GoldBoxPrize, 'gold1' | 'gold2' | 'gold3' | 'gold4' | 'ticketSet'>, string>> = {
  ...BUFF_TICKET_NAMES,
  legend: '총사령관 티켓',
  levelTicket: '총사령관 레벨업 티켓 1장',
  structure: '알파벳 병사 (A~Z 중 1개 팻말)',
  supreme: '사령관 티켓',
  topAbility: '최상급 특수능력 티켓',
  commander: '모범병사 티켓',
  rainbow: '무지개 티켓',
}

export function rollGoldBoxPrize(rng: Rng, box: GoldBoxKind = 'b100k'): GoldBoxPrize {
  let r = rng.int(10_000)
  for (const [k, w] of GOLD_BOXES[box].table) {
    if (r < w) return k
    r -= w
  }
  return 'ticketSet'
}

/** 알파벳 바꾸기 (2026-12-16 사용자): 알파벳 STRUCTURE_MERGE_COUNT 개 이상 → 새 알파벳 1개. 넣은 글자들은 새 글자에서 빠짐 (남은 글자 중 같은 확률) · 서로 다른 글자는 25종까지 (26종이면 나올 글자가 없음) */
export const STRUCTURE_MERGE_COUNT = 5
export const STRUCTURE_MERGE_MAX_KINDS = 25
export function mergeStructureLetter(rng: Rng, used: readonly string[]): string {
  const pool = [...LETTERS].filter((l) => !used.includes(l))
  return pool[rng.int(pool.length)]!
}

/**
 * 무지개로 알파벳 바꾸기 (2026-12-17 사용자): 합치기는 5개 → 1개라 4개가 사라짐 → 그 손해 없이
 * 알파벳 1개 + **같은 점수** 무지개(88~99점, 계급 없음) STRUCTURE_REROLL_RAINBOWS 명 → 그 알파벳 글자만 A~Z 중 지금 글자 빼고 무작위 (자리 · id 그대로)
 */
export const STRUCTURE_REROLL_RAINBOWS = 5
export function rerollStructureLetter(rng: Rng, from: string): string {
  const pool = [...LETTERS].filter((l) => l !== from)
  return pool[rng.int(pool.length)]!
}

/** 새 구조물 글자: A~Z 무작위 */
export const rollStructureLetter = (rng: Rng) => LETTERS[rng.int(LETTERS.length)]!

/**
 * 글자 묶기 (2026-12-23 사용자): 한 글자 알파벳 병사 2~3명 → 그 글자를 모두 든 병사 1명 (배치 칸 1개).
 * 실패하면 넣은 병사 모두 사라짐. 팻말 글자는 알파벳순
 */
export const STRUCTURE_BIND_BP: Readonly<Record<number, number>> = { 2: 5000, 3: 2500 }
export const STRUCTURE_BIND_MAX = 3
export const boundLetters = (letters: readonly string[]) => [...letters].sort().join('')

/** 알파벳 병사들이 든 글자를 한 글자씩 (묶은 병사는 여러 글자) */
export const structureLetters = (structures: readonly Structure[]): string[] =>
  structures.filter((s) => s.letter.length <= STRUCTURE_BIND_MAX).flatMap((s) => [...s.letter].filter((l) => LETTERS.includes(l)))

/** 배치에 놓인 구조물 글자 */
export const placedStructureLetters = (structures: readonly Structure[], placements: Readonly<Record<string, unknown>>) =>
  structureLetters(structures.filter((s) => placements[s.id]))
