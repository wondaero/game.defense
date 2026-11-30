import { describe, expect, it } from 'vitest'
import { createWave, makeConfig, MAP_DEFS, parseMap, stageDef, stepWave, unitReaches, SQUARE_RANGE_MAX, type Ability, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig({})
const sq: Ability = { kind: 'squareRange', chanceBp: 0 }

describe('spec 병사 21 사거리 오류 · 슬라임 19 털어내기 (2026-11-30)', () => {
  it('사거리 오류: 1 = 3×3 · 2 = 5×5 · 3 = 7×7, 봉인되면 마름모, 더 오른 사거리는 마름모', () => {
    const o = { x: 3, y: 3 }
    expect(unitReaches(cfg, null, o, { x: 4, y: 4 }, 1)).toBe(false) // 원래 마름모엔 대각선 없음
    expect(unitReaches(cfg, sq, o, { x: 4, y: 4 }, 1)).toBe(true)
    expect(unitReaches(cfg, sq, o, { x: 5, y: 5 }, 2)).toBe(true)
    expect(unitReaches(cfg, sq, o, { x: 6, y: 6 }, 3)).toBe(true)
    expect(unitReaches(cfg, sq, o, { x: 4, y: 4 }, 1, true)).toBe(false) // 봉인
    expect(SQUARE_RANGE_MAX).toBe(3)
    // 사거리 5 (버프): 네모는 7×7 까지, 대각 (4,4) 떨어진 칸은 마름모 5 로도 못 닿음
    expect(unitReaches(cfg, sq, o, { x: 7, y: 7 }, 5)).toBe(false)
    // 곧은 방향 5칸은 마름모로 닿음
    expect(unitReaches(cfg, sq, { x: 0, y: 0 }, { x: 5, y: 0 }, 5)).toBe(true)
  })

  it('털어내기: 스턴을 걸어도 가끔 스스로 풀고, 쿨타임 5초 안엔 다시 안 씀', () => {
    const st0 = stageDef(12)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st0.mapId)!)
    const mon = st0.groups[0]!.monster
    const spec = { ...st0.monsters[mon]!, abilities: ['selfCleanse' as const] }
    const st = { ...st0, monsters: { ...st0.monsters, [mon]: spec }, groups: [{ monster: mon, count: 1, delayMs: 0, intervalMs: 0 }] }
    const u: UnitInstance = { id: 't0', image: 'img1', atk: 1, range: 16, attackSpeed: 5, agility: 10, ability: { kind: 'stun', chanceBp: 10000, durationMs: 1500 } }
    const spot = map.tiles.flat().indexOf('slot')
    const sim = createWave(makeConfig({ maxDeploy: 1 }), map, st, [u], { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20, 3)
    const at: number[] = []
    for (let t = 0; t < 20 * 60; t++) {
      stepWave(sim)
      const m = sim.monsters[0]
      if (m) {
        m.hp = m.maxHp = 1e9
        m.speed = 0
        m.stunImmuneUntil = 0
      }
      for (const e of sim.events) if (e.type === 'mskill' && e.kind === 'selfCleanse') at.push(sim.tick)
    }
    expect(at.length).toBeGreaterThan(3)
    for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThanOrEqual(5 * 20)
  })
})
