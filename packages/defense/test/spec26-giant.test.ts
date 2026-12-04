import { describe, expect, it } from 'vitest'
import { createWave, GIANT_MUL_BP, makeConfig, MAP_DEFS, monsterArmor, parseMap, smartPlace, stageDef, stepWave, type StageDef, type UnitInstance } from '../src/index.ts'

describe('슬라임 기술 21 거대화 (2026-12-04)', () => {
  it('맞으면 커져서 체력(지금·최대)·방어 × 배율, 2초 뒤 최대 체력은 원래대로 · 남은 체력 ÷ 배율', () => {
    const cfg = makeConfig()
    const st0 = stageDef(40)
    // 보스 말고 모든 슬라임에게 거대화만
    const st: StageDef = { ...st0, monsters: Object.fromEntries(Object.entries(st0.monsters).map(([k, m]) => [k, { ...m, abilities: k === 'boss' ? [] : ['giant'] }])) as StageDef['monsters'] }
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `g${i}`, image: 'img1', atk: 12, range: 2, attackSpeed: 3, agility: 8, resist: 0, ability: null }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 5)
    const watch = new Map<number, { base: number; until: number }>()
    let grew = 0
    let shrank = 0
    for (let t = 0; t < 20 * 120 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type !== 'mskill' || e.kind !== 'giant') continue
        const m = sim.monsters.find((x) => x.id === e.monsterId)!
        expect(m.giantUntil).toBeGreaterThan(sim.tick)
        expect(m.maxHp).toBe(Math.floor((m.giantBaseMax * GIANT_MUL_BP) / 10_000))
        expect(monsterArmor(sim, m)).toBe(Math.floor((m.spec.armor * GIANT_MUL_BP) / 10_000))
        watch.set(m.id, { base: m.giantBaseMax, until: m.giantUntil })
        grew++
      }
      for (const [id, w] of watch) {
        const m = sim.monsters.find((x) => x.id === id)
        if (!m) {
          watch.delete(id)
          continue
        }
        if (sim.tick > w.until) {
          expect(m.giantUntil).toBe(0)
          expect(m.maxHp).toBe(w.base)
          expect(m.hp).toBeLessThanOrEqual(m.maxHp)
          shrank++
          watch.delete(id)
        }
      }
    }
    expect(grew).toBeGreaterThan(0)
    expect(shrank).toBeGreaterThan(0)
  })

  it('보스는 거대화를 안 가짐', () => {
    for (let n = 1; n <= 200; n++) expect(stageDef(n).monsters.boss?.abilities.includes('giant') ?? false).toBe(false)
  })
})
