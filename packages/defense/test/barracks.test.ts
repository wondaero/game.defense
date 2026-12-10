import { describe, expect, it } from 'vitest'
import { applyBarracks, promoteInput, rosterCap, EXPANDED_ROSTER, baseStats, CURRENT_MIGRATE_V, migrateAccount, newAccount, normalizeAbility, ROLL_TABLE, rollAbility, topAbilityOf, isCommander, createRngState, drawUnit, makeConfig, mergeReward, monsterSkillChanceBp, rerollAbility, rerollStats, resistCutBp, Rng, statScore, statTier, type Ability, type UnitInstance } from '../src/index.ts'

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

  it('능력치 점수 (2026-12-04): 실제 강함 순서 · 모두 최고만 100점 · 색 비율은 예전과 같음', () => {
    const u = (atk: number, attackSpeed: number, agility = 5, range = 2, resist = 10) => ({ atk, range, attackSpeed, agility, resist })
    // 공격·공속은 곱: 공격 30·공속 1 < 공격 20·공속 2 (사용자 예)
    expect(statScore(cfg, u(30, 1))).toBeLessThan(statScore(cfg, u(20, 2)))
    // 하나만 올려도 점수는 안 내려감
    expect(statScore(cfg, u(21, 2))).toBeGreaterThanOrEqual(statScore(cfg, u(20, 2)))
    expect(statScore(cfg, u(20, 3))).toBeGreaterThanOrEqual(statScore(cfg, u(20, 2)))
    expect(statScore(cfg, u(20, 2, 6))).toBeGreaterThanOrEqual(statScore(cfg, u(20, 2, 5)))
    // 능력치 5개 모두 최고만 100 (모범병사), 하나라도 모자라면 99 이하
    expect(statTier(cfg, u(30, 5, 10, 2, 10)).score).toBe(100)
    expect(statScore(cfg, u(30, 5, 10, 2, 9))).toBeLessThan(100)
    // 예전 병사(저항 없음)는 저항 10 으로 침
    expect(statScore(cfg, { atk: 30, range: 2, attackSpeed: 5, agility: 10 })).toBe(100)
    // 색 비율: 예전 점수(5개 × 20점)와 거의 같은 분포 (예전 무지개 106 · 보라 810 조합 / 12600 — 경계에 같은 강함이 걸치면 위로 가서 ±몇 개)
    const count = new Map<number, number>()
    for (let atk = 10; atk <= 30; atk++) for (let range = 1; range <= 2; range++) for (let attackSpeed = 1; attackSpeed <= 5; attackSpeed++) for (let agility = 5; agility <= 10; agility++) for (let resist = 1; resist <= 10; resist++) {
      const t = statTier(cfg, { atk, range, attackSpeed, agility, resist }).tier
      count.set(t, (count.get(t) ?? 0) + 1)
    }
    expect(Math.abs(count.get(6)! - 106)).toBeLessThanOrEqual(3)
    expect(Math.abs(count.get(5)! - 810)).toBeLessThanOrEqual(10)
  })

  it('저항 (2026-12-01): 새로 뽑으면 1~10', () => {
    const rng = new Rng(createRngState('res'))
    const seen = new Set<number>()
    for (let i = 0; i < 500; i++) seen.add(drawUnit(cfg, rng, 'x').resist!)
    expect([...seen].sort((a, b) => a - b)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10])
  })

  it('저항 계산: 저항 ÷ (저항 + 탄 기술위력) · 1~160탄 위력 20 · 무한 161탄~ 위력 ×1.025 복리 · 슬라임 기술은 탄 따라 비례로', () => {
    expect(resistCutBp(10, 1)).toBe(3333)
    expect(resistCutBp(15, 100)).toBe(4285)
    expect(resistCutBp(20, 160)).toBe(5000)
    // 절대 100% 면역 안 됨
    expect(resistCutBp(100, 160)).toBeLessThan(10_000)
    // 500탄: 기술위력도 복리로 올라 같은 저항 20은 크게 낮아지지만, 복리 저항(예: 5만)은 36%대 유지
    expect(resistCutBp(20, 500)).toBeLessThan(10)
    expect(resistCutBp(50_000, 500)).toBeGreaterThan(3000)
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
    expect(applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: ['s0', 's1', 's2', 's3'] }, rng).ok).toBe(false)
    // 2026-12-04: 이름 짓기 없앰 — 이름 없이 만들어지고, 예전 요청처럼 name 이 와도 무시
    for (let k = 0; k < 30; k++) {
      const c = applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: five, ...(k === 0 ? { name: '번개대장' } : {}) }, rng)
      if (c.ok && c.value.type === 'promoted') expect(c.value.unit.name).toBeUndefined()
      if (!c.ok || c.value.type !== 'promoted') throw new Error('legend')
      expect(baseStats(cfg, { ...c.value.unit, ability: null })).toEqual({ atk: 60, range: 4, attackSpeed: 10, agility: 20, resist: 20 })
      const ab = c.value.unit.ability as unknown as Record<string, unknown>
      if (ab.kind === 'stun') expect([ab.chanceBp, ab.durationMs]).toEqual([Math.max(...ROLL_TABLE.stun.chanceBp), Math.max(...ROLL_TABLE.stun.durationMs)])
      if (ab.kind === 'frenzy') expect(ab.cooldownMs).toBe(Math.min(...ROLL_TABLE.frenzy.cooldownMs))
      if (ab.kind === 'teamLevel') expect([ab.stat, ab.level, ab.cooldownMs]).toEqual(['all', Math.max(...ROLL_TABLE.teamLevel.level), Math.min(...ROLL_TABLE.teamLevel.cooldownMs)])
      if (ab.kind === 'goldSpoon') expect(ab.mulBp).toBe(Math.max(...ROLL_TABLE.goldSpoon.mulBp))
    }
  })

  it('막사 확장 (2026-12-03): 첫 전설을 만들면 최대 인원 200, 한번 늘면 계속', () => {
    const rng = new Rng(createRngState('expand'))
    const top = { atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10 }
    const sup = (i: number): UnitInstance => ({ ...base, ...top, id: `s${i}`, rank: 'supreme' })
    const acc = newAccount(Array.from({ length: 5 }, (_, i) => sup(i)))
    expect(rosterCap(cfg, acc)).toBe(cfg.rosterSize)
    const r = applyBarracks(cfg, acc, { type: 'promote', to: 'legend', unitIds: ['s0', 's1', 's2', 's3', 's4'] }, rng)
    expect(r.ok).toBe(true)
    if (!r.ok || r.value.type !== 'promoted') return
    expect(r.value.expandedTo).toBe(EXPANDED_ROSTER)
    expect(rosterCap(cfg, r.account)).toBe(EXPANDED_ROSTER)
    // 전설이 없어져도(나중을 대비) 확장은 그대로
    expect(rosterCap(cfg, { ...r.account, units: [] })).toBe(EXPANDED_ROSTER)
  })

  it('아군 전체 레벨업 (2026-12-09 개편): 무조건 전체 + 쿨타임 8/10/12/15초 뽑기 · 최상급 · 구 저장 마이그레이션', () => {
    // 최상급 = 전체 +3 · 쿨타임 8초
    expect(topAbilityOf('teamLevel')).toEqual({ kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 3, cooldownMs: 8000 })

    // 새로 뽑는 teamLevel 은 항상 stat='all', level∈[1,2,3], cooldownMs∈[8000,10000,12000,15000]
    const rng = new Rng(createRngState('tl-roll'))
    const levels = new Set<number>()
    const cds = new Set<number>()
    for (let i = 0; i < 4000; i++) {
      const ab = rollAbility(rng)
      if (ab.kind !== 'teamLevel') continue
      expect(ab.chanceBp).toBe(500)
      expect(ab.stat).toBe('all')
      expect(ROLL_TABLE.teamLevel.level).toContain(ab.level)
      expect(ROLL_TABLE.teamLevel.cooldownMs).toContain(ab.cooldownMs)
      levels.add(ab.level)
      cds.add(ab.cooldownMs!)
    }
    expect([...levels].sort((a, b) => a - b)).toEqual([1, 2, 3])
    expect([...cds].sort((a, b) => a - b)).toEqual([8000, 10_000, 12_000, 15_000])

    // 구 저장 마이그레이션: 기존 전체(all) → 쿨 8초, 기존 부분 능력치 → 전체(all) + 쿨 12초 (나머지 수치 유지)
    const oldAll3: Ability = { kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 3 }
    const oldAll1: Ability = { kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 1 }
    const oldAtk2: Ability = { kind: 'teamLevel', chanceBp: 500, stat: 'atk', level: 2 }
    const oldRange3: Ability = { kind: 'teamLevel', chanceBp: 500, stat: 'range', level: 3 }
    const alreadyNew: Ability = { kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 2, cooldownMs: 10_000 }
    expect(normalizeAbility(oldAll3)).toEqual({ kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 3, cooldownMs: 8000 })
    expect(normalizeAbility(oldAll1)).toEqual({ kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 1, cooldownMs: 8000 })
    expect(normalizeAbility(oldAtk2)).toEqual({ kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 2, cooldownMs: 12_000 })
    expect(normalizeAbility(oldRange3)).toEqual({ kind: 'teamLevel', chanceBp: 500, stat: 'all', level: 3, cooldownMs: 12_000 })
    expect(normalizeAbility(alreadyNew)).toBe(alreadyNew) // 이미 신규 형식이면 참조 유지
  })

  it('버팀 6종 개편 (2026-12-09): 최상급 · 뽑기 범위 · 1회성 마이그레이션 및 중복 승격 방지', () => {
    // 최상급 확인
    expect(topAbilityOf('recall')).toEqual({ kind: 'recall', chanceBp: 1000, cooldownMs: 15_000 })
    expect(topAbilityOf('iceTile')).toEqual({ kind: 'iceTile', chanceBp: 1000, cooldownMs: 2000 })
    expect(topAbilityOf('chill')).toEqual({ kind: 'chill', chanceBp: 1200, slowBp: 6000 })
    expect(topAbilityOf('stun')).toEqual({ kind: 'stun', chanceBp: 3000, durationMs: 1500 })
    expect(topAbilityOf('hypnosis')).toEqual({ kind: 'hypnosis', chanceBp: 1500 })
    expect(topAbilityOf('poison')).toEqual({ kind: 'poison', chanceBp: 1200, pctBp: 4000 })

    // 구 계정(migrateV 없음) 1회성 마이그레이션 검증 (1·2번 슬롯 모두)
    const oldUnits: UnitInstance[] = [
      { ...base, id: 'm1', ability: { kind: 'recall', chanceBp: 300 }, ability2: { kind: 'recall', chanceBp: 500 } },
      { ...base, id: 'm2', ability: { kind: 'iceTile', chanceBp: 300 }, ability2: { kind: 'iceTile', chanceBp: 500 } },
      { ...base, id: 'm3', ability: { kind: 'chill', chanceBp: 500, slowBp: 4000 }, ability2: { kind: 'chill', chanceBp: 1000, slowBp: 5000 } },
      { ...base, id: 'm4', ability: { kind: 'stun', chanceBp: 500, durationMs: 500 }, ability2: { kind: 'stun', chanceBp: 1000, durationMs: 1000 } },
      { ...base, id: 'm5', ability: { kind: 'stun', chanceBp: 1500, durationMs: 1500 }, ability2: { kind: 'hypnosis', chanceBp: 500 } },
      { ...base, id: 'm6', ability: { kind: 'hypnosis', chanceBp: 1000 }, ability2: { kind: 'poison', chanceBp: 500, pctBp: 2000 } },
      { ...base, id: 'm7', ability: { kind: 'poison', chanceBp: 1000, pctBp: 4000 } },
    ]
    const oldAcc = { ...newAccount(oldUnits), migrateV: undefined }
    const migrated = migrateAccount(oldAcc)
    expect(migrated.migrateV).toBe(CURRENT_MIGRATE_V)
    expect(migrated.units[0]!.ability).toEqual({ kind: 'recall', chanceBp: 500, cooldownMs: 18_000 })
    expect(migrated.units[0]!.ability2).toEqual({ kind: 'recall', chanceBp: 1000, cooldownMs: 15_000 })
    expect(migrated.units[1]!.ability).toEqual({ kind: 'iceTile', chanceBp: 500, cooldownMs: 3000 })
    expect(migrated.units[1]!.ability2).toEqual({ kind: 'iceTile', chanceBp: 1000, cooldownMs: 2000 })
    expect(migrated.units[2]!.ability).toEqual({ kind: 'chill', chanceBp: 1000, slowBp: 5000 })
    expect(migrated.units[2]!.ability2).toEqual({ kind: 'chill', chanceBp: 1200, slowBp: 6000 })
    expect(migrated.units[3]!.ability).toEqual({ kind: 'stun', chanceBp: 2000, durationMs: 500 })
    expect(migrated.units[3]!.ability2).toEqual({ kind: 'stun', chanceBp: 2500, durationMs: 1000 })
    expect(migrated.units[4]!.ability).toEqual({ kind: 'stun', chanceBp: 3000, durationMs: 1500 })
    expect(migrated.units[4]!.ability2).toEqual({ kind: 'hypnosis', chanceBp: 1000 })
    expect(migrated.units[5]!.ability).toEqual({ kind: 'hypnosis', chanceBp: 1500 })
    expect(migrated.units[5]!.ability2).toEqual({ kind: 'poison', chanceBp: 1000, pctBp: 2000 })
    expect(migrated.units[6]!.ability).toEqual({ kind: 'poison', chanceBp: 1200, pctBp: 4000 })

    // 중복 승격 방지(멱등): 다시 돌려도 그대로! (예: 5%→10% 된 최면·맹독이 다시 15%·12%로 오르면 안 됨)
    const second = migrateAccount(migrated)
    expect(second).toBe(migrated)
    expect(second.units[4]!.ability2).toEqual({ kind: 'hypnosis', chanceBp: 1000 })
    expect(second.units[5]!.ability2).toEqual({ kind: 'poison', chanceBp: 1000, pctBp: 2000 })
    expect(second.units[2]!.ability).toEqual({ kind: 'chill', chanceBp: 1000, slowBp: 5000 })

    // 신규 계정에서 새로 뽑은 10% 최면 / 15% 스턴도 migrateAccount 통과 시 승격 안 됨
    const fresh = newAccount([
      { ...base, id: 'f1', ability: { kind: 'hypnosis', chanceBp: 1000 }, ability2: { kind: 'stun', chanceBp: 1500, durationMs: 500 } },
    ])
    expect(migrateAccount(fresh)).toBe(fresh)
  })

  it('나머지 12종 능력표 개편 (2026-12-09): 최상급 · v2 1회성 마이그레이션 · 중복 승격 방지', () => {
    expect(topAbilityOf('splash')).toEqual({ kind: 'splash', chanceBp: 800 })
    expect(topAbilityOf('crit')).toEqual({ kind: 'crit', chanceBp: 1200 })
    expect(topAbilityOf('obstacle')).toEqual({ kind: 'obstacle', chanceBp: 1000, obstacle: 'damage', amountBp: 2000, count: 2 })
    expect(topAbilityOf('allAttack')).toEqual({ kind: 'allAttack', chanceBp: 600 })
    expect(topAbilityOf('frenzy')).toEqual({ kind: 'frenzy', chanceBp: 1500, cooldownMs: 5000 })
    expect(topAbilityOf('instakill')).toEqual({ kind: 'instakill', chanceBp: 150 })
    expect(topAbilityOf('lullaby')).toEqual({ kind: 'lullaby', chanceBp: 600 })
    expect(topAbilityOf('pierce')).toEqual({ kind: 'pierce', chanceBp: 2500 })
    expect(topAbilityOf('multishot')).toEqual({ kind: 'multishot', chanceBp: 2000, count: 7 })
    expect(topAbilityOf('mark')).toEqual({ kind: 'mark', chanceBp: 2000, mulBp: 12_000 })
    expect(topAbilityOf('random')).toEqual({ kind: 'random', chanceBp: 1000 })
    expect(topAbilityOf('construction')).toEqual({ kind: 'construction', chanceBp: 1000, slowBp: 7000, count: 2 })

    // migrateV: 1 계정(v1은 이미 완료, v2만 1회 실행되어야 함)
    const v1Units: UnitInstance[] = [
      { ...base, id: 'u1', ability: { kind: 'splash', chanceBp: 300 }, ability2: { kind: 'splash', chanceBp: 500 } },
      { ...base, id: 'u2', ability: { kind: 'crit', chanceBp: 500 }, ability2: { kind: 'crit', chanceBp: 1000 } },
      { ...base, id: 'u3', ability: { kind: 'allAttack', chanceBp: 400 }, ability2: { kind: 'allAttack', chanceBp: 500 } },
      { ...base, id: 'u4', ability: { kind: 'frenzy', chanceBp: 500, cooldownMs: 8000 }, ability2: { kind: 'frenzy', chanceBp: 1000, cooldownMs: 5000 } },
      { ...base, id: 'u5', ability: { kind: 'instakill', chanceBp: 100 }, ability2: { kind: 'lullaby', chanceBp: 200 } },
      { ...base, id: 'u6', ability: { kind: 'lullaby', chanceBp: 300 }, ability2: { kind: 'pierce', chanceBp: 1000 } },
      { ...base, id: 'u7', ability: { kind: 'pierce', chanceBp: 1500 }, ability2: { kind: 'multishot', chanceBp: 1000, count: 4 } },
      { ...base, id: 'u8', ability: { kind: 'multishot', chanceBp: 1500, count: 5 }, ability2: { kind: 'mark', chanceBp: 500 } },
      { ...base, id: 'u9', ability: { kind: 'mark', chanceBp: 1000 }, ability2: { kind: 'random', chanceBp: 300 } },
      { ...base, id: 'u10', ability: { kind: 'random', chanceBp: 500 }, ability2: { kind: 'construction', chanceBp: 1000, slowBp: 5000, count: 2 } },
      { ...base, id: 'u11', ability: { kind: 'construction', chanceBp: 1000, slowBp: 6000, count: 1 }, ability2: { kind: 'hypnosis', chanceBp: 1000 } },
    ]
    const v1Acc = { ...newAccount(v1Units), migrateV: 1 }
    const m = migrateAccount(v1Acc)
    expect(m.migrateV).toBe(CURRENT_MIGRATE_V)
    expect(m.units[0]!.ability).toEqual({ kind: 'splash', chanceBp: 400 })
    expect(m.units[0]!.ability2).toEqual({ kind: 'splash', chanceBp: 800 })
    expect(m.units[1]!.ability).toEqual({ kind: 'crit', chanceBp: 500 })
    expect(m.units[1]!.ability2).toEqual({ kind: 'crit', chanceBp: 1200 })
    expect(m.units[2]!.ability).toEqual({ kind: 'allAttack', chanceBp: 500 })
    expect(m.units[2]!.ability2).toEqual({ kind: 'allAttack', chanceBp: 600 })
    expect(m.units[3]!.ability).toEqual({ kind: 'frenzy', chanceBp: 800, cooldownMs: 8000 })
    expect(m.units[3]!.ability2).toEqual({ kind: 'frenzy', chanceBp: 1500, cooldownMs: 5000 })
    expect(m.units[4]!.ability).toEqual({ kind: 'instakill', chanceBp: 150 })
    expect(m.units[4]!.ability2).toEqual({ kind: 'lullaby', chanceBp: 400 })
    expect(m.units[5]!.ability).toEqual({ kind: 'lullaby', chanceBp: 600 })
    expect(m.units[5]!.ability2).toEqual({ kind: 'pierce', chanceBp: 1500 })
    expect(m.units[6]!.ability).toEqual({ kind: 'pierce', chanceBp: 2500 })
    expect(m.units[6]!.ability2).toEqual({ kind: 'multishot', chanceBp: 1000, count: 5 })
    expect(m.units[7]!.ability).toEqual({ kind: 'multishot', chanceBp: 2000, count: 7 })
    expect(m.units[7]!.ability2).toEqual({ kind: 'mark', chanceBp: 1000, mulBp: 10_000 })
    expect(m.units[8]!.ability).toEqual({ kind: 'mark', chanceBp: 2000, mulBp: 12_000 })
    expect(m.units[8]!.ability2).toEqual({ kind: 'random', chanceBp: 500 })
    expect(m.units[9]!.ability).toEqual({ kind: 'random', chanceBp: 1000 })
    expect(m.units[9]!.ability2).toEqual({ kind: 'construction', chanceBp: 1000, slowBp: 6000, count: 2 })
    expect(m.units[10]!.ability).toEqual({ kind: 'construction', chanceBp: 1000, slowBp: 7000, count: 1 })
    // v1은 재실행되면 안 되므로 hypnosis 10%는 그대로 유지
    expect(m.units[10]!.ability2).toEqual({ kind: 'hypnosis', chanceBp: 1000 })

    // 멱등성: 다시 돌려도 참조 동일, 5%→6% 등 중복 승격 0
    expect(migrateAccount(m)).toBe(m)
  })
})
