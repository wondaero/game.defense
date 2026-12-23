import { describe, expect, it } from 'vitest'
import {
  applyBarracks,
  createRngState,
  createWave,
  DEFAULT_CONFIG,
  GOLD_BOX_PRICE,
  GOLD_BOX_TABLE,
  isBuffTicket,
  GOLD_BOXES,
  judgeStage,
  MAP_DEFS,
  newAccount,
  parseMap,
  promoteUnit,
  rosterCap,
  Rng,
  smartPlace,
  stageDef,
  statScore,
  validatePlacements,
  type Account,
  type UnitInstance,
} from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const rng = (s: string) => new Rng(createRngState(s))

describe('황금 상자 · 구조물 (2026-12-15)', () => {
  it('확률 합 100% · 10만 골드 · 결과대로 계정이 바뀜', () => {
    expect(GOLD_BOX_TABLE.reduce((a, [, w]) => a + w, 0)).toBe(10_000)
    const base: Account = { ...newAccount(), gold: GOLD_BOX_PRICE * 400 }
    expect(applyBarracks(cfg, { ...base, gold: GOLD_BOX_PRICE - 1 }, { type: 'goldBox' }, rng('x')).ok).toBe(false)
    let acc = base
    const seen: Record<string, number> = {}
    for (let i = 0; i < 400; i++) {
      const before = acc
      const r = applyBarracks(cfg, acc, { type: 'goldBox' }, rng(`box-${i}`))
      if (!r.ok) throw new Error(r.error)
      acc = r.account
      // 막사가 커지지 않게 받은 병사는 바로 치움
      if (r.value.type !== 'goldBox') throw new Error('type')
      seen[r.value.prize] = (seen[r.value.prize] ?? 0) + 1
      expect(acc.gold).toBe(before.gold - GOLD_BOX_PRICE + (r.value.gold ?? 0))
      // 병사 결과는 늘 티켓 (v184) — 막사 인원은 그대로
      expect(r.value.unit).toBeUndefined()
      expect(acc.units.length).toBe(before.units.length)
      const tk = { legend: 'unitLegend', supreme: 'unitSupreme', commander: 'unitCommander', rainbow: 'rainbow' }[r.value.prize as string]
      if (tk) expect(r.value.tickets).toEqual([tk])
      const prize = r.value.prize
      if (isBuffTicket(prize)) expect(acc.buffTickets?.counts?.[prize]).toBe((before.buffTickets?.counts?.[prize] ?? 0) + 1)
      if (r.value.structure) {
        expect(acc.structures!.length).toBe((before.structures ?? []).length + 1)
        expect(r.value.structure.letter).toMatch(/^[A-Z]$/)
        expect(r.value.structure.id.startsWith('st')).toBe(true)
      }
    }
    expect(seen.structure).toBeGreaterThan(5)
    expect(seen.rainbow).toBeGreaterThan(80)
    expect(seen.ticketSet).toBeGreaterThan(75)
    expect((seen.rewardBoost ?? 0) + (seen.autoSpeed2 ?? 0) + (seen.autoSpeed4 ?? 0)).toBeGreaterThan(25)
    expect(new Set(acc.structures!.map((s) => s.id)).size).toBe(acc.structures!.length)
  })

  it('병사 티켓 (v184): 막사가 꽉 차도 상자를 엶 · 티켓을 쓰면 그 등급 병사 · 꽉 차면 못 씀 · 첫 총사령관이면 막사 확장', () => {
    const cap = cfg.rosterSize
    const filler = promoteUnit(cfg, rng('f'), 'commander', 'u0')
    const full: Account = { ...newAccount(), gold: 1_000_000, units: Array.from({ length: cap }, (_, i) => ({ ...filler, id: `u${i + 1}` })), nextUnitId: cap + 1 }
    expect(applyBarracks(cfg, full, { type: 'goldBox' }, rng('full')).ok).toBe(true)
    const withT: Account = { ...newAccount(), tickets: { ...newAccount().tickets, unitLegend: 1, unitSupreme: 1, unitCommander: 1 } }
    expect(applyBarracks(cfg, { ...full, tickets: withT.tickets }, { type: 'useUnitTicket', kind: 'unitLegend' }, rng('x')).ok).toBe(false)
    expect(applyBarracks(cfg, newAccount(), { type: 'useUnitTicket', kind: 'unitLegend' }, rng('x')).ok).toBe(false)
    for (const [kind, rank] of [['unitLegend', 'legend'], ['unitSupreme', 'supreme'], ['unitCommander', 'commander']] as const) {
      const r = applyBarracks(cfg, withT, { type: 'useUnitTicket', kind }, rng(kind))
      if (!r.ok || r.value.type !== 'drawn') throw new Error('fail')
      expect(r.value.unit.rank).toBe(rank === 'commander' ? undefined : rank)
      expect(r.account.tickets[kind]).toBe(0)
      expect(r.account.units.length).toBe(withT.units.length + 1)
      expect(!!r.account.barracksExpanded).toBe(rank === 'legend')
    }
  })

  it('무지개로 알파벳 바꾸기 (2026-12-17): 같은 점수 무지개 5명 → 그 알파벳 글자만 바뀜 (지금 글자 빼고 25개) · 잘못된 재료는 거절', () => {
    // 점수별 무지개 능력치 찾기 (계급 없음 · 88~99점)
    const byScore = new Map<number, Omit<UnitInstance, 'id'>>()
    for (let atk = cfg.atk.min; atk <= cfg.atk.max; atk++)
      for (let attackSpeed = cfg.attackSpeed.min; attackSpeed <= cfg.attackSpeed.max; attackSpeed++) {
        const u = { image: 'a', atk, range: cfg.range.max, attackSpeed, agility: cfg.agility.max, resist: cfg.resist.max, ability: null }
        const sc = statScore(cfg, u)
        if (sc >= 88 && sc < 100 && !byScore.has(sc)) byScore.set(sc, u)
      }
    const [s1, s2] = [...byScore.keys()]
    expect(s1 !== undefined && s2 !== undefined).toBe(true)
    const mk = (id: string, sc: number): UnitInstance => ({ ...byScore.get(sc)!, id })
    const units = [...Array.from({ length: 6 }, (_, i) => mk(`u${i + 1}`, s1!)), mk('u7', s2!), { ...mk('u8', s1!), rank: 'supreme' as const }]
    const base: Account = { ...newAccount(), units, structures: [{ id: 'st1', letter: 'Q' }, { id: 'st2', letter: 'A' }], nextStructureId: 3 }
    const five = ['u1', 'u2', 'u3', 'u4', 'u5']
    const act = (structureId: string, materialIds: string[], seed = 'r') => applyBarracks(cfg, base, { type: 'rerollStructure', structureId, materialIds }, rng(seed))
    expect(act('st1', five.slice(0, 4)).ok).toBe(false) // 4명
    expect(act('st1', [...five.slice(0, 4), 'u1']).ok).toBe(false) // 같은 병사 두 번
    expect(act('st1', [...five.slice(0, 4), 'u7']).ok).toBe(false) // 점수 다름
    expect(act('st1', [...five.slice(0, 4), 'u8']).ok).toBe(false) // 계급 병사
    expect(act('st9', five).ok).toBe(false) // 없는 알파벳
    const got = new Set<string>()
    for (let i = 0; i < 400; i++) {
      const r = act('st1', five, `r${i}`)
      if (!r.ok || r.value.type !== 'structureRerolled') throw new Error('fail')
      expect(r.value.from).toBe('Q')
      expect(r.account.structures).toEqual([{ id: 'st1', letter: r.value.to }, { id: 'st2', letter: 'A' }])
      expect(r.account.nextStructureId).toBe(3)
      expect(r.account.units.map((u) => u.id)).toEqual(['u6', 'u7', 'u8'])
      got.add(r.value.to)
    }
    expect(got.has('Q')).toBe(false)
    expect(got.size).toBe(25)
  })

  it('10만 · 5만 상자 (v183): 확률 합 · 골드 결과 · 티켓 세트 수 · 10만이 골드 대비 더 좋음', () => {
    for (const spec of Object.values(GOLD_BOXES)) expect(spec.table.reduce((a, [, w]) => a + w, 0)).toBe(10_000)
    const base: Account = { ...newAccount(), gold: 10_000_000 }
    expect(applyBarracks(cfg, { ...base, gold: 49_999 }, { type: 'goldBox', box: 'b50k' }, rng('x')).ok).toBe(false)
    for (const box of ['b100k', 'b50k'] as const) {
      const spec = GOLD_BOXES[box]
      let goldSeen = 0
      let setSeen = 0
      for (let i = 0; i < 300; i++) {
        const r = applyBarracks(cfg, base, { type: 'goldBox', box }, rng(`${box}-${i}`))
        if (!r.ok || r.value.type !== 'goldBox') throw new Error('fail')
        expect(r.value.box).toBe(box)
        if (r.value.gold) {
          goldSeen++
          expect(Object.values(spec.gold)).toContain(r.value.gold)
          expect(r.account.gold).toBe(base.gold - spec.price + r.value.gold)
        } else expect(r.account.gold).toBe(base.gold - spec.price)
        if (r.value.prize === 'ticketSet') {
          setSeen++
          expect(r.value.tickets.length).toBe(6 * spec.ticketSets)
          expect(r.account.tickets.abilityGrant - base.tickets.abilityGrant).toBe(spec.ticketSets)
        }
      }
      expect(goldSeen).toBeGreaterThan(10)
      expect(setSeen).toBeGreaterThan(60)
    }
    // 같은 골드면 10만 상자 쪽 병사 가치(무지개 몇 명어치)가 더 큼 — 돌려받는 골드를 뺀 값으로
    const worth = { legend: 150, supreme: 30, commander: 10, rainbow: 1 } as Record<string, number>
    const per100k = (box: 'b100k' | 'b50k') => {
      const s = GOLD_BOXES[box]
      const v = s.table.reduce((a, [k, w]) => a + (worth[k] ?? 0) * w, 0) / 10_000
      const back = s.table.reduce((a, [k, w]) => a + (k.startsWith('gold') ? s.gold[k as 'gold1'] * w : 0), 0) / 10_000
      return (v * 100_000) / (s.price - back)
    }
    expect(per100k('b100k')).toBeGreaterThan(per100k('b50k'))
  })

  it('구조물은 배치 칸을 차지하고 출전 인원엔 안 셈 · 글자가 단어에 더해짐', () => {
    const st = stageDef(120)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    // 사령관 글자 T·H·R + 구조물 U → THRU
    const units: UnitInstance[] = [...'THRQXZJVKW'].map((l, i) => ({ ...promoteUnit(cfg, rng(`s${i}`), 'supreme', `u${i}`), ability: null, letter: l }))
    const structures = [{ id: 'st1', letter: 'U' }, { id: 'st2', letter: 'A' }]
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const p0 = smartPlace(cfg, map, units, { st1: slots[0]!, st2: slots[1]! })
    expect(Object.keys(p0).filter((id) => id.startsWith('u')).length).toBe(10)
    expect(p0.st1).toEqual(slots[0])
    expect(validatePlacements(cfg, map, units, p0, structures)).toBeNull()
    expect(validatePlacements(cfg, map, units, p0)).toMatch(/없는/)
    const sim = createWave(cfg, map, st, units, p0, cfg.startLives, 1, structures)
    expect(sim.words).toContain('THRU')
    const noSt = createWave(cfg, map, st, units, Object.fromEntries(Object.entries(p0).filter(([id]) => !id.startsWith('st'))), cfg.startLives, 1, structures)
    expect(noSt.words).not.toContain('THRU')
    // 계정 판정도 구조물을 받음 · 없는 구조물은 거절
    const acc: Account = { ...newAccount(), units, structures, best: 200 }
    expect(judgeStage(cfg, acc, { stageNo: 120, placements: p0, seed: 1 }, rng('r')).ok).toBe(true)
    expect(judgeStage(cfg, { ...acc, structures: [] }, { stageNo: 120, placements: p0, seed: 1 }, rng('r')).ok).toBe(false)
  })

  it('상자 여러 개 (2026-12-23): 하나씩 연 것과 같은 결과 · 골드 부족과 100개 넘게는 거절', () => {
    const base: Account = { ...newAccount(), gold: 5_000_000 }
    const many = applyBarracks(cfg, base, { type: 'goldBox', box: 'b50k', count: 100 }, rng('many'))
    if (!many.ok || many.value.type !== 'goldBoxes') throw new Error('fail')
    expect(many.value.results.length).toBe(100)
    const one = rng('many')
    let cur = base
    for (let i = 0; i < 100; i++) {
      const r = applyBarracks(cfg, cur, { type: 'goldBox', box: 'b50k' }, one)
      if (!r.ok) throw new Error('fail')
      cur = r.account
    }
    expect(many.account).toEqual(cur)
    expect(many.account.gold).toBe(many.value.results.reduce((n, r) => n + (r.gold ?? 0), 0))
    for (const [gold, count] of [[499_999, 10], [99_999_999, 101], [99_999_999, 0], [99_999_999, 1.5]] as const) expect(applyBarracks(cfg, { ...base, gold }, { type: 'goldBox', box: 'b50k', count }, rng('x')).ok).toBe(false)
  })

  it('무지개 · 모범병사 티켓 모두 쓰기 (2026-12-23): 막사 빈칸만큼만, 남는 티켓은 그대로', () => {
    for (const kind of ['rainbow', 'unitCommander'] as const) {
      const base: Account = { ...newAccount(), tickets: { ...newAccount().tickets, [kind]: 7 } }
      const all = applyBarracks(cfg, base, { type: 'drawTickets', kind }, rng(kind))
      if (!all.ok || all.value.type !== 'drawnMany') throw new Error('fail')
      expect(all.value.units.length).toBe(7)
      expect(all.account.tickets[kind]).toBe(0)
      expect(new Set(all.account.units.map((u) => u.id)).size).toBe(all.account.units.length)
      const u0 = all.value.units[0]!
      const fill = (n: number): Account => ({ ...base, units: Array.from({ length: rosterCap(cfg, base) - n }, (_, i) => ({ ...u0, id: `x${i}` })) })
      const part = applyBarracks(cfg, fill(3), { type: 'drawTickets', kind }, rng(kind))
      expect(part.ok && part.account.tickets[kind]).toBe(4)
      expect(applyBarracks(cfg, fill(0), { type: 'drawTickets', kind }, rng(kind)).ok).toBe(false)
      expect(applyBarracks(cfg, newAccount(), { type: 'drawTickets', kind }, rng(kind)).ok).toBe(false)
    }
  })
})
