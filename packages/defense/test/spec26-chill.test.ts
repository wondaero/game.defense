import { describe, expect, it } from 'vitest'
import { CHILL_MS, createWave, makeConfig, MAP_DEFS, parseMap, smartPlace, stageDef, stepWave, type UnitInstance } from '../src/index.ts'

describe('spec 병사 26 감속 (2026-12-05)', () => {
  it('때린 슬라임이 CHILL_MS 동안 느려지고, 센 쪽 하나만 적용', () => {
    const cfg = { ...makeConfig(), forceProc: true }
    const st = stageDef(30)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, image: 'img1', atk: 15, range: 2, attackSpeed: 3, agility: 8, resist: 5, ability: { kind: 'chill', chanceBp: 1000, slowBp: i % 2 ? 5000 : 4000 } }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 7)
    const ticks = Math.round((CHILL_MS * cfg.tickRate) / 1000)
    let chilled = 0
    for (let t = 0; t < cfg.tickRate * 60 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type !== 'chill') continue
        chilled++
        const m = sim.monsters.find((x) => x.id === e.monsterId)
        if (!m) continue // 같은 틱에 죽음
        expect(m.chillUntil).toBeGreaterThan(sim.tick + ticks - 2)
        expect(m.chillUntil).toBeLessThanOrEqual(sim.tick + ticks)
        expect([4000, 5000]).toContain(m.chillBp)
      }
      for (const m of sim.monsters) if (sim.tick < m.chillUntil) expect(m.chillBp).toBeGreaterThanOrEqual(4000)
    }
    expect(chilled).toBeGreaterThan(0)
  })
})
