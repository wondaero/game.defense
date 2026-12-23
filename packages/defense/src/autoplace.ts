import type { DefenseConfig } from './config.ts'
import { inRange, type Cell, type GameMap } from './map.ts'
import { baseStats, heavyStrikeOf, unitReaches, statScore, type UnitInstance } from './roster.ts'
import { placedMorale, type Placements } from './sim.ts'
import { deployCount } from './abilities.ts'
import { WORDS } from './words.ts'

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
export function attackCellCount(cfg: DefenseConfig, map: GameMap, cell: Cell, unit: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'ability' | 'ability2' | 'rank'>, plus = 0): number {
  const r = baseStats(cfg, unit).range + (heavyStrikeOf(unit) ? 0 : Math.min(2, plus))
  return map.path.reduce((n, c) => n + (unitReaches(cfg, unit.ability, cell, c, r, false, unit.ability2) ? 1 : 0), 0)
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
 * - 능력치 점수 높은 캐릭부터, 동점이면 계급·레벨·id 순
 * - 실제 사거리 안에 드는 길 칸이 가장 많은 빈 자리를 선택
 * - 이미 놓은 캐릭·자리는 그대로 두고 빈 자리만 채움. 같은 입력이면 항상 같은 결과
 */
export function smartPlace(cfg: DefenseConfig, map: GameMap, roster: readonly UnitInstance[], existing: Placements = {}): Placements {
  const key = (c: Cell) => `${c.x},${c.y}`
  const slots: Cell[] = []
  map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
  const p: Placements = { ...existing }
  const used = new Set(Object.values(existing).map((c) => key(c!)))
  // 깍두기(spec 24)는 인원에 안 셈 → 이미 놓인 깍두기가 없으면 가장 좋은 깍두기 한 명을 덤으로 (2026-12-01)
  const left = cfg.maxDeploy - deployCount(roster, Object.keys(existing))
  const ghostFree = !roster.some((u) => existing[u.id] && (u.ability?.kind === 'ghost' || u.ability2?.kind === 'ghost'))
  // 계급과 레벨은 점수가 같을 때만 비교
  const rankW = (u: UnitInstance) => (u.rank === 'legend' ? 2 : u.rank === 'supreme' ? 1 : 0)
  const sorted = roster
    .filter((u) => !existing[u.id])
    .map((u) => ({ u, score: statScore(cfg, u) }))
    .sort((a, b) => b.score - a.score || rankW(b.u) - rankW(a.u) || (b.u.commanderLevel ?? 1) - (a.u.commanderLevel ?? 1) || (a.u.id < b.u.id ? -1 : 1))
  const units = pickDeploy(cfg, sorted.map(({ u }) => u), left, ghostFree, !roster.some((u) => u.rank === 'legend' && existing[u.id]))
  const placed = roster.filter(u => existing[u.id])
  for (const u of units) {
    let best: Cell | undefined
    let bestN = 0
    for (const slot of slots) {
      if (used.has(key(slot))) continue
      const { plus } = placedMorale(cfg, placed, p, u, slot)
      const count = attackCellCount(cfg, map, slot, u, plus)
      if (count > bestN) {
        best = slot
        bestN = count
      }
    }
    if (!best) continue
    p[u.id] = best
    used.add(key(best))
    placed.push(u)
  }
  return p
}

/**
 * 자동 배치 알파벳 (2026-12-18 사용자): 병사를 놓은 뒤 남은 칸에, 단어 완성에 쓰이는 알파벳만.
 * - 출전 사령관 글자 + 후보 알파벳으로 완성할 수 있는 단어 묶음 중 단어가 가장 많고(같으면 놓을 글자가 적은) 묶음을 고름 — 단어끼리 글자를 같이 씀
 * - 완성에 안 쓰이는 글자(어떤 단어에도 없는 글자 · 필요보다 많은 같은 글자)는 안 놓음
 * - 자리는 길이 가장 적게 닿는 빈칸부터 (병사에게 좋은 칸을 비워 둠). 칸이 모자라면 그 안에서 단어가 가장 많은 묶음
 */
export function placeLetters(map: GameMap, placements: Placements, unitLetters: readonly string[], candidates: readonly { id: string; letter: string }[]): Placements {
  const key = (c: Cell) => `${c.x},${c.y}`
  const used = new Set(Object.values(placements).map((c) => key(c!)))
  const free: { cell: Cell; near: number }[] = []
  map.tiles.forEach((row, y) =>
    row.forEach((t, x) => {
      if (t !== 'slot' || used.has(`${x},${y}`)) return
      let near = 0
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (map.tiles[y + dy]?.[x + dx] === 'path') near++
      free.push({ cell: { x, y }, near })
    }),
  )
  free.sort((a, b) => a.near - b.near || a.cell.y - b.cell.y || a.cell.x - b.cell.x)
  const count = (s: Iterable<string>) => {
    const m = new Map<string, number>()
    for (const c of s) m.set(c, (m.get(c) ?? 0) + 1)
    return m
  }
  const fromUnits = count(unitLetters)
  type Item = { id: string; letter: string }
  const pool = new Map<string, Item[]>()
  /** 글자를 묶은 병사 (2026-12-23): 필요한 글자를 2개 이상 채우면 한 글자 병사보다 먼저 */
  const bound: Item[] = []
  for (const c of [...candidates].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    if (placements[c.id]) continue
    if (c.letter.length > 1) bound.push(c)
    else pool.set(c.letter, [...(pool.get(c.letter) ?? []), c])
  }
  const covers = (it: Item, need: ReadonlyMap<string, number>) => {
    let k = 0
    for (const [c, n] of count(it.letter)) k += Math.min(n, need.get(c) ?? 0)
    return k
  }
  /** need 를 채울 병사 고르기 (못 채우면 null) */
  const pick = (need: Map<string, number>): Item[] | null => {
    const out: Item[] = []
    const left = [...bound]
    const takeBound = (min: number) => {
      for (;;) {
        let bi = -1
        let bk = min - 1
        left.forEach((it, i) => {
          const k = covers(it, need)
          if (k > bk) {
            bk = k
            bi = i
          }
        })
        if (bi < 0) return
        const it = left.splice(bi, 1)[0]!
        for (const c of it.letter) if ((need.get(c) ?? 0) > 0) need.set(c, need.get(c)! - 1)
        out.push(it)
      }
    }
    if (left.length) takeBound(2)
    for (const [c, n] of need) {
      const singles = (pool.get(c) ?? []).slice(0, n)
      out.push(...singles)
      need.set(c, n - singles.length)
    }
    if (left.length) takeBound(1)
    return [...need.values()].some((n) => n > 0) ? null : out
  }
  let best: { words: number; items: Item[] } | null = null
  for (let mask = 1; mask < 1 << WORDS.length; mask++) {
    const req = new Map<string, number>()
    let words = 0
    for (let i = 0; i < WORDS.length; i++) {
      if (!(mask & (1 << i))) continue
      words++
      for (const [c, n] of count(WORDS[i]!)) req.set(c, Math.max(req.get(c) ?? 0, n))
    }
    if (best && words < best.words) continue
    const need = new Map<string, number>()
    for (const [c, n] of req) {
      const k = Math.max(0, n - (fromUnits.get(c) ?? 0))
      if (k) need.set(c, k)
    }
    const items = pick(need)
    if (!items || items.length > free.length) continue
    if (!best || words > best.words || items.length < best.items.length) best = { words, items }
  }
  const p: Placements = { ...placements }
  if (!best) return p
  best.items.sort((a, b) => a.letter.localeCompare(b.letter)).forEach((st, i) => (p[st.id] = free[i]!.cell))
  return p
}
