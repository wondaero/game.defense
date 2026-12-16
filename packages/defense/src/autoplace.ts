import type { DefenseConfig } from './config.ts'
import { inRange, type Cell, type GameMap } from './map.ts'
import { baseStats, heavyStrikeOf, unitReaches, statScore, type UnitInstance } from './roster.ts'
import type { Placements } from './sim.ts'
import { deployCount } from './abilities.ts'

/**
 * 출전할 병사 고르기 (2026-12-01 spec 24): 좋은 순 목록 앞에서부터 인원(left)만큼, 깍두기는 한 명까지 인원에 안 세고 덤으로.
 * ghostFree = 아직 덤 자리가 남았나 (이미 놓인 깍두기가 있으면 false)
 */
export function pickDeploy<U extends Pick<UnitInstance, 'ability' | 'ability2' | 'rank'>>(cfg: DefenseConfig, ranked: readonly U[], left = cfg.maxDeploy, ghostFree = true, commanderFree = true): U[] {
  const out: U[] = []
  let counted = 0
  let free = ghostFree
  for (const u of ranked) {
    if (u.rank === 'legend' && !commanderFree) continue
    if (free && (u.ability?.kind === 'ghost' || u.ability2?.kind === 'ghost')) {
      out.push(u)
      free = false
      if (u.rank === 'legend') commanderFree = false
    } else if (counted < left) {
      out.push(u)
      counted++
      if (u.rank === 'legend') commanderFree = false
    }
  }
  return out
}

/**
 * 공격 칸 수 (2026-11-28): 이 자리에 선 캐릭의 사거리 안에 들어오는 길 칸 수.
 * 사거리는 특수능력(호크아이 등)까지 더한 값 · 설정의 사거리 모양(마름모/네모)을 따름
 */
/** plus = 사거리에 더할 값 (배치 자리에서 사기 충전을 받으면 +1, 2026-11-30) */
export function attackCellCount(cfg: DefenseConfig, map: GameMap, cell: Cell, unit: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'ability' | 'ability2'>, plus = 0): number {
  const r = baseStats(cfg, unit).range + (heavyStrikeOf(unit) ? 0 : Math.min(2, plus))
  return map.path.reduce((n, c) => n + (inRange(cell, c, r, cfg.rangeShape) ? 1 : 0), 0)
}

/**
 * 간단 자동 배치 (탄 체력 보정·시뮬용. 사람보다 서툼).
 * 공격력·공속이 높은 캐릭부터, 아직 덜 덮인 길 칸을 사거리에 많이 넣는 배치 칸에 세운다.
 * 정수 점수 + 고정 순서라 같은 입력이면 항상 같은 배치.
 */
export function autoPlace(cfg: DefenseConfig, map: GameMap, roster: readonly UnitInstance[]): Placements {
  const slots: Cell[] = []
  map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
  // 이미 많이 덮인 길 칸은 점수를 덜 줌 → 화력이 길 전체에 고르게
  const cover = map.path.map(() => 0)
  const score = (s: Cell, r: number) => map.path.reduce((sum, c, i) => sum + (inRange(s, c, r, cfg.rangeShape) ? Math.floor(1200 / (1 + cover[i]!)) : 0), 0)
  const ranked = [...roster].sort((a, b) => b.atk * b.attackSpeed - a.atk * a.attackSpeed)
  // 깍두기(spec 24)는 인원에 안 셈 → 가장 센 깍두기 한 명은 덤 (2026-12-01)
  const units = pickDeploy(cfg, ranked)
  const p: Placements = {}
  const used = new Set<string>()
  for (const u of units) {
    let best: Cell | null = null
    let bestScore = -1
    for (const s of slots) {
      if (used.has(`${s.x},${s.y}`)) continue
      const v = score(s, baseStats(cfg, u).range)
      if (v > bestScore) {
        best = s
        bestScore = v
      }
    }
    if (!best) break
    used.add(`${best.x},${best.y}`)
    p[u.id] = best
    map.path.forEach((c, i) => unitReaches(cfg, u.ability, best, c, baseStats(cfg, u).range, false, u.ability2) && cover[i]!++)
  }
  return p
}

/** 길이 꺾이는 칸 (앞뒤 칸 방향이 다른 칸) */
export function pathCorners(map: GameMap): Cell[] {
  const out: Cell[] = []
  for (let i = 1; i < map.path.length - 1; i++) {
    const a = map.path[i - 1]!
    const b = map.path[i]!
    const c = map.path[i + 1]!
    if (b.x - a.x !== c.x - b.x || b.y - a.y !== c.y - b.y) out.push(b)
  }
  return out
}

/**
 * 스마트 배치 (2026-11-28, 배치 화면 "자동 배치" 버튼):
 * - 능력치 점수 높은 캐릭부터 (특수능력은 안 봄)
 * - 길 꺾이는 칸 바로 옆(대각선 포함) 배치 칸 = 코너 자리를 먼저 차지
 * - 코너가 다 차면 나머지 칸 중 공격 칸 수가 많은 곳
 * - 이미 놓은 캐릭·자리는 그대로 두고 빈 자리만 채움. 같은 입력이면 항상 같은 결과
 */
export function smartPlace(cfg: DefenseConfig, map: GameMap, roster: readonly UnitInstance[], existing: Placements = {}): Placements {
  const key = (c: Cell) => `${c.x},${c.y}`
  const slots: Cell[] = []
  map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
  const corners = pathCorners(map)
  const isCorner = new Set(slots.filter((s) => corners.some((c) => Math.abs(c.x - s.x) <= 1 && Math.abs(c.y - s.y) <= 1)).map(key))
  const p: Placements = { ...existing }
  const used = new Set(Object.values(existing).map((c) => key(c!)))
  // 깍두기(spec 24)는 인원에 안 셈 → 이미 놓인 깍두기가 없으면 가장 좋은 깍두기 한 명을 덤으로 (2026-12-01)
  const left = cfg.maxDeploy - deployCount(roster, Object.keys(existing))
  const ghostFree = !roster.some((u) => existing[u.id] && (u.ability?.kind === 'ghost' || u.ability2?.kind === 'ghost'))
  // 계급이 높은 병사부터 (전설 > 총사령관 > 점수순, 2026-12-01)
  const rankW = (u: UnitInstance) => (u.rank === 'legend' ? 2 : u.rank === 'supreme' ? 1 : 0)
  const sorted = roster
    .filter((u) => !existing[u.id])
    .map((u) => ({ u, score: statScore(cfg, { ...u, ability: null }) }))
    .sort((a, b) => rankW(b.u) - rankW(a.u) || (b.u.commanderLevel ?? 1) - (a.u.commanderLevel ?? 1) || b.score - a.score || (a.u.id < b.u.id ? -1 : 1))
  const units = pickDeploy(cfg, sorted.map((x) => x.u), left, ghostFree, !roster.some((u) => u.rank === 'legend' && existing[u.id])).map((u) => sorted.find((x) => x.u === u)!)
  for (const { u } of units) {
    const free = slots.filter((s) => !used.has(key(s)))
    if (!free.length) break
    const heavy = heavyStrikeOf(u)
    const rangeUnit = heavy ? u : { ...u, ability: null }
    const corner = free.filter((s) => isCorner.has(key(s)) && (!heavy || attackCellCount(cfg, map, s, rangeUnit) > 0))
    const pool = corner.length ? corner : free
    let best: Cell | null = null
    let bestN = -1
    for (const s of pool) {
      const n = attackCellCount(cfg, map, s, rangeUnit)
      if (n > bestN) {
        best = s
        bestN = n
      }
    }
    if (bestN <= 0 && heavy) continue
    if (!best || bestN <= 0) break
    p[u.id] = best
    used.add(key(best))
  }
  return p
}
