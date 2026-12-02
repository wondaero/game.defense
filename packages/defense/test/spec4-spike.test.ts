import { describe, expect, it } from 'vitest'
import { createWave, makeConfig, MAP_DEFS, parseMap, smartPlace, SPIKE_MAX, stageDef, stepWave, SWAMP_MAX, type UnitInstance } from '../src/index.ts'

describe('spec 병사 4 가시 장애물 — 판 전체 최대 개수 (2026-12-02)', () => {
  it('가시 병사 10명이 다 터져도 판 위 가시는 SPIKE_MAX 개까지', () => {
    const cfg = makeConfig()
    const st = stageDef(30)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `s${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 3, agility: 8, resist: 5, ability: { kind: 'obstacle', chanceBp: 10_000, obstacle: 'damage', amountBp: 2000, count: 2 } }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 7)
    for (let t = 0; t < 20 * 60 && !sim.done; t++) stepWave(sim)
    const spikes = sim.obstacles.filter((o) => o.kind === 'damage').length
    expect(spikes).toBeGreaterThan(0)
    expect(spikes).toBeLessThanOrEqual(SPIKE_MAX)
  })
  it('늪도 판 전체 최대 SWAMP_MAX 개 (2026-12-02)', () => {
    const cfg = makeConfig()
    const st = stageDef(30)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `w${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 3, agility: 8, resist: 5, ability: { kind: 'obstacle', chanceBp: 10_000, obstacle: 'slow', amountBp: 6000, count: 2 } }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 7)
    for (let t = 0; t < 20 * 60 && !sim.done; t++) stepWave(sim)
    const swamps = sim.obstacles.filter((o) => o.kind === 'slow').length
    expect(swamps).toBeGreaterThan(0)
    expect(swamps).toBeLessThanOrEqual(SWAMP_MAX)
  })
})
