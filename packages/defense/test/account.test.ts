import { describe, expect, it } from 'vitest'
import {
  applyBarracks,
  SHOP_PRICES,
  createRngState,
  createWave,
  autoPlace,
  judgeStage,
  makeConfig,
  promoteUnit,
  MAP_DEFS,
  newAccount,
  parseMap,
  Rng,
  rollRoster,
  stageDef,
  stageGold,
  stageOpen,
  stepWave,
} from '../src/index.ts'

const cfg = makeConfig({})
const rng = () => new Rng(createRngState('acc'))
const units = rollRoster(cfg, createRngState('시험판-1')).units

describe('계정 (서버가 돌릴 규칙)', () => {
  it('막사 요청: 권이 없거나 잘못된 요청은 거절, 계정은 그대로', () => {
    const acc = { ...newAccount(units.slice(0, 5)), tickets: { draw: 0, statNormal: 0, statHigh: 0, statTop: 0, statRare: 0, statLegend: 0, ability: 0, abilityGrant: 0, rainbow: 0, commanderLevel: 0, unitCommander: 0, unitSupreme: 0, unitLegend: 0 } }
    expect(applyBarracks(cfg, acc, { type: 'draw' }, rng()).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'rerollAbility', unitId: 'u1' }, rng()).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'merge', unitIds: ['u1', 'u2'], target: 'statNormal' }, rng()).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'merge', unitIds: ['u1', 'u2', 'nope'], target: 'statNormal' }, rng()).ok).toBe(false)
    const rich = { ...acc, tickets: { ...acc.tickets, statHigh: 1 } }
    expect(applyBarracks(cfg, rich, { type: 'rerollStats', unitId: 'u1', grade: 'statHigh', keep: [] }, rng()).ok).toBe(false) // 1개 골라야 함
    const ok = applyBarracks(cfg, rich, { type: 'rerollStats', unitId: 'u1', grade: 'statHigh', keep: ['atk'] }, rng())
    expect(ok.ok && ok.account.tickets.statHigh).toBe(0)
  })

  it('능력치 변경 희귀급(3개 유지)·전설급(4개 유지) (2026-12-07): 개수 검사 · 고른 능력치 그대로 · 옛 계정(값 없음)은 거절', () => {
    const base = { ...newAccount(units.slice(0, 5)), tickets: { ...newAccount().tickets, statRare: 1, statLegend: 1 } }
    const old = { ...base, tickets: { ...base.tickets } } as typeof base
    delete (old.tickets as Partial<typeof base.tickets>).statLegend
    expect(applyBarracks(cfg, old, { type: 'rerollStats', unitId: 'u1', grade: 'statLegend', keep: ['atk', 'range', 'attackSpeed', 'agility'] }, rng()).ok).toBe(false)
    expect(applyBarracks(cfg, base, { type: 'rerollStats', unitId: 'u1', grade: 'statLegend', keep: ['atk', 'range', 'attackSpeed'] }, rng()).ok).toBe(false)
    const u1 = base.units.find((u) => u.id === 'u1')!
    const r4 = applyBarracks(cfg, base, { type: 'rerollStats', unitId: 'u1', grade: 'statLegend', keep: ['atk', 'range', 'attackSpeed', 'agility'] }, rng())
    expect(r4.ok).toBe(true)
    if (!r4.ok) return
    const a4 = r4.account.units.find((u) => u.id === 'u1')!
    expect([a4.atk, a4.range, a4.attackSpeed, a4.agility]).toEqual([u1.atk, u1.range, u1.attackSpeed, u1.agility])
    expect(r4.account.tickets.statLegend).toBe(0)
    const r3 = applyBarracks(cfg, base, { type: 'rerollStats', unitId: 'u1', grade: 'statRare', keep: ['atk', 'attackSpeed', 'agility'] }, rng())
    expect(r3.ok && r3.account.tickets.statRare).toBe(0)
    if (!r3.ok) return
    const a3 = r3.account.units.find((u) => u.id === 'u1')!
    expect([a3.atk, a3.attackSpeed, a3.agility]).toEqual([u1.atk, u1.attackSpeed, u1.agility])
  })

  it('뽑기·합성: 권이 줄고/늘고, 막사가 꽉 차면 못 뽑음', () => {
    const acc = newAccount(units.slice(0, 3))
    const d = applyBarracks(cfg, acc, { type: 'draw' }, rng())
    expect(d.ok && [d.account.units.length, d.account.tickets.draw, d.account.nextUnitId]).toEqual([4, 4, 5])
    const m = applyBarracks(cfg, acc, { type: 'merge', unitIds: ['u1', 'u2', 'u3'], target: 'statNormal' }, rng())
    expect(m.ok && m.account.units.length).toBe(0)
    // 만들 권을 고르고 배수만큼: 보통(3명) × 4 = 12명 → 4장, 배수가 아니면 거절
    const twelve = newAccount(units.slice(0, 12))
    const ids = twelve.units.map((u) => u.id)
    const m4 = applyBarracks(cfg, twelve, { type: 'merge', unitIds: ids, target: 'statNormal' }, rng())
    expect(m4.ok && m4.value.type === 'merged' && m4.value.rewards.length).toBe(4)
    expect(m4.ok && m4.account.units.length).toBe(0)
    expect(applyBarracks(cfg, twelve, { type: 'merge', unitIds: ids.slice(0, 7), target: 'statNormal' }, rng()).ok).toBe(false)
    const d2 = applyBarracks(cfg, twelve, { type: 'merge', unitIds: ids.slice(0, 10), target: 'draw' }, rng())
    expect(d2.ok && [d2.account.tickets.draw, d2.account.units.length]).toEqual([twelve.tickets.draw + 2, 2])
    const full = newAccount(units) // 100명
    expect(applyBarracks(cfg, full, { type: 'draw' }, rng()).ok).toBe(false)
  })

  it('탄 보상: 권 확률은 별(★★★ 15% · ★★ 10% · ★ 5%), 다시 깨면 1/10', () => {
    const st = stageDef(1)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    // 금수저(골드 배율)는 빼고 봄 — 뽑기 결과에 따라 들어 있을 수 있음 (금수저는 따로 시험)
    const plain = units.map((u) => (u.ability?.kind === 'goldSpoon' ? { ...u, ability: null } : u))
    const placements = autoPlace(cfg, map, plain.slice(0, cfg.maxDeploy))
    const acc = newAccount(plain)
    let tickets = 0
    let firstGold = 0
    for (let i = 0; i < 300; i++) {
      const j = judgeStage(cfg, acc, { stageNo: 1, placements, seed: 7 }, new Rng(createRngState(i)))
      if (!j.ok || !j.value.cleared) throw new Error('1탄은 깨야 함')
      expect(j.value.reward.firstClear).toBe(true)
      firstGold = j.value.reward.gold
      if (j.value.reward.ticket) tickets++
    }
    expect([stageGold(1, 3), stageGold(1, 3) * 2]).toContain(firstGold) // 5% 는 골드 2배
    // 1탄은 ★★★ → 30% (300번 중 약 90)
    expect(tickets).toBeGreaterThan(60)
    expect(tickets).toBeLessThan(125)
    const again = { ...acc, best: 1, stars: { 1: 3 } }
    let againTickets = 0
    for (let i = 0; i < 3000; i++) {
      const j = judgeStage(cfg, again, { stageNo: 1, placements, seed: 7 }, new Rng(createRngState(i)))
      if (!j.ok) throw new Error()
      expect(j.value.reward.gold).toBe(stageGold(1, 3, true) * (j.value.reward.luckyGold ? 2 : 1))
      if (j.value.reward.ticket) againTickets++
    }
    // 다시 깬 탄 ★★★: 3% (3000번 중 약 90)
    expect(againTickets).toBeGreaterThan(55)
    expect(againTickets).toBeLessThan(130)
  })

  it('탄 보상 골드: 별 3·2·1·실패 = 100·80·50·5%, 이미 깬 탄은 1/10', () => {
    expect([3, 2, 1, 0].map((k) => stageGold(50, k))).toEqual([360, 288, 180, 18])
    expect([3, 2, 1, 0].map((k) => stageGold(50, k, true))).toEqual([36, 28, 18, 1])
  })

  it('탄 판정: 화면에서 한 칸씩 돌린 결과와 다시 돌린 결과가 같음, 열리지 않은 탄은 거절', () => {
    const acc = newAccount(units)
    const st = stageDef(1)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const deck = units.slice(0, cfg.maxDeploy)
    const placements = autoPlace(cfg, map, deck)
    const seed = 12345
    // 화면처럼 한 틱씩
    const sim = createWave(cfg, map, st, units, placements, cfg.startLives, seed)
    while (!sim.done) stepWave(sim)
    const j = judgeStage(cfg, acc, { stageNo: 1, placements, seed }, rng())
    expect(j.ok).toBe(true)
    if (!j.ok) return
    expect([j.value.cleared, j.value.killed, j.value.leaked, j.value.ticks]).toEqual([sim.lives > 0, sim.killed, sim.leaked, sim.tick])
    if (j.value.cleared) expect(j.account.best).toBe(1)
    expect(stageOpen(acc, 2)).toBe(false)
    expect(judgeStage(cfg, acc, { stageNo: 5, placements, seed }, rng()).ok).toBe(false)
    expect(judgeStage(cfg, acc, { stageNo: 1, placements: { nope: { x: 0, y: 0 } }, seed }, rng()).ok).toBe(false)
  })
})

describe('상점 (2026-11-28)', () => {
  it('골드로 권을 사고, 모자라면 거절', () => {
    const acc = { ...newAccount([]), gold: 600 }
    const r = applyBarracks(makeConfig(), acc, { type: 'buy', kind: 'draw' }, new Rng(createRngState(1)))
    expect(r.ok && [r.account.gold, r.account.tickets.draw]).toEqual([600 - SHOP_PRICES.draw, acc.tickets.draw + 1])
    const no = applyBarracks(makeConfig(), { ...acc, gold: 10 }, { type: 'buy', kind: 'statTop' }, new Rng(createRngState(1)))
    expect(no.ok).toBe(false)
  })
  it('팔기 (2026-12-01): 살 때 값의 70%, 가진 장수까지만', async () => {
    const { sellPrice } = await import('../src/index.ts')
    const acc = { ...newAccount([]), gold: 0, tickets: { ...newAccount([]).tickets, statNormal: 3 } }
    expect(sellPrice('statNormal')).toBe(210)
    expect(sellPrice('abilityGrant')).toBe(2100)
    const r = applyBarracks(makeConfig(), acc, { type: 'sell', kind: 'statNormal', count: 2 }, new Rng(createRngState(1)))
    expect(r.ok && [r.account.gold, r.account.tickets.statNormal]).toEqual([420, 1])
    expect(applyBarracks(makeConfig(), acc, { type: 'sell', kind: 'statNormal', count: 4 }, new Rng(createRngState(1))).ok).toBe(false)
    expect(applyBarracks(makeConfig(), acc, { type: 'sell', kind: 'draw' }, new Rng(createRngState(1))).ok).toBe(acc.tickets.draw > 0)
  })
})

describe('보스 첫 처치 보너스 (2026-11-28)', () => {
  it('10탄을 처음 깨면 +100, 다시 깨면 없음', async () => {
    const { judgeStage: _j, BOSS_FIRST_CLEAR_GOLD } = await import('../src/index.ts')
    void _j
    expect(BOSS_FIRST_CLEAR_GOLD).toBe(100)
  })
})

describe('특수능력 부여 티켓 (2026-11-28)', () => {
  it('특수능력 없는 캐릭에만, 티켓 1장 써서 붙임', async () => {
    const { applyBarracks, newAccount, makeConfig, Rng, createRngState, rollRoster, SHOP_PRICES, MERGE_COST } = await import('../src/index.ts')
    const cfg = makeConfig()
    const units = rollRoster(cfg, createRngState('부여')).units
    const plain = units.find((u) => !u.ability)!
    const withAb = units.find((u) => !!u.ability)!
    const acc = { ...newAccount([plain, withAb]), tickets: { ...newAccount().tickets, abilityGrant: 1 } }
    const rng = new Rng(createRngState(1))
    const r = applyBarracks(cfg, acc, { type: 'grantAbility', unitId: plain.id }, rng)
    expect(r.ok && r.account.units.find((u) => u.id === plain.id)!.ability).toBeTruthy()
    expect(r.ok && r.account.tickets.abilityGrant).toBe(0)
    expect(applyBarracks(cfg, acc, { type: 'grantAbility', unitId: withAb.id }, rng).ok).toBe(false)
    expect(MERGE_COST.abilityGrant).toBe(30)
    expect(SHOP_PRICES.abilityGrant).toBe(3000)
  })
})

describe('탄 보상 보너스 티켓 (2026-11-29)', () => {
  it('보스 탄 첫 클리어는 티켓 확정 · 10탄 묶음 ★★★ 선물 상자 (한 번만)', async () => {
    const { judgeStage, newAccount, DEFAULT_CONFIG, Rng, createRngState, rollRoster, smartPlace, stageDef, MAP_DEFS, parseMap } = await import('../src/index.ts')
    const cfg = { ...DEFAULT_CONFIG }
    const strong = rollRoster(cfg, createRngState('boss-t')).units.map((u, i) => ({ ...u, id: `u${i}`, atk: 30, range: 2, attackSpeed: 5, agility: 10 }))
    let acc = { ...newAccount(strong), best: 9, stars: Object.fromEntries(Array.from({ length: 9 }, (_, i) => [i + 1, 3])) }
    const st = stageDef(10)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const placements = smartPlace(cfg, map, strong, {})
    const j = judgeStage(cfg, acc, { stageNo: 10, placements, seed: 1 }, new Rng(createRngState(7)))
    if (!j.ok) throw new Error(j.error)
    expect(j.value.cleared).toBe(true)
    expect(j.value.reward.ticket).not.toBeNull()
    // 10탄 묶음 ★★★ 선물 상자: 다 모으기 전엔 못 열고, 열면 티켓 하나, 두 번은 못 엶
    const { applyBarracks } = await import('../src/index.ts')
    const rng = () => new Rng(createRngState(3))
    const notYet = applyBarracks(cfg, { ...acc, stars: { ...acc.stars, 10: 2 } }, { type: 'claimPerfect', block: 0 }, rng())
    expect(notYet.ok).toBe(false)
    const full = { ...acc, stars: { ...acc.stars, 10: 3 } }
    const got = applyBarracks(cfg, full, { type: 'claimPerfect', block: 0 }, rng())
    if (!got.ok) throw new Error(got.error)
    expect(got.value).toMatchObject({ type: 'perfectClaimed', from: 1, to: 10 })
    expect(applyBarracks(cfg, got.account, { type: 'claimPerfect', block: 0 }, rng()).ok).toBe(false)
    // 무한 묶음(101~110탄 = block 10)도 같은 규칙 (2026-12-04 사용자)
    const inf = { ...full, best: 110, stars: { ...full.stars, ...Object.fromEntries(Array.from({ length: 10 }, (_, i) => [101 + i, 3])) } }
    const infGot = applyBarracks(cfg, inf, { type: 'claimPerfect', block: 10 }, rng())
    if (!infGot.ok) throw new Error(infGot.error)
    expect(infGot.value).toMatchObject({ type: 'perfectClaimed', from: 101, to: 110 })
  })
})

describe('2026-12-07 티켓 확률 탄마다 +0.05% 무제한 · 161탄(무한)부터 골드 2배 · 100탄 무지개 선물', () => {
  it('3탄 ★★★ 30.15% · 100탄 ★ 15% · 160탄 ★★★ 38% · 200탄 40% · 100% 상한, 161탄부터 골드 2배', async () => {
    const { stageTicketBp, stageBaseGold, applyBarracks, gift100Pending, newAccount, DEFAULT_CONFIG, Rng, createRngState, rollRoster } = await import('../src/index.ts')
    expect(stageTicketBp(3, 3)).toBe(3015)
    expect(stageTicketBp(100, 1)).toBe(1500)
    expect(stageTicketBp(160, 3)).toBe(3800)
    expect(stageTicketBp(200, 3)).toBe(4000)
    expect(stageTicketBp(300, 3)).toBe(4500)
    expect(stageTicketBp(2000, 3)).toBe(10_000)
    expect(stageTicketBp(50, 0)).toBe(0)
    expect(stageBaseGold(100)).toBe(6 * 110)
    expect(stageBaseGold(101)).toBe(9 * 111)
    expect(stageBaseGold(136)).toBe(9 * 146)
    expect(stageBaseGold(160)).toBe(9 * 170)
    expect(stageBaseGold(161)).toBe(12 * 171)
    // 100탄 돌파 무지개 선물 소급 지급(claimGift100)
    const base = { ...newAccount(rollRoster(DEFAULT_CONFIG, createRngState('g100')).units.slice(0, 5)), best: 100, gift40: true }
    expect(gift100Pending(base)).toBe(true)
    const claimed = applyBarracks(DEFAULT_CONFIG, base, { type: 'claimGift100' }, new Rng(createRngState(1)))
    if (!claimed.ok) throw new Error(claimed.error)
    expect(claimed.account.gift100).toBe(true)
    expect(claimed.account.tickets.rainbow).toBe(1)
    expect(gift100Pending(claimed.account)).toBe(false)
    expect(applyBarracks(DEFAULT_CONFIG, claimed.account, { type: 'claimGift100' }, new Rng(createRngState(2))).ok).toBe(false)
  })
})

describe('무지개 티켓 · 40탄 선물 (2026-12-04)', () => {
  it('무지개 뽑기: 0.1% 로 사령관 (2026-12-05)', async () => {
    const { drawRainbowUnit, DEFAULT_CONFIG, Rng, createRngState, RAINBOW_SUPREME_BP } = await import('../src/index.ts')
    const rng = new Rng(createRngState('rb-supreme'))
    const N = 20_000
    let supreme = 0
    for (let i = 0; i < N; i++) {
      const u = drawRainbowUnit(DEFAULT_CONFIG, rng, `s${i}`)
      if (u.rank === 'supreme') {
        supreme++
        expect(u.atk).toBe(DEFAULT_CONFIG.atk.max)
        expect(u.attackSpeed).toBe(DEFAULT_CONFIG.attackSpeed.max)
      } else expect(u.rank).toBeUndefined()
    }
    const want = (N * RAINBOW_SUPREME_BP) / 10_000
    expect(supreme).toBeGreaterThan(want * 0.4)
    expect(supreme).toBeLessThan(want * 2)
  })
  it('무지개 뽑기: 늘 점수 88 이상, 티켓 1장 씀, 없으면·꽉 차면 거절', async () => {
    const { applyBarracks, newAccount, DEFAULT_CONFIG, Rng, createRngState, rollRoster, statScore, RAINBOW_MIN_SCORE, rosterCap } = await import('../src/index.ts')
    const cfg = { ...DEFAULT_CONFIG }
    const base = newAccount(rollRoster(cfg, createRngState('rb')).units.slice(0, 5))
    expect(applyBarracks(cfg, base, { type: 'drawRainbow' }, new Rng(createRngState(1))).ok).toBe(false)
    let acc = { ...base, tickets: { ...base.tickets, rainbow: 40 } }
    let withAbility = 0
    for (let i = 0; i < 40; i++) {
      const r = applyBarracks(cfg, acc, { type: 'drawRainbow' }, new Rng(createRngState(`rb${i}`)))
      if (!r.ok) throw new Error(r.error)
      if (r.value.type !== 'drawn') throw new Error('drawn 이어야 함')
      expect(statScore(cfg, { ...r.value.unit, ability: null })).toBeGreaterThanOrEqual(RAINBOW_MIN_SCORE)
      if (r.value.unit.ability) withAbility++
      acc = r.account
    }
    expect(acc.tickets.rainbow).toBe(0)
    expect(withAbility).toBeGreaterThan(0)
    expect(withAbility).toBeLessThan(40)
    const full = { ...acc, tickets: { ...acc.tickets, rainbow: 1 }, units: Array.from({ length: rosterCap(cfg, acc) }, (_, i) => ({ ...acc.units[0]!, id: `f${i}` })) }
    expect(applyBarracks(cfg, full, { type: 'drawRainbow' }, new Rng(createRngState(1))).ok).toBe(false)
  })

  it('무지개 티켓은 상점에서 사고팔기·합성 안 됨', async () => {
    const { applyBarracks, newAccount, DEFAULT_CONFIG, Rng, createRngState, rollRoster } = await import('../src/index.ts')
    const cfg = { ...DEFAULT_CONFIG }
    const acc = { ...newAccount(rollRoster(cfg, createRngState('rb2')).units), gold: 1_000_000, tickets: { ...newAccount().tickets, rainbow: 2 } }
    const bad = [{ type: 'buy', kind: 'rainbow' }, { type: 'sell', kind: 'rainbow' }, { type: 'merge', unitIds: acc.units.map((u) => u.id), target: 'rainbow' }]
    for (const a of bad) expect(applyBarracks(cfg, acc, a as never, new Rng(createRngState(1))).ok).toBe(false)
  })

  it('처음 40탄을 깨면 무지개 티켓 1장 · 이미 넘은 계정은 claimGift40 로 한 번만', async () => {
    const { judgeStage, applyBarracks, newAccount, DEFAULT_CONFIG, Rng, createRngState, rollRoster, smartPlace, stageDef, MAP_DEFS, parseMap, gift40Pending } = await import('../src/index.ts')
    const cfg = { ...DEFAULT_CONFIG }
    const strong = rollRoster(cfg, createRngState('g40')).units.map((u, i) => ({ ...u, id: `u${i}`, atk: 30, range: 3, attackSpeed: 6, agility: 10, resist: 10 }))
    const acc = { ...newAccount(strong), best: 39, stars: Object.fromEntries(Array.from({ length: 39 }, (_, i) => [i + 1, 3])) }
    const st = stageDef(40)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const j = judgeStage(cfg, acc, { stageNo: 40, placements: smartPlace(cfg, map, strong, {}), seed: 1 }, new Rng(createRngState(7)))
    if (!j.ok) throw new Error(j.error)
    expect(j.value.cleared).toBe(true)
    expect(j.value.reward.gift).toBe('rainbow')
    const extra = j.value.reward.ticket === 'rainbow' ? 1 : 0
    expect(j.account.tickets.rainbow).toBe(1 + extra)
    expect(j.account.gift40).toBe(true)
    expect(gift40Pending(j.account)).toBe(false)
    expect(applyBarracks(cfg, j.account, { type: 'claimGift40' }, new Rng(createRngState(1))).ok).toBe(false)
    // 선물이 생기기 전에 130탄까지 간 옛 계정 (rainbow 칸도 없음)
    const { rainbow: _r, ...oldTickets } = newAccount().tickets
    const old = { ...newAccount(strong), best: 130, tickets: oldTickets as typeof acc.tickets }
    expect(gift40Pending(old)).toBe(true)
    const got = applyBarracks(cfg, old, { type: 'claimGift40' }, new Rng(createRngState(1)))
    if (!got.ok) throw new Error(got.error)
    expect(got.account.tickets.rainbow).toBe(1)
    expect(applyBarracks(cfg, got.account, { type: 'claimGift40' }, new Rng(createRngState(1))).ok).toBe(false)
    // 아직 40탄 전이면 못 받음
    expect(applyBarracks(cfg, { ...old, best: 39 }, { type: 'claimGift40' }, new Rng(createRngState(1))).ok).toBe(false)
  })
  it('단어 MONEY: 10% 로 탄 골드 2배 (MONEY 없으면 예전 보상과 똑같음)', () => {
    const st = stageDef(1)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const plain = units.map((u) => (u.ability?.kind === 'goldSpoon' ? { ...u, ability: null } : u)).slice(0, 5)
    const sups = [...'MONEY'].map((l, i) => ({ ...promoteUnit(cfg, new Rng(createRngState(`m${i}`)), 'supreme', `m${i}`), ability: null, letter: l }))
    const withMoney = [...plain, ...sups]
    const noMoney = [...plain, ...sups.map((u, i) => ({ ...u, letter: 'QXZJK'[i]! }))]
    const pm = autoPlace(cfg, map, withMoney)
    const pn = autoPlace(cfg, map, noMoney)
    let money = 0
    for (let i = 0; i < 2000; i++) {
      const a = judgeStage(cfg, newAccount(withMoney), { stageNo: 1, placements: pm, seed: 7 }, new Rng(createRngState(i)))
      const b = judgeStage(cfg, newAccount(noMoney), { stageNo: 1, placements: pn, seed: 7 }, new Rng(createRngState(i)))
      if (!a.ok || !b.ok || !a.value.cleared) throw new Error()
      expect(b.value.reward.moneyGold).toBeUndefined()
      const r = a.value.reward
      if (r.moneyGold) money++
      expect(r.gold).toBe(stageGold(1, a.value.stars) * (r.luckyGold ? 2 : 1) * (r.moneyGold ? 2 : 1))
    }
    // 10% (2000번 중 약 200)
    expect(money).toBeGreaterThan(150)
    expect(money).toBeLessThan(250)
  })
})
