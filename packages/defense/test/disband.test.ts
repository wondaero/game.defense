import { describe, expect, it } from 'vitest'
import { applyBarracks, createRngState, DEFAULT_CONFIG, DISBAND_COUNT, newAccount, promoteUnit, rollRoster, rosterCap, Rng } from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const rng = () => new Rng(createRngState('disband'))

describe('총사령관 분해 (2026-12-10)', () => {
  it('총사령관 1명 → 사령관 4명 (능력치 최고 · 특수능력 모두 있음 · 레벨 상관없음 · 티켓 그대로)', () => {
    const leg = { ...promoteUnit(cfg, rng(), 'legend', 'u1'), commanderLevel: 12, commanderFails: 1 }
    const acc = newAccount([leg])
    acc.tickets.commanderLevel = 7
    const r = applyBarracks(cfg, acc, { type: 'disband', unitId: leg.id }, rng())
    if (!r.ok) throw new Error(r.error)
    expect(DISBAND_COUNT).toBe(4)
    expect(r.account.units).toHaveLength(4)
    expect(r.account.units.every((u) => u.rank === 'supreme' && u.ability && u.atk === cfg.atk.max && !u.commanderLevel)).toBe(true)
    expect(new Set(r.account.units.map((u) => u.id)).size).toBe(4)
    expect(r.account.units.some((u) => u.id === leg.id)).toBe(false)
    expect(r.account.tickets.commanderLevel).toBe(7)
    expect(r.account.nextUnitId).toBe(acc.nextUnitId + 4)
  })

  it('총사령관이 아니면 거절 · 막사 자리가 모자라면 거절', () => {
    const sup = promoteUnit(cfg, rng(), 'supreme', 'u1')
    expect(applyBarracks(cfg, newAccount([sup]), { type: 'disband', unitId: sup.id }, rng()).ok).toBe(false)
    const leg = promoteUnit(cfg, rng(), 'legend', 'u0')
    const base = newAccount([leg])
    const cap = rosterCap(cfg, base)
    const filler = rollRoster(cfg, createRngState('fill')).units
    const many = Array.from({ length: cap - 2 }, (_, i) => ({ ...filler[i % filler.length]!, id: `f${i}` }))
    const full = { ...base, units: [leg, ...many] } // cap-1명: 분해하면 cap+2 → 2칸 모자람
    const r = applyBarracks(cfg, full, { type: 'disband', unitId: leg.id }, rng())
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.error).toContain('2칸')
    const fits = { ...base, units: [leg, ...many.slice(0, cap - 4)] } // cap-3명 → 분해 후 딱 cap
    expect(applyBarracks(cfg, fits, { type: 'disband', unitId: leg.id }, rng()).ok).toBe(true)
  })
  it('표시 없는 옛 계정이 마지막 총사령관을 분해해도 막사 상한이 줄지 않음', () => {
    const leg = promoteUnit(cfg, rng(), 'legend', 'L')
    const filler = rollRoster(cfg, createRngState('old')).units
    const acc = newAccount([leg, ...Array.from({ length: 150 }, (_, i) => ({ ...filler[i % filler.length]!, id: `o${i}` }))])
    const before = rosterCap(cfg, acc)
    const r = applyBarracks(cfg, acc, { type: 'disband', unitId: leg.id }, rng())
    if (!r.ok) throw new Error(r.error)
    expect(rosterCap(cfg, r.account)).toBe(before)
    expect(r.account.units).toHaveLength(154)
  })
})
