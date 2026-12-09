import { describe, expect, it } from 'vitest'
import { createWave, makeConfig, MAP_DEFS, normalizeAbility, parseMap, smartPlace, SPIKE_MAX, stageDef, stepWave, SWAMP_MAX, type UnitInstance } from '../src/index.ts'

describe('spec 병사 4 가시 장애물 · 공사중(구 늪 분리) — 판 전체 최대 개수', () => {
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
  it('구 늪(obstacle:slow) 호환 및 새 공사중(construction)도 판 전체 최대 SWAMP_MAX 개, 가시와 칸 비겹침', () => {
    expect(normalizeAbility({ kind: 'obstacle', chanceBp: 1000, obstacle: 'slow', amountBp: 5000, count: 2 })).toEqual({
      kind: 'construction',
      chanceBp: 1000,
      slowBp: 5000,
      count: 2,
    })
    expect(normalizeAbility({ kind: 'obstacle', chanceBp: 1000, obstacle: 'damage', amountBp: 2000, count: 2 })).toEqual({
      kind: 'obstacle',
      chanceBp: 1000,
      obstacle: 'damage',
      amountBp: 2000,
      count: 2,
    })

    const cfg = makeConfig()
    const st = stageDef(30)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({
      id: `w${i}`,
      image: 'img1',
      atk: 20,
      range: 2,
      attackSpeed: 3,
      agility: 8,
      resist: 5,
      ability: i < 5
        ? { kind: 'construction', chanceBp: 10_000, slowBp: 6000, count: 2 }
        : { kind: 'obstacle', chanceBp: 10_000, obstacle: 'damage', amountBp: 2000, count: 2 },
    }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 7)
    for (let t = 0; t < 20 * 60 && !sim.done; t++) stepWave(sim)
    const constructions = sim.obstacles.filter((o) => o.kind === 'slow')
    const spikes = sim.obstacles.filter((o) => o.kind === 'damage')
    expect(constructions.length).toBeGreaterThan(0)
    expect(constructions.length).toBeLessThanOrEqual(SWAMP_MAX)
    expect(spikes.length).toBeGreaterThan(0)
    expect(spikes.length).toBeLessThanOrEqual(SPIKE_MAX)
    // 가시와 공사중은 서로 같은 칸에 겹치지 않음 + 출발(0)·도착(마지막) 칸 제외
    expect(new Set(sim.obstacles.map((o) => o.index)).size).toBe(sim.obstacles.length)
    for (const o of sim.obstacles) {
      expect(o.index).toBeGreaterThan(0)
      expect(o.index).toBeLessThan(map.path.length - 1)
    }
  })

  it('철조망·공사중 상한 도달 후에는 허탕 발동(proc)이 뜨지 않음', () => {
    const cfg = makeConfig()
    const st = stageDef(30)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({
      id: `s${i}`,
      image: 'img1',
      atk: 20,
      range: 2,
      attackSpeed: 3,
      agility: 8,
      resist: 5,
      ability: { kind: 'obstacle', chanceBp: 10_000, obstacle: 'damage', amountBp: 2000, count: 2 },
    }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 7)
    let procs = 0
    for (let t = 0; t < 20 * 60 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) if (e.type === 'proc' && e.kind === 'obstacle') procs++
    }
    expect(sim.obstacles.filter((o) => o.kind === 'damage').length).toBe(SPIKE_MAX)
    // count=2 이므로 2명(4개)이 채운 뒤 나머지 8명은 허탕 발동 없이 멈춤
    expect(procs).toBe(2)
  })
})

