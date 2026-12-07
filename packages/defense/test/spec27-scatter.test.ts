import { describe, expect, it } from 'vitest'
import { applyBp, createWave, makeConfig, MAP_DEFS, monsterArmor, parseMap, smartPlace, stageDef, stepWave, type UnitInstance } from '../src/index.ts'

describe('spec 병사 27 조삼모사 (2026-12-07)', () => {
  it('평타 = 공격력×평타% − 방어력, 명중하면 3×3 스플래시 = 공격력×스플래시% − 방어력, 빗나가면 안 터짐', () => {
    const cfg = makeConfig()
    let main = 0
    let splash = 0
    let missTicks = 0
    for (const stage of [3, 6, 12]) {
      const st = stageDef(stage)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const unit: UnitInstance = { id: 's0', image: 'img1', atk: 30, range: 2, attackSpeed: 3, agility: 4, resist: 5, ability: { kind: 'scatter', chanceBp: 0, mainBp: 7000, splashBp: 5000 } }
      const sim = createWave(cfg, map, st, [unit], smartPlace(cfg, map, [unit]), cfg.startLives, 11)
      for (let t = 0; t < cfg.tickRate * 90 && !sim.done; t++) {
        const armorOf = new Map(sim.monsters.map((m) => [m.id, monsterArmor(sim, m)]))
        stepWave(sim)
        const missed = sim.events.some((e) => e.type === 'miss')
        if (missed) missTicks++
        for (const e of sim.events) {
          if (e.type !== 'hit') continue
          const armor = armorOf.get(e.monsterId)
          if (armor === undefined) continue
          if (e.splash) {
            expect(missed).toBe(false)
            expect(e.amount).toBe(Math.max(1, applyBp(30, 5000) - armor))
            splash++
          } else {
            expect(e.amount).toBe(Math.max(1, applyBp(30, 7000) - armor))
            main++
          }
        }
      }
    }
    expect(main).toBeGreaterThan(0)
    expect(splash).toBeGreaterThan(0)
    expect(missTicks).toBeGreaterThan(0)
  })
})
