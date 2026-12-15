import { describe, expect, it } from 'vitest'
import { createWave, makeConfig, MONSTER_ABILITIES, MAP_DEFS, monsterArmor, normalizeAbility, parseMap, runWave, smartPlace, stageDef, stepWave, topAbilityOf, type MonsterAbilityKind, type StageDef, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig()
const mapOf = (st: StageDef) => parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
const withSkills = (st: StageDef, abilities: MonsterAbilityKind[]): StageDef => ({ ...st, monsters: Object.fromEntries(Object.entries(st.monsters).map(([k, m]) => [k, { ...m!, abilities }])) as StageDef['monsters'] })
const deck = (ability: UnitInstance['ability']): UnitInstance[] => Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 4, agility: 9, resist: 0, ability }))
const play = (st: StageDef, units: UnitInstance[], seed: number, onTick: (sim: ReturnType<typeof createWave>) => void) => {
  const map = mapOf(st)
  const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, seed)
  for (let t = 0; t < 20 * 150 && !sim.done; t++) {
    stepWave(sim)
    onTick(sim)
  }
  return sim
}

describe('병사 특수능력 갑옷 부수기 · 약점 노출 (2026-12-15)', () => {
  it('갑옷 부수기: 걸린 동안 방어력 −amountBp, 왕도', () => {
    let seen = 0
    let boss = false
    play(stageDef(60), deck({ kind: 'armorBreak', chanceBp: 10_000, amountBp: 5000 }), 3, (sim) => {
      for (const m of sim.monsters) {
        if (m.hp <= 0 || sim.tick >= m.brokenUntil) continue
        seen++
        if (m.spec.id === 'boss') boss = true
        const full = monsterArmor(sim, { ...m, brokenUntil: 0 })
        expect(monsterArmor(sim, m)).toBe(full - Math.floor((full * 5000) / 10_000))
      }
    })
    expect(seen).toBeGreaterThan(10)
    expect(boss).toBe(true)
  })

  it('약점 노출: 걸린 슬라임이 받는 피해가 커져 능력 없음보다 잘 깸', () => {
    const st = stageDef(60)
    let cursed = 0
    play(st, deck({ kind: 'curse', chanceBp: 10_000, mulBp: 15_000 }), 4, (sim) => {
      cursed += sim.monsters.filter((m) => sim.tick < m.cursedUntil).length
    })
    expect(cursed).toBeGreaterThan(10)
    const map = mapOf(st)
    const kills = (ab: UnitInstance['ability']) => {
      const u = deck(ab)
      return runWave(createWave(cfg, map, st, u, smartPlace(cfg, map, u), cfg.startLives, 4)).killed
    }
    expect(kills({ kind: 'curse', chanceBp: 10_000, mulBp: 15_000 })).toBeGreaterThanOrEqual(kills(null))
  })

  it('최상급·벼락 최상급은 수치를 모두 가짐 (예전 벼락 최상급 피해% 빠짐 버그)', () => {
    expect(topAbilityOf('armorBreak')).toEqual({ kind: 'armorBreak', chanceBp: 1500, amountBp: 6000 })
    expect(topAbilityOf('curse')).toEqual({ kind: 'curse', chanceBp: 1500, mulBp: 15_000 })
    expect(topAbilityOf('shock')).toEqual({ kind: 'shock', chanceBp: 1000, pctBp: 1500 })
    expect(normalizeAbility({ kind: 'shock', chanceBp: 1000 } as never)).toEqual({ kind: 'shock', chanceBp: 1000, pctBp: 1500 })
  })
})

describe('슬라임 기술 부활 · 강한 부활 · 반사 (2026-12-15)', () => {
  it('부활: 마리당 한 번만, 최대 체력 30% (강한 부활 50%)로 되살아남', () => {
    for (const [kind, hpBp] of [['revive', 3000], ['bigRevive', 5000]] as const) {
      const def = MONSTER_ABILITIES[kind] as { chanceBp: number }
      const saved = def.chanceBp
      def.chanceBp = 10_000
      const revived = new Set<number>()
      try {
      play(withSkills(stageDef(30), [kind]), deck(null), 7, (sim) => {
        for (const e of sim.events) {
          if (e.type !== 'revive') continue
          expect(e.kind).toBe(kind)
          expect(revived.has(e.monsterId)).toBe(false)
          revived.add(e.monsterId)
          const m = sim.monsters.find((x) => x.id === e.monsterId)!
          expect(m.hp).toBe(Math.max(1, Math.floor((m.maxHp * hpBp) / 10_000)))
        }
      })
      } finally {
        def.chanceBp = saved
      }
      expect(revived.size).toBeGreaterThan(0)
    }
  })

  it('반사: 스턴이 튕겨 그 병사가 멈춤', () => {
    let reflected = 0
    play(withSkills(stageDef(60), ['reflect']), deck({ kind: 'stun', chanceBp: 10_000, durationMs: 1000 }), 5, (sim) => {
      for (const e of sim.events) {
        if (e.type !== 'reflect') continue
        reflected++
        if (!e.resisted) expect(sim.units.find((u) => u.inst.id === e.unitId)!.frozenUntil).toBeGreaterThan(sim.tick)
      }
    })
    expect(reflected).toBeGreaterThan(5)
  })

  it('반사가 없으면 반사 이벤트도 없음 (다른 덱 결과 흐름 그대로)', () => {
    let reflected = 0
    play(stageDef(60), deck({ kind: 'stun', chanceBp: 10_000, durationMs: 1000 }), 5, (sim) => {
      reflected += sim.events.filter((e) => e.type === 'reflect').length
    })
    expect(reflected).toBe(0)
  })
})
