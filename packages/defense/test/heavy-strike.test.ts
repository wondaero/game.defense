import { describe, expect, it } from 'vitest'
import { attackCellCount, createWave, makeConfig, MAP_DEFS, monsterArmor, parseMap, placedStats, ROLL_TABLE, stageDef, stepWave, topAbilityOf, unitStatsNow, type Ability, type Cell, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig()
const stage = stageDef(1)
const map = parseMap(MAP_DEFS.find(def => def.id === stage.mapId)!)
const heavy: Ability = { kind: 'heavyStrike', chanceBp: 0, multiplier: 18 }
const hawkeye: Ability = { kind: 'hawkeye', chanceBp: 0, plus: 3 }
const base: UnitInstance = { id: 'unit', image: 'img1', rank: 'legend', commanderLevel: 10, atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null }
const unitsWith = (ability: Ability | null, ability2?: Ability): UnitInstance => ({ ...base, ability, ability2 })
const slot = map.tiles.flatMap((row, y) => row.flatMap((tile, x) => tile === 'slot' ? [{ x, y }] : []))
  .find(cell => attackCellCount(cfg, map, cell, unitsWith(heavy)) > 0)!
const create = (unit: UnitInstance, cell: Cell = slot) => createWave(cfg, map, stage, [unit], { [unit.id]: cell }, cfg.startLives, 3)

describe('몰빵', () => {
  it('18~25배를 뽑고 최상급은 25배', () => {
    expect(ROLL_TABLE.heavyStrike.multiplier).toEqual([18, 19, 20, 21, 22, 23, 24, 25])
    expect(topAbilityOf('heavyStrike')).toEqual({ kind: 'heavyStrike', chanceBp: 0, multiplier: 25 })
  })

  it('양쪽 슬롯 순서에서 사거리 1 + 호크아이 · 공속 1. 봉인 중엔 기본 능력치로 복귀', () => {
    for (const unit of [unitsWith(heavy, hawkeye), unitsWith(hawkeye, heavy)]) {
      const sim = create(unit)
      const fighter = sim.units[0]!
      expect(placedStats(cfg, [unit], { [unit.id]: slot }, unit, slot)).toMatchObject({ range: 4, attackSpeed: 1 })
      expect(unitStatsNow(sim, fighter)).toMatchObject({ range: 4, attackSpeed: 1 })
      fighter.sealedUntil = 10
      const plain = create(base)
      plain.units[0]!.sealedUntil = 10
      expect(unitStatsNow(sim, fighter)).toEqual(unitStatsNow(plain, plain.units[0]!))
    }
  })

  it('실제 명중에서 방어 차감 전에 배율을 적용', () => {
    const sim = create(unitsWith(heavy))
    for (let t = 0; t < 3000 && !sim.done; t++) {
      stepWave(sim)
      const hit = sim.events.find(e => e.type === 'hit' && e.unitId === base.id)
      if (hit?.type !== 'hit') continue
      const foe = sim.monsters.find(m => m.id === hit.monsterId)
      const armor = foe ? monsterArmor(sim, foe) : stage.monsters.normal!.armor
      expect(hit.amount).toBe(Math.max(1, unitStatsNow(sim, sim.units[0]!).atk * 18 - armor))
      return
    }
    throw Error('시험 중 명중한 평타 없음')
  })
})
