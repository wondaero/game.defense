import type { Rng } from './rng.ts'
import type { TicketKind } from './barracks.ts'
import { LETTERS } from './words.ts'

/**
 * 구조물 · 황금 상자 (2026-12-15 사용자, docs/design.md "황금 상자 · 구조물").
 * - 구조물 = 알파벳 1자만 가진 배치물 (기능 없음 — 사용자 확정 · 추천). 글자는 처음 정해지면 못 바꿈
 * - 판의 배치 칸을 차지 · 출전 인원(10명)엔 안 셈 · 판에 놓는 개수 제한 없음(빈 배치 칸까지)
 * - 출전한 사령관 글자 + 놓인 구조물 글자로 단어가 켜짐 (words.ts)
 * - 얻는 곳: 상점 황금 상자(골드)로만
 */
export interface Structure {
  id: string
  letter: string
}

/** 구조물 id 머리 ("st1", "st2" …) — 병사 id("u1")와 겹치지 않게 */
export const STRUCTURE_ID_PREFIX = 'st'
export const isStructureId = (id: string) => id.startsWith(STRUCTURE_ID_PREFIX)

/** 황금 상자 값 (골드, 2026-12-15 사용자) */
export const GOLD_BOX_PRICE = 100_000

export type GoldBoxPrize = 'legend' | 'levelTicket' | 'structure' | 'supreme' | 'commander' | 'rainbow' | 'ticketSet'
/**
 * 황금 상자 확률 (bp, 합 10000 — 2026-12-15 사용자, v178): 총사령관 0.5% · 총사령관 레벨업 티켓 1장 5% · 구조물 5% · 사령관 1% ·
 * 모범병사 10% · 무지개 30% · 티켓 세트 48.5% (v177: 구조물 25 · 모범 10 · 무지개 10 · 세트 49.5)
 */
export const GOLD_BOX_TABLE: readonly (readonly [GoldBoxPrize, number])[] = [
  ['legend', 50],
  ['levelTicket', 500],
  ['structure', 500],
  ['supreme', 100],
  ['commander', 1000],
  ['rainbow', 3000],
  ['ticketSet', 4850],
]
/** 티켓 세트 (2026-12-15 사용자, v178): 뽑기 · 능력치 변경 보통 · B급 · A급 · 특수능력 변경 · 특수능력 부여 각 1장 */
export const GOLD_BOX_TICKET_SET: readonly TicketKind[] = ['draw', 'statNormal', 'statHigh', 'statTop', 'ability', 'abilityGrant']

export const GOLD_BOX_PRIZE_NAMES: Readonly<Record<GoldBoxPrize, string>> = {
  legend: '총사령관',
  levelTicket: '총사령관 레벨업 티켓 1장',
  structure: '알파벳 (글자 1개 팻말)',
  supreme: '사령관',
  commander: '모범병사',
  rainbow: '무지개 병사',
  ticketSet: '티켓 세트 (뽑기 · 능력치 변경 보통·B급·A급 · 특수능력 변경 · 특수능력 부여 각 1장)',
}

export function rollGoldBoxPrize(rng: Rng): GoldBoxPrize {
  let r = rng.int(10_000)
  for (const [k, w] of GOLD_BOX_TABLE) {
    if (r < w) return k
    r -= w
  }
  return 'ticketSet'
}

/** 새 구조물 글자: A~Z 무작위 */
export const rollStructureLetter = (rng: Rng) => LETTERS[rng.int(LETTERS.length)]!

/** 배치에 놓인 구조물 글자 */
export const placedStructureLetters = (structures: readonly Structure[], placements: Readonly<Record<string, unknown>>) =>
  structures.filter((s) => placements[s.id] && LETTERS.includes(s.letter) && s.letter.length === 1).map((s) => s.letter)
