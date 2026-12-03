import { describe, expect, it } from 'vitest'
import { applyBarracks, promoteInput, rosterCap, EXPANDED_ROSTER, baseStats, newAccount, ROLL_TABLE, isCommander, createRngState, drawUnit, makeConfig, mergeReward, monsterSkillChanceBp, rerollAbility, rerollStats, resistCutBp, Rng, statScore, statTier, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig({})
const base: UnitInstance = { id: 'u1', image: 'img1', atk: 10, range: 1, attackSpeed: 1, agility: 5, ability: null }

describe('막사', () => {
  it('뽑기: 능력치가 범위 안, 같은 씨앗이면 같은 캐릭', () => {
    const a = drawUnit(cfg, new Rng(createRngState('x')), 'u9')
    const b = drawUnit(cfg, new Rng(createRngState('x')), 'u9')
    expect(a).toEqual(b)
    expect(a.atk).toBeGreaterThanOrEqual(cfg.atk.min)
    expect(a.atk).toBeLessThanOrEqual(cfg.atk.max)
    expect(a.id).toBe('u9')
  })

  it('능력치 변경: 고른 능력치는 그대로, 특수능력은 없어지지 않음', () => {
    const rng = new Rng(createRngState('s'))
    const withAb: UnitInstance = { ...base, ability: { kind: 'crit', chanceBp: 500 } }
    for (let i = 0; i < 200; i++) {
      const r = rerollStats(cfg, rng, withAb, ['atk', 'agility'])
      expect([r.atk, r.agility]).toEqual([10, 5])
      expect(r.ability).toEqual(withAb.ability)
      expect(r.id).toBe('u1')
    }
  })

  it('능력치 변경: 다시 뽑은 능력치가 전부 그대로인 일은 없음 (2026-11-30 — 최상급 사거리·공속은 원래 10% 허탕)', () => {
    const rng = new Rng(createRngState('nc'))
    for (let i = 0; i < 2000; i++) {
      const r = rerollStats(cfg, rng, { ...base, ability: { kind: 'crit', chanceBp: 500 } }, ['atk', 'agility'])
      expect(r.range !== base.range || r.attackSpeed !== base.attackSpeed || r.resist !== 10).toBe(true)
    }
  })

  it('특수능력 변경: 종류·수치가 전과 완전히 같은 일은 없음 (2026-11-30)', () => {
    const rng = new Rng(createRngState('na'))
    const withAb: UnitInstance = { ...base, ability: { kind: 'squareRange', chanceBp: 0 } }
    for (let i = 0; i < 2000; i++) expect(rerollAbility(rng, withAb)!.ability!.kind).not.toBe('squareRange')
  })

  it('능력치 변경: 특수능력 없는 캐릭은 약 5% 로 특수능력이 생김', () => {
    const rng = new Rng(createRngState('g'))
    let got = 0
    const n = 20000
    for (let i = 0; i < n; i++) if (rerollStats(cfg, rng, base, []).ability) got++
    expect(got / n).toBeGreaterThan(0.04)
    expect(got / n).toBeLessThan(0.06)
  })

  it('특수능력 변경: 없는 캐릭엔 못 씀', () => {
    const rng = new Rng(createRngState('a'))
    expect(rerollAbility(rng, base)).toBeNull()
    expect(rerollAbility(rng, { ...base, ability: { kind: 'crit', chanceBp: 500 } })?.ability).not.toBeNull()
  })

  it('합성: 정해진 수만, 3명은 1% 최상급 · 5% 상급 · 나머지 보통', () => {
    const rng = new Rng(createRngState('m'))
    expect([4, 6, 7, 9, 11, 13].map((k) => mergeReward(rng, k))).toEqual([null, null, null, null, null, null])
    expect([5, 8, 10, 12].map((k) => mergeReward(rng, k))).toEqual(['draw', 'statHigh', 'ability', 'statTop'])
    const c = { statNormal: 0, statHigh: 0, statTop: 0 } as Record<string, number>
    const n = 50000
    for (let i = 0; i < n; i++) c[mergeReward(rng, 3)!]!++
    expect(c.statTop! / n).toBeCloseTo(0.01, 2)
    expect(c.statHigh! / n).toBeCloseTo(0.05, 1)
  })

  it('저항 (2026-12-01): 예전 병사(저항 없음)는 10 으로 쳐서 등급이 안 내려감 · 새로 뽑으면 1~10', () => {
    // 예전 점수(4개 × 25)로 무지개였던 병사 — 민첩이 낮아도 무지개 유지
    for (const u of [
      { atk: 30, range: 2, attackSpeed: 5, agility: 5 },
      { atk: 28, range: 2, attackSpeed: 5, agility: 8 },
      { atk: 10, range: 1, attackSpeed: 1, agility: 5 },
    ]) {
      const old4 = Math.round(((u.atk - 10) / 20) * 25 + (u.range - 1) * 25 + ((u.attackSpeed - 1) / 4) * 25 + ((u.agility - 5) / 5) * 25)
      expect(statScore(cfg, u)).toBeGreaterThanOrEqual(old4)
    }
    expect(statTier(cfg, { atk: 30, range: 2, attackSpeed: 5, agility: 10 }).score).toBe(100)
    const rng = new Rng(createRngState('res'))
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(drawUnit(cfg, rng, 'x').resist!)
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('저항 계산: 1점당 3% 깎음 · 슬라임 기술은 탄 따라 비례로 (× (1 + 탄/200))', () => {
    expect([1, 5, 10].map(resistCutBp)).toEqual([300, 1500, 3000])
    expect(resistCutBp(40)).toBe(10_000)
    expect(monsterSkillChanceBp(3000, 0)).toBe(3000)
    expect(monsterSkillChanceBp(3000, 100)).toBe(4500)
    expect(monsterSkillChanceBp(2000, 1)).toBe(2010)
    expect(monsterSkillChanceBp(10_000, 50)).toBe(10_000)
  })

  it('승급 (2026-12-01): 무지개 10 → 사령관 · 사령관 3 → 총사령관 · 총사령관 5 → 전설(최상급 능력), 능력치 변경 못 함', () => {
    const rng = new Rng(createRngState('promote'))
    const top = { atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10 }
    const rb = (i: number): UnitInstance => ({ ...base, id: `r${i}`, atk: 28, range: 2, attackSpeed: 5, agility: 10, resist: 9 })
    let acc = newAccount([...Array.from({ length: 10 }, (_, i) => rb(i)), { ...base, id: 'w' }])
    // 무지개가 아니면 안 됨 · 개수가 다르면 안 됨
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'commander', unitIds: ['r0', 'r1', 'r2', 'r3', 'r4', 'r5', 'r6', 'r7', 'r8', 'w'] }, rng).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'commander', unitIds: ['r0', 'r1'] }, rng).ok).toBe(false)
    // 2026-12-03: 사령관(100점)은 사령관 재료가 아님 (무지개 88~99점만)
    expect(promoteInput(cfg, 'commander', { ...base, id: 'c', ...top })).toBe(false)
    expect(promoteInput(cfg, 'commander', rb(0))).toBe(true)
    const a = applyBarracks(cfg, acc, { type: 'promote', to: 'commander', unitIds: Array.from({ length: 10 }, (_, i) => `r${i}`) }, rng)
    expect(a.ok).toBe(true)
    if (!a.ok || a.value.type !== 'promoted') return
    expect(a.account.units.length).toBe(2)
    expect(a.value.unit).toMatchObject(top)
    expect(a.value.unit.ability).not.toBeNull()
    expect(a.value.unit.rank).toBeUndefined()
    expect(isCommander(cfg, a.value.unit)).toBe(true)
    // 사령관 3 → 총사령관 (×1.5 반올림, 사거리 +1)
    acc = newAccount([0, 1, 2].map((i) => ({ ...base, ...top, id: `c${i}` })))
    const b = applyBarracks(cfg, acc, { type: 'promote', to: 'supreme', unitIds: ['c0', 'c1', 'c2'] }, rng)
    if (!b.ok || b.value.type !== 'promoted') throw new Error('supreme')
    expect(b.value.unit.rank).toBe('supreme')
    expect(baseStats(cfg, { ...b.value.unit, ability: null })).toEqual({ atk: 45, range: 3, attackSpeed: 8, agility: 15, resist: 15 })
    // 총사령관은 능력치 변경 못 함
    expect(applyBarracks(cfg, { ...b.account, tickets: { ...b.account.tickets, statNormal: 1 } }, { type: 'rerollStats', unitId: b.value.unit.id, grade: 'statNormal', keep: [] }, rng).ok).toBe(false)
    // 총사령관 5 → 전설 (×2, 사거리 +2, 특수능력 최상급)
    acc = newAccount([0, 1, 2, 3, 4].map((i) => ({ ...base, ...top, id: `s${i}`, rank: 'supreme' as const })))
    const five = ['s0', 's1', 's2', 's3', 's4']
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: ['s0', 's1', 's2', 's3'], name: '번개' }, rng).ok).toBe(false)
    // 전설은 이름이 있어야 함 (1~6글자, 2026-12-01)
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: five }, rng).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: five, name: '  ' }, rng).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: five, name: '일곱글자이름임' }, rng).ok).toBe(false)
    for (let k = 0; k < 30; k++) {
      const c = applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: five, name: ' 번개대장 ' }, rng)
      if (c.ok && c.value.type === 'promoted') expect(c.value.unit.name).toBe('번개대장')
      if (!c.ok || c.value.type !== 'promoted') throw new Error('legend')
      expect(baseStats(cfg, { ...c.value.unit, ability: null })).toEqual({ atk: 60, range: 4, attackSpeed: 10, agility: 20, resist: 20 })
      const ab = c.value.unit.ability as unknown as Record<string, unknown>
      if (ab.kind === 'stun') expect([ab.chanceBp, ab.durationMs]).toEqual([Math.max(...ROLL_TABLE.stun.chanceBp), Math.max(...ROLL_TABLE.stun.durationMs)])
      if (ab.kind === 'frenzy') expect(ab.cooldownMs).toBe(Math.min(...ROLL_TABLE.frenzy.cooldownMs))
      if (ab.kind === 'goldSpoon') expect(ab.mulBp).toBe(Math.max(...ROLL_TABLE.goldSpoon.mulBp))
    }
  })

  it('막사 확장 (2026-12-03): 첫 전설을 만들면 최대 인원 200, 한번 늘면 계속', () => {
    const rng = new Rng(createRngState('expand'))
    const top = { atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10 }
    const sup = (i: number): UnitInstance => ({ ...base, ...top, id: `s${i}`, rank: 'supreme' })
    const acc = newAccount(Array.from({ length: 5 }, (_, i) => sup(i)))
    expect(rosterCap(cfg, acc)).toBe(cfg.rosterSize)
    const r = applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: ['s0', 's1', 's2', 's3', 's4'], name: '용사' }, rng)
    expect(r.ok).toBe(true)
    if (!r.ok || r.value.type !== 'promoted') return
    expect(r.value.expandedTo).toBe(EXPANDED_ROSTER)
    expect(rosterCap(cfg, r.account)).toBe(EXPANDED_ROSTER)
    // 전설이 없어져도(나중을 대비) 확장은 그대로
    expect(rosterCap(cfg, { ...r.account, units: [] })).toBe(EXPANDED_ROSTER)
  })
})
