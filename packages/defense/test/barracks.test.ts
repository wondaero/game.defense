import { describe, expect, it } from 'vitest'
import { createRngState, drawUnit, makeConfig, mergeReward, monsterSkillChanceBp, rerollAbility, rerollStats, resistCutBp, Rng, statScore, statTier, type UnitInstance } from '../src/index.ts'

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
})
