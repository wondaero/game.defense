import { describe, expect, it } from 'vitest'
import {
  applyBarracks, autoPlace, baseStats, commanderDeployCount, commanderFailsOf, commanderLevelChanceBp,
  commanderLevelCost, commanderTicketBp, createRngState, createWave, DEFAULT_CONFIG, judgeStage, MAP_DEFS,
  moraleBonusAt, moraleMulBpOf, moraleOf, newAccount, parseMap, Rng, rollRoster, smartPlace, stageDef,
  stageSkillPower, stepWave, unitStatsNow, validatePlacements, type Ability, type UnitInstance,
} from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const units = rollRoster(cfg, createRngState('commander-level')).units
const commander = { ...units[0]!, rank: 'legend' as const }
const mapFor = (stage: number) => parseMap(MAP_DEFS.find((m) => m.id === stageDef(stage).mapId)!)

function rolls(...values: number[]) {
  const rng = new Rng(createRngState(1))
  let next = 0
  rng.int = () => values[next++] ?? 9_999
  return rng
}

describe('총사령관 레벨업', () => {
  it('기존 병사는 1렙, 목표 레벨만큼(2→3→4장) 소모해 확정 레벨업하며 기본 능력치는 모범병사 2배 고정', () => {
    const account = newAccount([commander, units[1]!])
    account.tickets.commanderLevel = 5
    const level = (acc: typeof account) =>
      applyBarracks(cfg, acc, { type: 'levelCommander', unitId: commander.id }, rolls(0))
    // 1장만 있으면 Lv.1→2 (2장 필요) 실패
    expect(level({ ...account, tickets: { ...account.tickets, commanderLevel: 1 } }).ok).toBe(false)
    // Lv.1→2: 2장 소모, 100% 확정
    const lv2 = level(account)
    if (!lv2.ok) throw new Error(lv2.error)
    expect(lv2.value).toEqual({ type: 'commanderLeveled', level: 2, success: true })
    expect(lv2.account.tickets.commanderLevel).toBe(3)
    const leveled = lv2.account.units[0]!
    // 개인 기본 능력치는 이중 곱셈 없이 모범병사 2배 유지, 레벨 성장은 사기 충전 복리 배율에 반영
    expect(baseStats(cfg, leveled, true).atk).toBe(baseStats(cfg, commander, true).atk)
    expect(moraleMulBpOf(leveled)).toBeGreaterThan(moraleMulBpOf(commander))
    // Lv.2→3: 3장 소모, 100% 확정
    const lv3 = level(lv2.account)
    if (!lv3.ok) throw new Error(lv3.error)
    expect(lv3.value).toEqual({ type: 'commanderLeveled', level: 3, success: true })
    expect(lv3.account.tickets.commanderLevel).toBe(0)
    // Lv.3→4: 4장 필요하므로 3장이면 거절
    expect(level({ ...lv3.account, tickets: { ...lv3.account.tickets, commanderLevel: 3 } }).ok).toBe(false)
    expect(applyBarracks(cfg, account, { type: 'levelCommander', unitId: units[1]!.id }, rolls(0)).ok).toBe(false)
  })

  it('사기 충전 복리(×1.01·×1.02… 30렙+ ×1.30 상한) 먼저 곱한 뒤 +max(2,Lv), 5렙+ 판 전체, 사거리 +2 · 공속 최대 10', () => {
    const map = mapFor(1)
    const slots = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))
    const origin = slots[0]!
    const near = slots.find(({ x, y }) => (x !== origin.x || y !== origin.y) && Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y)) <= 2)!
    const far = slots.find(({ x, y }) => Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y)) > 2)!
    const regular: UnitInstance = { id: 'reg1', image: 'img1', atk: 20, range: 2, attackSpeed: 4, agility: 8, resist: 8, ability: null }
    const supreme: UnitInstance = { id: 'sup1', image: 'img2', atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, rank: 'supreme' }

    // 사용자 4렙 검산: 모범병사×2(=60) × 1.01 × 1.02 × 1.03 × 1.04 + 4 = 66 + 4 = 70 / 사령관(45) → 50 + 4 = 54
    const leg4: UnitInstance = { ...commander, atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, commanderLevel: 4 }
    expect(moraleOf(leg4)).toBe(4)
    expect(moraleMulBpOf(leg4)).toBe(11_036)
    const sim4 = createWave(cfg, map, stageDef(1), [leg4, supreme], { [leg4.id]: origin, [supreme.id]: near }, cfg.startLives, 1)
    expect(unitStatsNow(sim4, sim4.units.find((u) => u.inst.id === leg4.id)!).atk).toBe(70)
    expect(unitStatsNow(sim4, sim4.units.find((u) => u.inst.id === supreme.id)!).atk).toBe(54)

    // 1~4렙 원거리 미적용, 5렙+ 판 전체 적용, 30렙+ ×1.30 상한 검증
    expect(moraleOf({ rank: 'legend', commanderLevel: 1 })).toBe(2)
    expect(moraleOf({ rank: 'legend', commanderLevel: 2 })).toBe(2)
    expect(moraleOf({ rank: 'legend', commanderLevel: 3 })).toBe(3)
    expect(moraleMulBpOf({ rank: 'legend', commanderLevel: 1 })).toBe(10_100)
    expect(moraleMulBpOf({ rank: 'legend', commanderLevel: 31 })).toBe(Math.round(moraleMulBpOf({ rank: 'legend', commanderLevel: 30 }) * 1.3))

    for (const level of [4, 5, 10, 30, 45] as const) {
      const leg: UnitInstance = { ...commander, atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, commanderLevel: level }
      const plus = level >= 5 ? level : 0
      const mulBp = level >= 5 ? moraleMulBpOf(leg) : 10_000
      const simReg = createWave(cfg, map, stageDef(1), [leg, regular], { [leg.id]: origin, [regular.id]: far }, cfg.startLives, 1)
      const regUnit = simReg.units.find((u) => u.inst.id === regular.id)!
      const legUnit = simReg.units.find((u) => u.inst.id === leg.id)!
      expect(moraleBonusAt(simReg, far)).toBe(plus)
      expect(unitStatsNow(simReg, regUnit).atk).toBe(Math.floor((20 * mulBp + 5000) / 10_000) + plus)
      expect(unitStatsNow(simReg, regUnit).range).toBe(2 + Math.min(2, plus))
      // 총사령관 본인: 기본 60/4/10/20/20, 공속 10 상한, 사거리 4+2=6 고정
      const legBase = baseStats(cfg, leg)
      expect(legBase.atk).toBe(60)
      expect(legBase.range).toBe(4)
      expect(legBase.attackSpeed).toBe(10)
      expect(unitStatsNow(simReg, legUnit).attackSpeed).toBe(10)
      expect(unitStatsNow(simReg, legUnit).atk).toBe(Math.floor((60 * moraleMulBpOf(leg) + 5000) / 10_000) + Math.max(2, level))
      expect(unitStatsNow(simReg, legUnit).range).toBe(6)
      legUnit.sealedUntil = simReg.tick + 1
      expect(moraleBonusAt(simReg, far)).toBe(0)
    }

    // 무한(161탄~) 슬라임 방어·회피·기술위력 복리 확인 (1~160탄은 기존 유지)
    expect(stageDef(139).monsters.normal!.armor).toBe(15)
    expect(stageDef(160).monsters.normal!.armor).toBe(18)
    expect(stageSkillPower(160)).toBe(20)
    expect(stageDef(500).monsters.normal!.armor).toBeGreaterThan(70_000)
    expect(stageDef(500).monsters.agi!.agility).toBeGreaterThan(60_000)
    expect(stageSkillPower(500)).toBeGreaterThan(80_000)
  })

  it('10렙 달성 시 1번 능력과 중복되지 않는 최상급 2번 특수능력 해금 및 슬롯별 개별 변경', () => {
    const leg: UnitInstance = {
      ...commander,
      atk: 30,
      range: 2,
      attackSpeed: 5,
      agility: 10,
      resist: 10,
      ability: { kind: 'crit', chanceBp: 2000 },
      commanderLevel: 9,
    }
    const account = newAccount([leg])
    account.tickets.commanderLevel = 30
    account.tickets.ability = 10

    // Lv.9 → Lv.10: 티켓 10장 소모 + ability2 최상급 해금 (crit 제외)
    const lv10 = applyBarracks(cfg, account, { type: 'levelCommander', unitId: leg.id }, new Rng(createRngState('lv10-unlock')))
    if (!lv10.ok) throw new Error(lv10.error)
    expect(lv10.value.type).toBe('commanderLeveled')
    if (lv10.value.type !== 'commanderLeveled') throw new Error('unexpected')
    expect(lv10.value.level).toBe(10)
    expect(lv10.value.unlockedAbility2).toBeTruthy()
    const u10 = lv10.account.units[0]!
    expect(u10.ability2).toEqual(lv10.value.unlockedAbility2)
    expect(u10.ability2!.kind).not.toBe(u10.ability!.kind)

    // Lv.10 → Lv.11: 이미 ability2가 있으므로 다시 덮어쓰지 않음 (성공 판정 고정)
    const lv11 = applyBarracks(cfg, lv10.account, { type: 'levelCommander', unitId: leg.id }, rolls(0))
    if (!lv11.ok) throw new Error(lv11.error)
    expect(lv11.value.type === 'commanderLeveled' && lv11.value.success).toBe(true)
    expect(lv11.account.units[0]!.ability2).toEqual(u10.ability2)

    // 2번 슬롯만 변경: 1번은 그대로, 2번은 1번과 종류 중복 금지
    const reroll2 = applyBarracks(cfg, lv10.account, { type: 'rerollAbility', unitId: leg.id, slot: 2 }, new Rng(createRngState('reroll-slot2')))
    if (!reroll2.ok) throw new Error(reroll2.error)
    const uAfter2 = reroll2.account.units[0]!
    expect(uAfter2.ability).toEqual(u10.ability)
    expect(uAfter2.ability2).not.toEqual(u10.ability2)
    expect(uAfter2.ability2!.kind).not.toBe(uAfter2.ability!.kind)

    // 1번 슬롯만 변경: 2번은 그대로, 1번은 2번과 종류 중복 금지
    const reroll1 = applyBarracks(cfg, reroll2.account, { type: 'rerollAbility', unitId: leg.id, slot: 1 }, new Rng(createRngState('reroll-slot1')))
    if (!reroll1.ok) throw new Error(reroll1.error)
    const uAfter1 = reroll1.account.units[0]!
    expect(uAfter1.ability2).toEqual(uAfter2.ability2)
    expect(uAfter1.ability!.kind).not.toBe(uAfter1.ability2!.kind)
  })

  it('10렙까지 100% 확정, 11렙부터 (100-목표)% (99렙+ 1%), 실패 시 레벨 유지 + 반값 반올림 할인(11→6→3→2→1→1…, 최소 1장)', () => {
    expect(commanderLevelChanceBp(1)).toBe(10_000)
    expect(commanderLevelChanceBp(9)).toBe(10_000)
    expect(commanderLevelChanceBp(10)).toBe(8900)
    expect(commanderLevelChanceBp(11)).toBe(8800)
    expect(commanderLevelChanceBp(49)).toBe(5000)
    expect(commanderLevelChanceBp(50)).toBe(4900)
    expect(commanderLevelChanceBp(98)).toBe(100)
    expect(commanderLevelChanceBp(99)).toBe(100)
    expect(commanderLevelChanceBp(120)).toBe(100)

    expect([0, 1, 2, 3, 4, 5, 6].map((f) => commanderLevelCost(10, f))).toEqual([11, 6, 3, 2, 1, 1, 1])
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((f) => commanderLevelCost(44, f))).toEqual([45, 23, 12, 6, 3, 2, 1, 1])
    expect(commanderLevelCost(98, 1_000_000)).toBe(1)

    // Lv.10 → Lv.11 연속 실패 7회(11+6+3+2+1+1+1 = 25장 소모, 레벨 10 유지) → 티켓이 없으면 거절 → 1장으로 성공하면 할인 초기화
    const leg10: UnitInstance = { ...commander, commanderLevel: 10, ability2: { kind: 'crit', chanceBp: 2000 } }
    let acc = newAccount([leg10])
    acc.tickets.commanderLevel = 25
    const expectedNext = [6, 3, 2, 1, 1, 1, 1]
    for (let i = 0; i < expectedNext.length; i++) {
      const r = applyBarracks(cfg, acc, { type: 'levelCommander', unitId: leg10.id }, rolls(8900))
      if (!r.ok) throw new Error(r.error)
      expect(r.value).toEqual({ type: 'commanderLeveled', level: 10, success: false, nextCost: expectedNext[i] })
      expect(r.account.units[0]!.commanderLevel).toBe(10)
      expect(commanderFailsOf(r.account.units[0]!)).toBe(i + 1)
      acc = r.account
    }
    expect(acc.tickets.commanderLevel).toBe(0)
    // 무료 도전은 없음: 티켓 0장이면 거절, 1장이 생겨도 확률은 그대로(89%)
    expect(applyBarracks(cfg, acc, { type: 'levelCommander', unitId: leg10.id }, rolls(0)).ok).toBe(false)
    acc.tickets.commanderLevel = 1
    const win = applyBarracks(cfg, acc, { type: 'levelCommander', unitId: leg10.id }, rolls(8899))
    if (!win.ok) throw new Error(win.error)
    expect(win.value).toEqual({ type: 'commanderLeveled', level: 11, success: true })
    expect(win.account.tickets.commanderLevel).toBe(0)
    expect(win.account.units[0]!.commanderLevel).toBe(11)
    expect(commanderFailsOf(win.account.units[0]!)).toBe(0)
    expect(win.account.units[0]!.commanderFails).toBeUndefined()
  })

  it('수동 검증과 자동 배치에서 총사령관은 한 명만 출전한다', () => {
    const map = mapFor(1)
    const second = { ...commander, id: 'second', commanderLevel: 6 }
    const roster = [commander, second, ...units.slice(1)]
    const placements = smartPlace(cfg, map, roster)
    expect(placements.second).toBeTruthy()
    expect(commanderDeployCount(roster, Object.keys(placements))).toBe(1)
    expect(commanderDeployCount(roster, Object.keys(autoPlace(cfg, map, [commander, second])))).toBe(1)
    expect(validatePlacements(cfg, map, roster, { ...placements, [commander.id]: placements.second! })).toContain('한 명')
  })

  it('160탄 돌파 선물 2장, 무한(161탄~) 탄 연동 공식·보스 뉴클리어 ×2·리클리어 /10·100% 초과 다중 드랍·일반 티켓 동시 지급', () => {
    // 공식 검증: 161탄(16/8/4%), 170탄 보스(기본 17/9/4 → 첫클 34/18/8%, 리클 1.7/0.9/0.4%), 500탄 보스(100/50/26%), 510탄 보스(102%)
    expect(commanderTicketBp(160, 3, true)).toBe(0)
    expect([commanderTicketBp(161, 3, true), commanderTicketBp(161, 2, true), commanderTicketBp(161, 1, true)]).toEqual([1600, 800, 400])
    expect([commanderTicketBp(161, 3, false), commanderTicketBp(161, 2, false), commanderTicketBp(161, 1, false)]).toEqual([160, 80, 40])
    expect([commanderTicketBp(170, 3, true), commanderTicketBp(170, 2, true), commanderTicketBp(170, 1, true)]).toEqual([3400, 1800, 800])
    expect([commanderTicketBp(170, 3, false), commanderTicketBp(170, 2, false), commanderTicketBp(170, 1, false)]).toEqual([170, 90, 40])
    expect([commanderTicketBp(500, 3, true), commanderTicketBp(500, 2, true), commanderTicketBp(500, 1, true)]).toEqual([10_000, 5000, 2600])
    expect(commanderTicketBp(510, 3, true)).toBe(10_200)
    expect(commanderTicketBp(1000, 3, true)).toBe(20_000)

    const roster: UnitInstance[] = units.slice(0, 10).map((u) => ({ ...u, ability: null, atk: 1_000_000_000, range: 12, attackSpeed: 10, agility: 10_000, resist: 100 }))
    const account = { ...newAccount(roster), best: 159, gift40: true, gift100: true }
    const clear = (acc: ReturnType<typeof newAccount>, stage: number, ticketRoll: number, baseTicketRoll = 9_999) => {
      const report = { stageNo: stage, placements: smartPlace(cfg, mapFor(stage), roster), seed: 1 }
      // 기본 티켓 판정 (+ 당첨 또는 보스 첫클이면 종류 굴림), 골드 판정, 마지막에 레벨업 티켓 판정.
      const baseWins = baseTicketRoll < 1 || (stage % 10 === 0 && !acc.stars[stage])
      const rng = baseWins ? rolls(baseTicketRoll, 0, 9_999, ticketRoll) : rolls(baseTicketRoll, 9_999, ticketRoll)
      const result = judgeStage(cfg, acc, report, rng, true)
      if (!result.ok) throw new Error(result.error)
      expect(result.value.cleared).toBe(true)
      return result
    }
    const unlock = clear(account, 160, 0)
    expect(unlock.value.reward.commanderLevelTicket).toBe('unlock')
    expect(unlock.value.reward.commanderLevelCount).toBe(2)
    expect(unlock.account.tickets.commanderLevel).toBe(2)
    expect(clear(unlock.account, 160, 0).account.tickets.commanderLevel).toBe(2)

    // 161탄 ★★★ 뉴클리어 16% (1600bp) — 경계 1600 실패 / 1599 성공 + 일반 티켓 동시 지급 확인
    expect(clear(unlock.account, 161, 1600).value.reward.commanderLevelTicket).toBeUndefined()
    const first = clear(unlock.account, 161, 1599, 0)
    expect(first.value.reward.ticket).toBeTruthy()
    expect(first.value.reward.commanderLevelTicket).toBe('clear')
    expect(first.value.reward.commanderLevelCount).toBe(1)

    // 161탄 이미 ★2로 깬 계정이 ★3으로 다시 깨도 리클리어(1.6% = 160bp) 적용
    const twoStarAcc = { ...first.account, stars: { ...first.account.stars, 161: 2 } }
    expect(clear(twoStarAcc, 161, 160).value.reward.commanderLevelTicket).toBeUndefined()
    expect(clear(twoStarAcc, 161, 159).value.reward.commanderLevelCount).toBe(1)

    // 170탄 보스 ★★★ 뉴클리어 34% (3400bp), 리클리어는 보스 ×2 없이 1.7% (170bp)
    expect(clear(first.account, 170, 3400).value.reward.commanderLevelTicket).toBeUndefined()
    const bossFirst = clear(first.account, 170, 3399)
    expect(bossFirst.value.reward.commanderLevelCount).toBe(1)
    expect(clear(bossFirst.account, 170, 170).value.reward.commanderLevelTicket).toBeUndefined()
    expect(clear(bossFirst.account, 170, 169).value.reward.commanderLevelCount).toBe(1)

    // 510탄 보스 ★★★ 뉴클리어 102% (10200bp): 1장 확정 + 2%(200bp) 확률로 2장
    expect(clear(first.account, 510, 200).value.reward.commanderLevelCount).toBe(1)
    expect(clear(first.account, 510, 199).value.reward.commanderLevelCount).toBe(2)
  })

  it('총사령관 2슬롯에서 전체 강화(boostAll)와 호크아이(hawkeye)는 슬롯 순서와 무관하게 같은 사거리', () => {
    const a: UnitInstance = {
      ...commander,
      atk: 30,
      range: 2,
      attackSpeed: 5,
      agility: 10,
      resist: 10,
      commanderLevel: 10,
      ability: { kind: 'boostAll', chanceBp: 0, mulBp: 13_000 },
      ability2: { kind: 'hawkeye', chanceBp: 0, plus: 3 },
    }
    const b: UnitInstance = { ...a, ability: a.ability2!, ability2: a.ability }
    expect(baseStats(cfg, a)).toEqual(baseStats(cfg, b))
    expect(baseStats(cfg, a).range).toBe(8) // round(4 * 1.3) + 3 = 5 + 3 = 8
  })

  it('아군 전체 레벨업 버프는 사기 충전 복리 배수보다 먼저 더해진다 (선계산)', () => {
    const map = mapFor(1)
    const slots = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))
    const leg30: UnitInstance = { ...commander, atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, commanderLevel: 30 }
    const sup: UnitInstance = { id: 'sup-lvl', image: 'img2', atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, rank: 'supreme' }
    const sim = createWave(cfg, map, stageDef(1), [leg30, sup], { [leg30.id]: slots[0]!, [sup.id]: slots[1]! }, cfg.startLives, 1)
    const supUnit = sim.units.find((u) => u.inst.id === sup.id)!
    const mulBp = moraleMulBpOf(leg30)
    const plus = moraleOf(leg30)
    const before = unitStatsNow(sim, supUnit)

    sim.levelBuffs.push({ stat: 'all', level: 3, until: sim.tick + 10 })
    const after = unitStatsNow(sim, supUnit)
    // 사령관 기본 45/3/8/15/15 + 레벨업 3단계(+6/+2/+3/+3/+3) → 복리 배수 곱 후 +30
    expect(after.atk).toBe(Math.floor(((45 + 6) * mulBp + 5000) / 10_000) + plus)
    expect(after.agility).toBe(Math.floor(((15 + 3) * mulBp + 5000) / 10_000) + plus)
    expect(after.resist).toBe(Math.floor(((15 + 3) * mulBp + 5000) / 10_000) + plus)
    expect(after.range).toBe(before.range + 2)
    expect(after.attackSpeed).toBe(10)
    // 선계산 효과: Lv.30에서도 사령관 공격 +13.3% / 명중 +20% 유지
    expect(after.atk / before.atk).toBeGreaterThan(1.13)
    expect(after.agility / before.agility).toBeGreaterThan(1.19)
  })

  it('아군 전체 레벨업은 중첩되지 않고 활성 버프 중 가장 높은 단계만 적용된다', () => {
    const map = mapFor(1)
    const slots = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))
    // 일반 병사(모범병사 사기충전 제외)로 순수 레벨업 수치 확인
    const u: UnitInstance = { id: 'u-nostack', image: 'img1', atk: 20, range: 2, attackSpeed: 4, agility: 8, resist: 8, ability: null }
    const sim = createWave(cfg, map, stageDef(1), [u], { [u.id]: slots[0]! }, cfg.startLives, 1)
    const su = sim.units[0]!

    // +3 두 개가 동시에 켜져도 +3 한 번만 적용 (중첩 금지)
    sim.levelBuffs.push({ stat: 'all', level: 3, until: 100 }, { stat: 'all', level: 3, until: 120 })
    expect(unitStatsNow(sim, su)).toEqual({ atk: 26, range: 4, attackSpeed: 7, agility: 11, resist: 11 })

    // +2(긴 시간) + +3(짧은 시간) → 둘 다 활성일 땐 +3, +3 만료 후엔 +2로 내려옴
    sim.levelBuffs = [
      { stat: 'all', level: 2, until: 200 },
      { stat: 'all', level: 3, until: 100 },
    ]
    sim.tick = 50
    expect(unitStatsNow(sim, su)).toEqual({ atk: 26, range: 4, attackSpeed: 7, agility: 11, resist: 11 })
    sim.tick = 100
    expect(unitStatsNow(sim, su)).toEqual({ atk: 24, range: 3, attackSpeed: 6, agility: 10, resist: 10 })
  })

  it('아군 전체 레벨업 쿨타임은 개체별로 뽑힌 값(8/10/12/15초)을 따른다', () => {
    const st = stageDef(1)
    const map = mapFor(1)
    const slot = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))[0]!
    const procTicks = (cooldownMs: number) => {
      const u: UnitInstance = {
        id: 'u-cd',
        image: 'img1',
        atk: 1,
        range: 16,
        attackSpeed: 5,
        agility: 100,
        resist: 10,
        ability: { kind: 'teamLevel', chanceBp: 10_000, stat: 'all', level: 3, cooldownMs } as Ability,
      }
      const sim = createWave(cfg, map, { ...st, groups: [{ monster: 'normal', count: 1, delayMs: 0, intervalMs: 0 }] }, [u], { [u.id]: slot }, cfg.startLives, 1)
      const ticks: number[] = []
      for (let t = 0; t < 620; t++) {
        stepWave(sim)
        const m = sim.monsters[0]
        if (m) {
          m.hp = m.maxHp = 1e9
          m.speed = 0
        }
        for (const e of sim.events) if (e.type === 'proc' && e.kind === 'teamLevel') ticks.push(sim.tick - 1)
      }
      return ticks
    }
    const t8 = procTicks(8000)
    const t15 = procTicks(15_000)
    expect(t8.length).toBe(4) // 0, 8, 16, 24초 (20틱/초 → 160틱 간격)
    expect(t8[1]! - t8[0]!).toBe(160)
    expect(t15.length).toBe(3) // 0, 15, 30초 (20틱/초 → 300틱 간격)
    expect(t15[1]! - t15[0]!).toBe(300)
  })

  it('스턴(무쿨 개편): 이미 기절 중이거나 풀린 뒤 1초 면역 중인 대상엔 발동 판정(노란 원) 자체를 생략한다', () => {
    const st = stageDef(1)
    const map = mapFor(1)
    const slot = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))[0]!
    const u: UnitInstance = {
      id: 'u-stun',
      image: 'img1',
      atk: 1,
      range: 16,
      attackSpeed: 5,
      agility: 100,
      resist: 10,
      ability: { kind: 'stun', chanceBp: 10_000, durationMs: 1500 } as Ability,
    }
    const sim = createWave(cfg, map, { ...st, groups: [{ monster: 'normal', count: 1, delayMs: 0, intervalMs: 0 }] }, [u], { [u.id]: slot }, cfg.startLives, 1)
    let illegalProcs = 0
    const stunTicks: number[] = []
    for (let t = 0; t < 200; t++) {
      const mBefore = sim.monsters[0]
      const blocked = mBefore ? sim.tick < mBefore.stunnedUntil || sim.tick < mBefore.stunImmuneUntil : false
      const prevStun = mBefore?.stunnedUntil ?? 0
      stepWave(sim)
      const m = sim.monsters[0]
      if (m) {
        m.hp = m.maxHp = 1e9
        m.speed = 0
      }
      if (sim.events.some((e) => e.type === 'proc' && e.kind === 'stun')) {
        if (blocked) illegalProcs++
        if (m && m.stunnedUntil > prevStun) stunTicks.push(sim.tick - 1)
      }
    }
    // 기절/면역 중 허탕 발동(노란 원)은 단 1번도 없어야 함
    expect(illegalProcs).toBe(0)
    // 10초 동안 2.5초 사이클(1.5초 기절 + 1초 면역)로 최소 2회 이상 기절
    expect(stunTicks.length).toBeGreaterThanOrEqual(2)
    expect(stunTicks[1]! - stunTicks[0]!).toBeGreaterThanOrEqual(50) // 2.5초 = 50틱
  })

  it('빙결(2/3/4초)과 출발지(15~20초) 쿨타임은 개체별로 뽑힌 값을 따른다', () => {
    const st = stageDef(1)
    const map = mapFor(1)
    const slot = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))[0]!
    const measuredCooldownTicks = (ability: Ability) => {
      const u: UnitInstance = { id: 'u-cd2', image: 'img1', atk: 1, range: 16, attackSpeed: 5, agility: 100, resist: 10, ability }
      const sim = createWave(cfg, map, { ...st, groups: [{ monster: 'normal', count: 1, delayMs: 0, intervalMs: 0 }] }, [u], { [u.id]: slot }, cfg.startLives, 1)
      for (let t = 0; t < 20; t++) {
        stepWave(sim)
        if (sim.events.some((e) => e.type === 'proc' && e.kind === ability.kind)) {
          return sim.units[0]!.abilityReadyAt - (sim.tick - 1)
        }
      }
      return -1
    }
    expect(measuredCooldownTicks({ kind: 'iceTile', chanceBp: 10_000, cooldownMs: 2000 })).toBe(40) // 2초 = 40틱
    expect(measuredCooldownTicks({ kind: 'iceTile', chanceBp: 10_000, cooldownMs: 4000 })).toBe(80) // 4초 = 80틱
    expect(measuredCooldownTicks({ kind: 'recall', chanceBp: 10_000, cooldownMs: 15_000 })).toBe(300) // 15초 = 300틱
    expect(measuredCooldownTicks({ kind: 'recall', chanceBp: 10_000, cooldownMs: 20_000 })).toBe(400) // 20초 = 400틱
  })

  it('표적(개편): 표적 대상을 공격할 때 공격력 × mulBp(1/1.1/1.2배)가 적용되고 봉인 중엔 원래 공격력으로 들어간다', () => {
    const st = stageDef(1)
    const map = mapFor(1)
    const slot = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))[0]!
    const u: UnitInstance = {
      id: 'u-mark',
      image: 'img1',
      atk: 20,
      range: 16,
      attackSpeed: 5,
      agility: 100,
      resist: 10,
      ability: { kind: 'mark', chanceBp: 10_000, mulBp: 12_000 } as Ability,
    }
    const sim = createWave(
      cfg,
      map,
      { ...st, monsters: { ...st.monsters, normal: { ...st.monsters.normal!, armor: 0, agility: 0, abilities: [] } }, groups: [{ monster: 'normal', count: 1, delayMs: 0, intervalMs: 0 }] },
      [u],
      { [u.id]: slot },
      cfg.startLives,
      1,
    )
    const hitsNormal: number[] = []
    const hitsSealed: number[] = []
    for (let t = 0; t < 20; t++) {
      if (t === 10) sim.units[0]!.sealedUntil = 100
      stepWave(sim)
      const m = sim.monsters[0]
      if (m) {
        m.hp = m.maxHp = 1e9
        m.speed = 0
      }
      for (const e of sim.events) {
        if (e.type === 'hit') (t < 10 ? hitsNormal : hitsSealed).push(e.amount)
      }
    }
    // 20 × 1.2 = 24 (표적을 심은 첫 타격 포함), 봉인 중엔 20
    expect(hitsNormal.length).toBeGreaterThanOrEqual(2)
    expect(new Set(hitsNormal)).toEqual(new Set([24]))
    expect(hitsSealed.length).toBeGreaterThanOrEqual(2)
    expect(new Set(hitsSealed)).toEqual(new Set([20]))
  })
})
