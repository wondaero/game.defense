import { describe, expect, it } from 'vitest'
import { createRngState, createWave, DEFAULT_CONFIG, MAP_DEFS, parseMap, placedStats, promoteUnit, Rng, rollRoster, smartPlace, stageDef, unitStatsNow } from '../src/index.ts'

const cfg = DEFAULT_CONFIG

describe('배치 화면 실전 능력치 (2026-12-11)', () => {
  it('전투 시작 때 엔진이 쓰는 값과 같음 (계급 · 전체 강화 · 호크아이 · 사기 충전 · 총사령관 레벨 배율)', () => {
    const leg = { ...promoteUnit(cfg, new Rng(createRngState('L')), 'legend', 'L'), commanderLevel: 12, ability: { kind: 'boostAll', chanceBp: 0, mulBp: 12_000 } as const }
    const sup = { ...promoteUnit(cfg, new Rng(createRngState('S')), 'supreme', 'S'), ability: { kind: 'hawkeye', chanceBp: 0, plus: 1 } as const }
    const plain = rollRoster(cfg, createRngState('r')).units.slice(0, 7)
    for (const deck of [[sup, ...plain], [leg, sup, ...plain], plain]) {
      for (const n of [5, 40, 120]) {
        const st = stageDef(n)
        const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
        const p = smartPlace(cfg, map, deck)
        const sim = createWave(cfg, map, st, deck, p, cfg.startLives, 1)
        for (const su of sim.units) {
          const { plus, mulBp, ...mine } = placedStats(cfg, deck, p, su.inst)
          void plus
          void mulBp
          expect(mine).toEqual(unitStatsNow(sim, su))
        }
      }
    }
  })
})
