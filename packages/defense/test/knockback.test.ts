import { describe, expect, it } from 'vitest'
import {
  abilityDesc, activeWords, CELL, createRngState, createWave, KNOCK_MS, makeConfig, MAP_DEFS, migrateAccount, newAccount, parseMap, rollAbility, Rng, smartPlace, stageDef, stepWave, topAbilityOf,
  type Ability, type UnitInstance, type WaveSim,
} from '../src/index.ts'

const cfg = { ...makeConfig(), forceProc: true }
const unit = (i: number, ability: Ability | null): UnitInstance => ({ id: `m${i}`, image: 'img1', atk: 3, range: 2, attackSpeed: 3, agility: 10, resist: 5, ability })
const start = (n: number, cells: number | null, count = 6) => {
  const st = stageDef(n)
  const plain = { ...st, monsters: Object.fromEntries(Object.entries(st.monsters).map(([id, m]) => [id, { ...m, abilities: [] }])) }
  const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
  const us = Array.from({ length: count }, (_, i) => unit(i, cells ? { kind: 'knockback', chanceBp: 800, cells } : null))
  return createWave(cfg, map, plain, us, smartPlace(cfg, map, us), 99, 5)
}
/** 넉백 하나하나가 약속한 거리만큼, 한 틱에 순간이동하지 않고, 점점 느리게 밀리는지 따라감 */
const follow = (sim: WaveSim) => {
  const live = new Map<number, { from: number; length: number; ticks: number; steps: number[]; last: number }>()
  const done: { length: number; ticks: number; boss: boolean; via: string; steps: number[] }[] = []
  const info = new Map<number, { boss: boolean; via: string }>()
  for (let t = 0; t < 20 * 90 && !sim.done; t++) {
    stepWave(sim)
    for (const [id, k] of live) {
      const m = sim.monsters.find((x) => x.id === id)
      if (!m) { live.delete(id); continue }
      k.steps.push(k.last - m.dist)
      k.last = m.dist
      if (k.steps.length === k.ticks) {
        expect(k.from - m.dist).toBe(k.length)
        done.push({ length: k.length, ticks: k.ticks, steps: k.steps, ...info.get(id)! })
        live.delete(id)
      }
    }
    for (const e of sim.events) {
      if (e.type !== 'knock') continue
      expect(live.has(e.monsterId)).toBe(false)
      const m = sim.monsters.find((x) => x.id === e.monsterId)
      if (!m) continue
      live.set(e.monsterId, { from: e.dist, length: e.length, ticks: e.ticks, steps: [], last: m.dist })
      info.set(e.monsterId, { boss: m.spec.id === 'boss', via: e.via })
    }
  }
  return done
}

describe('넉백 · KNOCKBACK (2026-12-24 사용자)', () => {
  it('뽑기 표: 8·9·10·12·14·15% · 1~2칸, 최상급 = 8% · 2칸', () => {
    expect(topAbilityOf('knockback')).toEqual({ kind: 'knockback', chanceBp: 1500, cells: 2 })
    expect(abilityDesc(topAbilityOf('knockback'))).toContain('2칸')
    const r = new Rng(createRngState('kb'))
    const seen = new Set<string>()
    for (let i = 0; i < 20_000; i++) {
      const a = rollAbility(r)
      if (a.kind === 'knockback') seen.add(`${a.chanceBp}-${a.cells}`)
    }
    expect(seen.size).toBe(12)
  })
  for (const cells of [1, 2] as const) {
    it(`${cells}칸: 약속한 거리만큼 점점 느리게 미끄러지고, 밀리는 동안 또 안 밀림`, () => {
      const all = follow(start(41, cells))
      const full = all.filter((k) => k.length === cells * CELL)
      expect(full.length).toBeGreaterThan(5)
      for (const k of full) {
        expect(k.ticks).toBe(KNOCK_MS[cells] / 50)
        for (let i = 1; i < k.steps.length; i++) expect(k.steps[i]!).toBeLessThanOrEqual(k.steps[i - 1]!)
      }
    })
  }
  it('이미 뽑은 넉백 병사는 확률 3→8 · 4→9 · 5→10 · 6→12 · 7→14 · 8→15 를 한 번만 (1·2번 슬롯), 다른 능력은 그대로', () => {
    const kb = (chanceBp: number): Ability => ({ kind: 'knockback', chanceBp, cells: 2 })
    const old = { ...newAccount([{ ...unit(1, kb(300)), ability2: kb(800) }, unit(2, { kind: 'crit', chanceBp: 1000 })]), migrateV: 2 }
    const m = migrateAccount(old)
    expect(m.units[0]).toMatchObject({ ability: kb(800), ability2: kb(1500) })
    const all = migrateAccount({ ...newAccount([300, 400, 500, 600, 700, 800].map((c, i) => unit(i, kb(c)))), migrateV: 2 })
    expect(all.units.map((u) => (u.ability as { chanceBp: number }).chanceBp)).toEqual([800, 900, 1000, 1200, 1400, 1500])
    expect(m.units[1]!.ability).toEqual({ kind: 'crit', chanceBp: 1000 })
    expect(migrateAccount(m)).toBe(m)
    expect(migrateAccount(newAccount([unit(3, kb(800))])).units[0]!.ability).toEqual(kb(800))
  })
  it('왕은 2칸짜리 능력에도 1칸만', () => {
    const boss = follow(start(40, 2)).filter((k) => k.boss)
    expect(boss.length).toBeGreaterThan(0)
    for (const k of boss) expect(k.length).toBeLessThanOrEqual(CELL)
  })
  it('단어 KNOCKBACK: K 3개 · C 2개가 있어야 켜지고, 1칸 밀어냄', () => {
    expect(activeWords([...'KNOCKBACK'])).toContain('KNOCKBACK')
    expect(activeWords([...'KNOCKBAC'])).not.toContain('KNOCKBACK')
    const sim = start(41, null)
    sim.words = ['KNOCKBACK']
    const all = follow(sim)
    expect(all.length).toBeGreaterThan(3)
    expect(all.every((k) => k.via === 'word')).toBe(true)
    expect(all.some((k) => k.length === CELL) && all.every((k) => k.length <= CELL)).toBe(true)
  })
})
