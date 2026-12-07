import { describe, expect, it } from 'vitest'
import {
  applyBarracks, autoPlace, baseStats, commanderDeployCount, createRngState,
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

  it('5렙부터 멀리 있는 병사에게도 적용하고 사거리만 +2로 제한한다', () => {
    const map = mapFor(1)
    const slots = map.tiles.flatMap((row, y) => row.flatMap((t, x) => t === 'slot' ? [{ x, y }] : []))
    const origin = slots[0]!
    const far = slots.find(({ x, y }) => Math.max(Math.abs(x - origin.x), Math.abs(y - origin.y)) > 2)!
    const ordinary = { ...units[1]!, ability: null }
    for (const level of [4, 5, 6]) {
      const roster = [{ ...commander, commanderLevel: level }, ordinary]
      const sim = createWave(cfg, map, stageDef(1), roster, { [commander.id]: origin, [ordinary.id]: far }, cfg.startLives, 1)
      const receiver = sim.units.find((u) => u.inst.id === ordinary.id)!
      const source = sim.units.find((u) => u.inst.id === commander.id)!
      const bonus = level === 4 ? 0 : level - 2
      expect(moraleBonusAt(sim, far)).toBe(bonus)
      expect(unitStatsNow(sim, receiver).atk).toBe(ordinary.atk + bonus)
      expect(unitStatsNow(sim, receiver).range).toBe(ordinary.range + Math.min(2, bonus))
      source.sealedUntil = sim.tick + 1
      expect(moraleBonusAt(sim, far)).toBe(0)
    }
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

  it('160탄 돌파 선물 2장은 한 번, 무한(161탄~) 첫 클리어 2%와 리클리어 0.2% 경계가 적용된다', () => {
    const roster: UnitInstance[] = units.slice(0, 10).map((u) => ({ ...u, ability: null, atk: 100_000, range: 12, attackSpeed: 10, agility: 10_000, resist: 100 }))
    const account = { ...newAccount(roster), best: 159, gift40: true, gift100: true }
    const clear = (acc: ReturnType<typeof newAccount>, stage: number, ticketRoll: number) => {
      const report = { stageNo: stage, placements: smartPlace(cfg, mapFor(stage), roster), seed: 1 }
      // 기본 티켓 실패, 보스면 확정 티켓 종류, 골드 판정, 마지막에 레벨업 티켓 판정.
      const rng = stage === 160 && !acc.stars[stage] ? rolls(9_999, 9_999, 9_999, ticketRoll) : rolls(9_999, 9_999, ticketRoll)
      const result = judgeStage(cfg, acc, report, rng)
      if (!result.ok) throw new Error(result.error)
      expect(result.value.cleared).toBe(true)
      return result
    }
    const unlock = clear(account, 160, 0)
    expect(unlock.value.reward.commanderLevelTicket).toBe('unlock')
    expect(unlock.value.reward.commanderLevelCount).toBe(2)
    expect(unlock.account.tickets.commanderLevel).toBe(2)
    expect(clear(unlock.account, 160, 0).account.tickets.commanderLevel).toBe(2)
    expect(clear(unlock.account, 161, 200).value.reward.commanderLevelTicket).toBeUndefined()
    const first = clear(unlock.account, 161, 199)
    expect(first.value.reward.commanderLevelTicket).toBe('clear')
    expect(first.value.reward.commanderLevelCount).toBe(1)
    expect(clear(first.account, 161, 20).value.reward.commanderLevelTicket).toBeUndefined()
    expect(clear(first.account, 161, 19).account.tickets.commanderLevel).toBe(4)
  })
})
