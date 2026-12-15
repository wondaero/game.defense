import { describe, expect, it } from 'vitest'
import { createWave, currentDecoy, DECOY_ARMOR_BP, makeConfig, MAP_DEFS, monsterArmor, parseMap, smartPlace, stageDef, stepWave, type StageDef, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig()
const mapOf = (st: StageDef) => parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
const withSkill = (st: StageDef): StageDef => ({ ...st, monsters: Object.fromEntries(Object.entries(st.monsters).map(([k, m]) => [k, { ...m!, abilities: ['decoy'] }])) as StageDef['monsters'] })
const deck = (ability: UnitInstance['ability']): UnitInstance[] => Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 4, agility: 9, resist: 0, ability }))

describe('슬라임 기술 미끼 (2026-12-11)', () => {
  it('미끼는 판 위에 하나만 · 방어 ×1.5 · 미끼가 닿는 병사는 미끼만 · 죽으면 풀림', () => {
    const st = withSkill(stageDef(60))
    const map = mapOf(st)
    const units = deck(null)
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 3)
    let fired = 0
    let onDecoy = 0
    let released = false
    for (let t = 0; t < 20 * 120 && !sim.done; t++) {
      const before = currentDecoy(sim)
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type === 'mskill' && e.kind === 'decoy') {
          // 이전 미끼가 살아 있는데 새 미끼가 생기면 안 됨 (같은 틱에 앞의 공격으로 이전 미끼가 죽었으면 됨)
          if (before) expect(before.hp).toBeLessThanOrEqual(0)
          fired++
        }
        if (e.type === 'hit' && !e.splash && before && e.monsterId === before.id) onDecoy++
      }
      const d = currentDecoy(sim)
      if (d) expect(monsterArmor(sim, d)).toBe(Math.floor((d.spec.armor * DECOY_ARMOR_BP) / 10_000))
      if (before && !d) released = true
    }
    expect(fired).toBeGreaterThan(1)
    expect(onDecoy).toBeGreaterThan(0)
    expect(released).toBe(true)
  })
})

describe('병사 특수능력 감전 (2026-12-11)', () => {
  it('평타와 따로 지금 체력의 % 를 깎음 (왕도)', () => {
    const st = stageDef(30)
    const map = mapOf(st)
    const units = deck({ kind: 'shock', chanceBp: 10_000, pctBp: 1000 })
    const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 5)
    let shocks = 0
    let boss = false
    for (let t = 0; t < 20 * 120 && !sim.done; t++) {
      const hp = new Map(sim.monsters.map((m) => [m.id, m.hp]))
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type !== 'shock') continue
        shocks++
        expect(e.amount).toBeGreaterThan(0)
        // 한 틱에 여러 번 맞을 수 있어 처음 체력의 10% 를 넘지 않음
        expect(e.amount).toBeLessThanOrEqual(Math.max(1, Math.floor((hp.get(e.monsterId) ?? 0) / 10)))
        if (sim.monsters.find((m) => m.id === e.monsterId)?.spec.id === 'boss') boss = true
      }
    }
    expect(shocks).toBeGreaterThan(10)
    expect(boss).toBe(true)
  })
})
