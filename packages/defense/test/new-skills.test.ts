import { describe, expect, it } from 'vitest'
import {
  abilityDesc, applyBarracks, CAMP_ZONE_MAX, createRngState, createWave, GOLD_BOXES, makeConfig, MAP_DEFS, MONSTER_ABILITIES, newAccount, parseMap, pathIndexAt, rollAbility, Rng,
  smartPlace, stageDef, stepWave, TOP_TICKET_KINDS, TOP_TICKET_SELL, topAbilityOf, topTicketName, unitStatsNow, WHITE_STATS, ABILITY_KINDS,
  type Ability, type Account, type MonsterAbilityKind, type StageDef, type UnitInstance, type WaveSim,
} from '../src/index.ts'

const cfg = makeConfig()
const rng = (s: string) => new Rng(createRngState(s))
const unit = (i: number, ability: Ability | null, resist = 1): UnitInstance => ({ id: `m${i}`, image: 'img1', atk: 20, range: 2, attackSpeed: 5, agility: 10, resist, ability })
const withSkill = (n: number, k: MonsterAbilityKind | null): StageDef => {
  const st = stageDef(n)
  return { ...st, monsters: Object.fromEntries(Object.entries(st.monsters).map(([id, m]) => [id, { ...m, abilities: k ? [k] : [] }])) }
}
const start = (n: number, k: MonsterAbilityKind | null, units: UnitInstance[], seed = 3) => {
  const st = withSkill(n, k)
  const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
  return createWave(cfg, map, st, units, smartPlace(cfg, map, units), 99, seed)
}
const run = (sim: WaveSim, each: () => void) => {
  for (let t = 0; t < 20 * 200 && !sim.done; t++) {
    stepWave(sim)
    each()
  }
}

describe('확인사살 · EXPLODE (2026-12-23 사용자)', () => {
  it('뽑기 표: 3~8% · 3×3/5×5, 최상급 = 8% · 5×5', () => {
    expect(topAbilityOf('blast')).toEqual({ kind: 'blast', chanceBp: 0, pctBp: 800, radius: 2 })
    expect(abilityDesc(topAbilityOf('blast'))).toContain('5×5')
    const r = rng('blast')
    const seen = new Set<string>()
    for (let i = 0; i < 20_000; i++) {
      const a = rollAbility(r)
      if (a.kind === 'blast') seen.add(`${a.pctBp}-${a.radius}`)
    }
    expect(seen.size).toBe(12)
  })
  it('죽은 슬라임마다 병사 하나에 한 번, 둘레 슬라임이 최대 체력 % 를 받음', () => {
    const sim = start(40, null, Array.from({ length: 10 }, (_, i) => unit(i, i === 0 ? topAbilityOf('blast') : null)))
    const from = new Set<number>()
    let hits = 0
    run(sim, () => {
      for (const e of sim.events) {
        if (e.type !== 'blast') continue
        expect(e.via).toBe('ability')
        expect(from.has(e.monsterId)).toBe(false)
        from.add(e.monsterId)
        for (const h of e.hits) {
          hits++
          expect(h.monsterId).not.toBe(e.monsterId)
          expect(h.amount).toBeGreaterThan(0)
        }
      }
    })
    expect(from.size).toBeGreaterThan(0)
    expect(hits).toBeGreaterThan(0)
  })
  it('단어 EXPLODE 는 병사가 막타를 치면 늘 터짐 (3×3)', () => {
    const sim = start(40, null, Array.from({ length: 10 }, (_, i) => unit(i, null)))
    sim.words = ['EXPLODE']
    let kills = 0
    let blasts = 0
    run(sim, () => {
      const byWord = new Set(sim.events.flatMap((e) => (e.type === 'blast' && e.via === 'word' ? [e.monsterId] : [])))
      const hit = new Set(sim.events.flatMap((e) => (e.type === 'hit' ? [e.monsterId] : [])))
      for (const e of sim.events) {
        if (e.type === 'blast') {
          blasts++
          expect(e.radius).toBe(1)
        }
        if (e.type !== 'kill' || !hit.has(e.monsterId)) continue
        kills++
      }
      expect(byWord.size).toBeLessThanOrEqual(sim.killed)
    })
    expect(kills).toBeGreaterThan(10)
    // 폭발로 죽은 슬라임은 안 터지므로 처치보다 조금 적을 수 있음
    expect(blasts).toBeGreaterThan(kills * 0.7)
  })
})

describe('새 슬라임 기술 (2026-12-23 사용자)', () => {
  it('하얗게 만들기: 걸린 병사 능력치가 하얀 병사 수준 이하, 원래 낮은 값은 그대로', () => {
    const low = { ...unit(0, null), agility: 3 }
    const sim = start(40, 'whiten', [low, ...Array.from({ length: 9 }, (_, i) => unit(i + 1, null))])
    let n = 0
    run(sim, () => {
      for (const u of sim.units) {
        if (sim.tick >= u.whiteUntil) continue
        n++
        const s = unitStatsNow(sim, u)
        expect(s.atk).toBeLessThanOrEqual(WHITE_STATS.atk)
        expect(s.range).toBeLessThanOrEqual(WHITE_STATS.range)
        expect(s.agility).toBeLessThanOrEqual(u.inst.id === 'm0' ? 3 : WHITE_STATS.agility)
      }
    })
    expect(n).toBeGreaterThan(0)
  })
  it('구조물 점거: 구조물 있는 칸만 · 최대 CAMP_ZONE_MAX 칸 · 구조물이 없으면 안 생김', () => {
    const spike: Ability = { kind: 'obstacle', chanceBp: 10_000, obstacle: 'damage', amountBp: 100, count: 2 }
    const sim = start(40, 'campZone', Array.from({ length: 10 }, (_, i) => unit(i, i < 4 ? spike : null)))
    run(sim, () => {
      expect(sim.campZones.length).toBeLessThanOrEqual(CAMP_ZONE_MAX)
      for (const z of sim.campZones) expect(sim.obstacles.some((o) => o.index === z)).toBe(true)
    })
    expect(sim.campZones.length).toBeGreaterThan(0)
    const none = start(40, 'campZone', Array.from({ length: 10 }, (_, i) => unit(i, null)))
    run(none, () => expect(none.campZones.length).toBe(0))
  })
  it('단체 순간이동: 마리당 2회 · 앞뒤 1칸만 같이 이동 · 같이 옮겨진 슬라임은 10초 잠금', () => {
    const sim = start(40, 'groupBlink', Array.from({ length: 10 }, (_, i) => unit(i, null)))
    let fired = 0
    let locked = 0
    run(sim, () => {
      for (const e of sim.events) {
        if (e.type !== 'mskill' || e.kind !== 'groupBlink') continue
        fired++
        for (const m of sim.monsters) if (m.id !== e.monsterId && (m.abilityReadyAt.groupBlink ?? 0) >= sim.tick + 199) locked++
      }
      for (const m of sim.monsters) {
        expect(m.abilityUsed.groupBlink ?? 0).toBeLessThanOrEqual(MONSTER_ABILITIES.groupBlink.uses!)
        expect(pathIndexAt(sim.map, m.dist)).toBeLessThan(sim.map.path.length)
      }
    })
    expect(fired).toBeGreaterThan(0)
    expect(locked).toBeGreaterThan(0)
  })
})

describe('최상급 특수능력 티켓 (2026-12-23 사용자)', () => {
  const acc = (units: UnitInstance[], topTickets: Account['topTickets']): Account => ({ ...newAccount(units), topTickets })
  it('값이 한 가지뿐인 능력만 빠짐 (금수저는 포함)', () => {
    const r = rng('kinds')
    const seen = new Map<string, Set<string>>()
    for (let i = 0; i < 60_000; i++) {
      const a = rollAbility(r)
      seen.set(a.kind, (seen.get(a.kind) ?? new Set()).add(JSON.stringify(a)))
    }
    expect(ABILITY_KINDS.filter((k) => !TOP_TICKET_KINDS.includes(k)).sort()).toEqual([...seen].filter(([, v]) => v.size === 1).map(([k]) => k).sort())
    expect(TOP_TICKET_KINDS).toContain('goldSpoon')
    expect(topTicketName('hawkeye')).toBe('호크아이 최상급 티켓')
  })
  it('상자 확률 1% · 0.4%, 합 100%, 나오면 능력 이름대로 보관', () => {
    expect(GOLD_BOXES.b100k.table.find(([k]) => k === 'topAbility')![1]).toBe(100)
    expect(GOLD_BOXES.b50k.table.find(([k]) => k === 'topAbility')![1]).toBe(40)
    for (const b of Object.values(GOLD_BOXES)) expect(b.table.reduce((a, [, w]) => a + w, 0)).toBe(10_000)
    let got = 0
    for (let i = 0; i < 1000; i++) {
      const r = applyBarracks(cfg, { ...newAccount(), gold: 100_000 }, { type: 'goldBox' }, rng(`t${i}`))
      if (!r.ok || r.value.type !== 'goldBox' || r.value.prize !== 'topAbility') continue
      got++
      expect(r.account.topTickets).toEqual({ [r.value.topKind!]: 1 })
    }
    expect(got).toBeGreaterThan(1)
    expect(got).toBeLessThan(25)
  })
  it('쓰기: 특수능력이 없어도 됨 · 총사령관은 칸 선택 · 같은 능력 두 칸 불가 · 이미 최상급이면 티켓 안 씀', () => {
    const boss: UnitInstance = { ...unit(1, topAbilityOf('stun')), rank: 'legend', ability2: topAbilityOf('crit') }
    const a = acc([unit(0, null), boss], { hawkeye: 2, crit: 1, stun: 1 })
    const one = applyBarracks(cfg, a, { type: 'useTopTicket', kind: 'hawkeye', unitId: 'm0' }, rng('a'))
    if (!one.ok) throw new Error(one.error)
    expect(one.account.units[0]!.ability).toEqual(topAbilityOf('hawkeye'))
    expect(one.account.topTickets!.hawkeye).toBe(1)
    const two = applyBarracks(cfg, one.account, { type: 'useTopTicket', kind: 'hawkeye', unitId: 'm1', slot: 2 }, rng('a'))
    if (!two.ok) throw new Error(two.error)
    expect(two.account.units[1]!.ability2).toEqual(topAbilityOf('hawkeye'))
    expect(two.account.units[1]!.ability).toEqual(topAbilityOf('stun'))
    const no = (kind: 'crit' | 'stun' | 'ghost' | 'mine', unitId: string, slot?: 1 | 2) => expect(applyBarracks(cfg, a, { type: 'useTopTicket', kind, unitId, slot }, rng('a')).ok).toBe(false)
    no('crit', 'm1', 1)
    no('stun', 'm1', 1)
    no('crit', 'm0', 2)
    no('ghost', 'm0')
    no('mine', 'm0')
  })
  it('팔기: 1장에 TOP_TICKET_SELL 골드, 없으면 못 팜', () => {
    const r = applyBarracks(cfg, acc([], { mine: 1 }), { type: 'sellTopTicket', kind: 'mine' }, rng('s'))
    if (!r.ok) throw new Error(r.error)
    expect(r.account.gold).toBe(TOP_TICKET_SELL)
    expect(applyBarracks(cfg, r.account, { type: 'sellTopTicket', kind: 'mine' }, rng('s')).ok).toBe(false)
  })
})
