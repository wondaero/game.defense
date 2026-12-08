import { describe, expect, it } from 'vitest'
import {
  applyBarracks, autoPlace, baseStats, commanderDeployCount, commanderTicketBp, createRngState,
  createWave, DEFAULT_CONFIG, judgeStage, MAP_DEFS, moraleBonusAt, newAccount,
  parseMap, Rng, rollRoster, smartPlace, stageDef, unitStatsNow, validatePlacements,
  type UnitInstance,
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
  it('기존 병사는 1렙, 목표 레벨만큼(2→3→4장) 소모해 확정 레벨업한다', () => {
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
    expect(baseStats(cfg, leveled, true).atk).toBe(Math.round(baseStats(cfg, commander, true).atk * 1.1))
    // Lv.2→3: 3장 소모, 100% 확정
    const lv3 = level(lv2.account)
    if (!lv3.ok) throw new Error(lv3.error)
    expect(lv3.value).toEqual({ type: 'commanderLeveled', level: 3, success: true })
    expect(lv3.account.tickets.commanderLevel).toBe(0)
    // Lv.3→4: 4장 필요하므로 3장이면 거절
    expect(level({ ...lv3.account, tickets: { ...lv3.account.tickets, commanderLevel: 3 } }).ok).toBe(false)
    expect(applyBarracks(cfg, account, { type: 'levelCommander', unitId: units[1]!.id }, rolls(0)).ok).toBe(false)
  })

  it('5렙부터 판 전체 +Lv, 10렙마다 배수(×1.1/×1.2/×1.3) 먼저 적용 후 +Lv, 사거리 +2 한도 · 공속 최대 10', () => {
    const map = mapFor(1)
    const slots = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))
    const origin = slots[0]!
    const far = slots.find(({ x, y }) => Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y)) > 2)!
    const regular: UnitInstance = { id: 'reg1', image: 'img1', atk: 20, range: 2, attackSpeed: 4, agility: 8, resist: 8, ability: null }
    const supreme: UnitInstance = { id: 'sup1', image: 'img2', atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, rank: 'supreme' }
    // 사령관 기본 능력치: atk 45, range 3, attackSpeed 8, agility 15, resist 15
    for (const [level, bonus, mulBp] of [[4, 0, 10_000], [5, 5, 10_000], [6, 6, 10_000], [10, 10, 11_000], [20, 20, 12_000], [30, 30, 13_000]] as const) {
      const leg: UnitInstance = { ...commander, atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null, commanderLevel: level }
      // 1) 일반 병사(자체 사기 충전 없음): 4렙 원거리 및 봉인 시 0, 5렙+ 판 전체 +Lv & 10렙 단위 배수 적용
      const simReg = createWave(cfg, map, stageDef(1), [leg, regular], { [leg.id]: origin, [regular.id]: far }, cfg.startLives, 1)
      const regUnit = simReg.units.find((u) => u.inst.id === regular.id)!
      const legUnit = simReg.units.find((u) => u.inst.id === leg.id)!
      expect(moraleBonusAt(simReg, far)).toBe(bonus)
      expect(unitStatsNow(simReg, regUnit).atk).toBe(Math.floor((20 * mulBp + 5000) / 10_000) + bonus)
      expect(unitStatsNow(simReg, regUnit).range).toBe(2 + Math.min(2, bonus))
      // 총사령관 본인: baseStats·전투 모두 공속 10 상한, 개인 사거리 4 고정(사기충전 +2 → 6), 본인도 배수 & +Lv(1~4렙은 +2) 받음
      const legBase = baseStats(cfg, leg)
      const legSelfPlus = level >= 5 ? level : 2
      expect(legBase.range).toBe(4)
      expect(legBase.attackSpeed).toBe(10)
      expect(unitStatsNow(simReg, legUnit).attackSpeed).toBe(10)
      expect(unitStatsNow(simReg, legUnit).atk).toBe(Math.floor((legBase.atk * mulBp + 5000) / 10_000) + legSelfPlus)
      expect(unitStatsNow(simReg, legUnit).range).toBe(6)
      legUnit.sealedUntil = simReg.tick + 1
      expect(moraleBonusAt(simReg, far)).toBe(0)

      // 2) 사령관(자체 +1 사기 충전): 5렙+에서 총사령관 오라가 사령관 +1을 덮고 배수 먼저 → +Lv 적용, 사거리 최대 +2
      if (level >= 5) {
        const simSup = createWave(cfg, map, stageDef(1), [leg, supreme], { [leg.id]: origin, [supreme.id]: far }, cfg.startLives, 1)
        const supUnit = simSup.units.find((u) => u.inst.id === supreme.id)!
        const st = unitStatsNow(simSup, supUnit)
        expect(st.atk).toBe(Math.floor((45 * mulBp + 5000) / 10_000) + bonus)
        expect(st.resist).toBe(Math.floor((15 * mulBp + 5000) / 10_000) + bonus)
        expect(st.range).toBe(3 + 2)
        expect(st.attackSpeed).toBeLessThanOrEqual(10)
      }
    }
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

    // Lv.10 → Lv.11: 이미 ability2가 있으므로 다시 덮어쓰지 않음
    const lv11 = applyBarracks(cfg, lv10.account, { type: 'levelCommander', unitId: leg.id }, new Rng(createRngState('lv11')))
    if (!lv11.ok) throw new Error(lv11.error)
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
})
