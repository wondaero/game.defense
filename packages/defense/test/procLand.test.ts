import { describe, expect, it } from 'vitest'
import { createWave, DEFAULT_CONFIG as cfg, MAP_DEFS, parseMap, referenceDeck, runWave, smartPlace, stageDef, stepWave, topAbilityOf } from '../src/index.ts'

// 특수능력 "실제로 걸림" 표시 (2026-12-12 사용자): 화면용 이벤트라 판 결과는 그대로, 버티면(resist) 안 뜸
describe('procLand', () => {
  const kinds = ['stun', 'poison', 'hypnosis', 'chill', 'crit', 'recall', 'multishot', 'shock', 'splash', 'mark'] as const
  const deck = () => referenceDeck(50).map((u, i) => ({ ...u, ability: topAbilityOf(kinds[i % kinds.length]!) }))
  it('터진(proc) 것 중 일부만 걸리고, 버틴 평타에는 procLand 가 없음', () => {
    let proc = 0
    let land = 0
    for (const n of [40, 80, 120]) {
      const st = stageDef(n)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const units = deck()
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 1)
      while (!sim.done && sim.tick < 60_000) {
        stepWave(sim)
        for (const e of sim.events) {
          if (e.type === 'proc') proc++
          if (e.type !== 'procLand') continue
          land++
          expect(sim.events.some((x) => x.type === 'proc' && x.unitId === e.unitId && x.kind === e.kind)).toBe(true)
          expect(sim.events.some((x) => x.type === 'resist' && x.unitId === e.unitId && x.kind === e.kind && x.monsterId === e.monsterId)).toBe(false)
        }
      }
    }
    expect(land).toBeGreaterThan(0)
    expect(land).toBeLessThan(proc)
  })
  it('화면용이라 결과는 같은 배치면 늘 같음', () => {
    const st = stageDef(60)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const units = deck()
    const p = smartPlace(cfg, map, units)
    expect(runWave(createWave(cfg, map, st, units, p, cfg.startLives, 2))).toEqual(runWave(createWave(cfg, map, st, units, p, cfg.startLives, 2)))
  })
})
