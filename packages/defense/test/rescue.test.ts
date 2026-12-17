import { describe, expect, it } from 'vitest'
import { autoPlace, createWave, makeConfig, MAP_DEFS, msToTicks, parseMap, stageDef, stepWave, type UnitInstance } from '../src/index.ts'

describe('응급처치', () => {
  it('후반 일부 스테이지에서 한 종류에게 배정하고 왕에게는 배정하지 않는다', () => {
    const holders = Object.values(stageDef(145).monsters).filter(spec => spec.abilities.includes('rescue'))
    expect(holders).toHaveLength(1)
    expect(holders[0]?.id).not.toBe('boss')
    expect(Object.values(stageDef(144).monsters).some(spec => spec.abilities.includes('rescue'))).toBe(false)
  })

  it('처음 맞은 피해는 입고, 이후 막은 피해만 1초 뒤 생존 슬라임마다 회복한다', () => {
    const cfg = makeConfig()
    const base = stageDef(1)
    const type = base.groups[0]!.monster
    const stage = { ...base, groups: [{ monster: type, count: 2, delayMs: 0, intervalMs: 0 }],
      monsters: { [type]: { ...base.monsters[type]!, hp: 100_000, speed: 50, armor: 0, agility: 0, abilities: ['rescue'] as const } } }
    const map = parseMap(MAP_DEFS.find(def => def.id === base.mapId)!)
    const unit: UnitInstance = { id: 'u1', image: 'img1', atk: 20, range: 20, attackSpeed: 5, agility: 10, ability: null }
    const sim = createWave(cfg, map, stage as typeof base, [unit], autoPlace(cfg, map, [unit]), 3, 1)
    sim.rng.int = () => 0
    for (let i = 0; !sim.rescue && i < 80; i++) stepWave(sim)
    const rescue = sim.rescue!
    expect(rescue).toBeDefined()
    expect(rescue.source.hp).toBe(rescue.source.maxHp - 20)
    expect(rescue.blocked).toBe(0)
    expect(rescue.until - (sim.tick - 1)).toBe(msToTicks(cfg, 1000))
    const ally = sim.monsters.find(monster => monster !== rescue.source)!
    ally.hp -= 100

    while (sim.tick < rescue.until) {
      stepWave(sim)
      expect(sim.events.some(event => event.type === 'heal' && event.rescue)).toBe(false)
    }
    expect(rescue.blocked).toBeGreaterThan(0)
    const heal = Math.floor(rescue.blocked / 5)
    const hpBefore = [rescue.source.hp, ally.hp]
    stepWave(sim)
    expect(sim.events.filter(event => event.type === 'rescuePulse')).toHaveLength(1)
    for (const [i, monster] of [rescue.source, ally].entries()) {
      expect(sim.events).toContainEqual(expect.objectContaining({ type: 'heal', monsterId: monster.id, amount: Math.min(heal, monster.maxHp - hpBefore[i]!) }))
    }
    expect(sim.rescue).toBeUndefined()
    expect(sim.rescueReadyAt).toBe(rescue.until + msToTicks(cfg, 2000))
  })
})
