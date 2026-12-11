import { describe, expect, it } from 'vitest'
import { CHECKPOINT_MAX, createWave, makeConfig, MAP_DEFS, monsterArmor, monsterAgility, parseMap, smartPlace, stageDef, stepWave, type UnitInstance } from '../src/index.ts'

describe('spec 병사 25 검문 (2026-12-02)', () => {
  it('표지판은 판 전체 최대 CHECKPOINT_MAX 개, 지나가는 슬라임이 걸리면 멈추고 방어·민첩 절반', () => {
    const cfg = makeConfig()
    const st = stageDef(40)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `c${i}`, image: 'img1', atk: 15, range: 2, attackSpeed: 3, agility: 8, resist: 5, ability: { kind: 'checkpoint', chanceBp: 10_000, count: 2 } }))
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 11)
    let caught = 0
    let halved = false
    for (let t = 0; t < 20 * 90 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type !== 'checkpoint') continue
        caught++
        const m = sim.monsters.find((x) => x.id === e.monsterId)
        // 단단해지기·거대화·미끼로 방어가 바뀐 슬라임은 빼고 본다 (탄 기술 배정이 바뀌어도 시험이 안 깨지게)
        if (m && m.spec.armor >= 2 && sim.tick >= m.armorUpUntil && sim.tick >= m.giantUntil && m.id !== sim.decoyId) {
          expect(sim.tick < m.stunnedUntil).toBe(true)
          expect(monsterArmor(sim, m)).toBe(Math.floor(m.spec.armor / 2))
          expect(monsterAgility(sim, m)).toBeLessThanOrEqual(Math.ceil(m.spec.agility / 2))
          halved = true
        }
      }
      expect(sim.checkpoints.length).toBeLessThanOrEqual(CHECKPOINT_MAX)
    }
    expect(sim.checkpoints.length).toBe(CHECKPOINT_MAX)
    expect(caught).toBeGreaterThan(0)
    expect(halved).toBe(true)
  })
})
