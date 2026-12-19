import { describe, expect, it } from 'vitest'
import { abilityDesc, createRngState, createWave, makeConfig, MAP_DEFS, MINE_MAX, parseMap, rollAbility, Rng, smartPlace, stageDef, stepWave, topAbilityOf, type Ability, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig()
const st = stageDef(30)
const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
const unit = (i: number, ability: Ability): UnitInstance => ({ id: `m${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 3, agility: 8, resist: 5, ability })
const mine = (count: number, amountBp = 100): Ability => ({ kind: 'mine', chanceBp: 10_000, amountBp, count })

describe('지뢰 (2026-12-19 사용자)', () => {
  it('뽑기 표 · 최상급 · 설명', () => {
    expect(topAbilityOf('mine')).toEqual({ kind: 'mine', chanceBp: 1000, amountBp: 200, count: 3 })
    expect(abilityDesc(mine(2))).toContain('지뢰 2개')
    const rng = new Rng(createRngState('mine-roll'))
    let seen = 0
    for (let i = 0; i < 3000; i++) {
      const a = rollAbility(rng)
      if (a.kind !== 'mine') continue
      seen++
      expect(a.chanceBp).toBe(1000)
      expect([100, 200]).toContain(a.amountBp)
      expect([1, 2, 3]).toContain(a.count)
    }
    expect(seen).toBeGreaterThan(0)
  })

  it('10명이 다 터져도 판 위 지뢰는 MINE_MAX 개 · 다른 구조물과 칸 안 겹침 · 출발·도착 칸 제외', () => {
    const units = Array.from({ length: 10 }, (_, i) =>
      i < 6 ? unit(i, mine(3)) : i < 8 ? unit(i, { kind: 'obstacle', chanceBp: 10_000, obstacle: 'damage', amountBp: 2000, count: 2 }) : unit(i, { kind: 'checkpoint', chanceBp: 10_000, count: 2 }),
    )
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 11)
    for (let t = 0; t < 20 * 60 && !sim.done; t++) stepWave(sim)
    const mines = sim.obstacles.filter((o) => o.kind === 'mine')
    expect(mines.length).toBe(MINE_MAX)
    expect(new Set(sim.obstacles.map((o) => o.index)).size).toBe(sim.obstacles.length)
    for (const o of mines) {
      expect(o.index).toBeGreaterThan(0)
      expect(o.index).toBeLessThan(map.path.length - 1)
      expect(sim.checkpoints).not.toContain(o.index)
    }
  })

  it('밟으면 3×3 슬라임이 최대 체력 % 를 받고, 같은 슬라임은 같은 지뢰에 한 번만 터뜨림', () => {
    const sim = createWave(cfg, map, st, [unit(0, mine(1))], smartPlace(cfg, map, [unit(0, mine(1))]), cfg.startLives, 3)
    let mineEvents = 0
    let hits = 0
    for (let t = 0; t < 40 * 60 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type !== 'mine') continue
        mineEvents++
        hits += e.hits.length
        for (const h of e.hits) expect(h.amount).toBeGreaterThan(0)
      }
    }
    expect(mineEvents).toBeGreaterThan(0)
    expect(hits).toBeGreaterThanOrEqual(mineEvents)
    for (const m of sim.monsters) expect(new Set(m.mineHit).size).toBe(m.mineHit.length)
  })

  it('판이 꽉 차 있으면 발동 안 함 (판당 1회 기회도 안 씀)', () => {
    const units = Array.from({ length: 4 }, (_, i) => unit(i, mine(1)))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 5)
    for (let t = 0; t < 20 * 60 && !sim.done; t++) stepWave(sim)
    expect(sim.obstacles.filter((o) => o.kind === 'mine').length).toBe(MINE_MAX)
    // 4명 중 지뢰를 실제로 놓은 병사만 기회를 씀 → 1명은 안 씀
    expect(sim.units.filter((u) => u.mineUsed).length).toBe(MINE_MAX)
  })
})
