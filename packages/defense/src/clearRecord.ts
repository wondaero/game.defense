import type { DefenseConfig } from './config.ts'
import { commanderLevelOf, statTier, type UnitInstance } from './roster.ts'
import { isStructureId } from './structures.ts'

/**
 * 탄을 깬 덱 기록 (2026-12-26 사용자: 스테이지 랭킹은 "그 스테이지를 깬 병사 중 가장 좋은 병사"). 서버가 판을 판정한 뒤 저장.
 * 등급: 1~6 = 하양~무지개 · 7 = 모범병사(100점) · 8 = 사령관 · 9 = 총사령관
 */
export interface ClearRecord {
  /** 덱에서 가장 높은 등급 */
  grade: number
  /** 그 병사의 총사령관 레벨 (총사령관이 아니면 0) */
  level: number
  /** 출전한 병사 수 (깍두기 포함, 알파벳 병사 빼고) */
  count: number
  /** 알파벳 병사를 놓았나 */
  letters: boolean
  /** 등급별 인원 { 등급: 수 } */
  deck: Record<number, number>
  /** 가장 좋은 병사 (깬 순간의 모습) */
  unit: UnitInstance
}

export function unitGrade(cfg: DefenseConfig, u: UnitInstance): number {
  if (u.rank) return u.rank === 'legend' ? 9 : 8
  const t = statTier(cfg, u)
  return t.score >= 100 ? 7 : t.tier
}

/** 가장 좋은 병사: 등급 → 점수 → 총사령관 레벨 → 특수능력 많은 쪽 → 먼저 있던 병사 */
export function clearRecord(cfg: DefenseConfig, units: readonly UnitInstance[], placements: Readonly<Record<string, unknown>>): ClearRecord | null {
  const deck: Record<number, number> = {}
  let top: { u: UnitInstance; key: number[] } | null = null
  let count = 0
  for (const u of units) {
    if (!placements[u.id]) continue
    count++
    const grade = unitGrade(cfg, u)
    deck[grade] = (deck[grade] ?? 0) + 1
    const key = [grade, statTier(cfg, u).score, u.rank === 'legend' ? commanderLevelOf(u) : 0, (u.ability ? 1 : 0) + (u.ability2 ? 1 : 0)]
    const diff = top ? key.map((k, i) => k - top!.key[i]!).find((d) => d !== 0) : 1
    if (diff !== undefined && diff > 0) top = { u, key }
  }
  if (!top) return null
  return { grade: top.key[0]!, level: top.key[2]!, count, letters: Object.keys(placements).some(isStructureId), deck, unit: top.u }
}
