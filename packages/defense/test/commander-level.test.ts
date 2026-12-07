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
  it('기존 병사는 1렙, 한 장씩 소모하고 성공할 때만 오른다', () => {
    const account = newAccount([commander, units[1]!])
    account.tickets.commanderLevel = 3
    const level = (acc: typeof account, ...values: number[]) =>
      applyBarracks(cfg, acc, { type: 'levelCommander', unitId: commander.id }, rolls(...values))
    const success = level(account, 0)
    if (!success.ok) throw new Error(success.error)
    expect(success.value).toEqual({ type: 'commanderLeveled', level: 2, success: true })
    expect(success.account.tickets.commanderLevel).toBe(2)
    const leveled = success.account.units[0]!
    expect(baseStats(cfg, leveled, true).atk).toBe(Math.round(baseStats(cfg, commander, true).atk * 1.1))
    const failed = level(success.account, 0, 1)
    if (!failed.ok) throw new Error(failed.error)
    expect(failed.value).toEqual({ type: 'commanderLeveled', level: 2, success: false })
    expect(failed.account.units[0]!.commanderLevel).toBe(2)
    const next = level(failed.account, 0, 0)
    expect(next.ok && next.account.tickets.commanderLevel).toBe(0)
    if (!next.ok) throw new Error(next.error)
    expect(level(next.account, 0).ok).toBe(false)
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

  it('무한 해금 선물은 한 번, 첫 클리어 2%와 리클리어 0.2% 경계가 적용된다', () => {
    const roster: UnitInstance[] = units.slice(0, 10).map((u) => ({ ...u, ability: null, atk: 10_000, range: 12, attackSpeed: 10, agility: 10_000, resist: 100 }))
    const account = { ...newAccount(roster), best: 99, gift40: true }
    const clear = (acc: ReturnType<typeof newAccount>, stage: number, ticketRoll: number) => {
      const report = { stageNo: stage, placements: smartPlace(cfg, mapFor(stage), roster), seed: 1 }
      // 기본 티켓 실패, 보스면 확정 티켓 종류, 골드 판정, 마지막에 레벨업 티켓 판정.
      const rng = stage === 100 && !acc.stars[stage] ? rolls(9_999, 9_999, 9_999, ticketRoll) : rolls(9_999, 9_999, ticketRoll)
      const result = judgeStage(cfg, acc, report, rng)
      if (!result.ok) throw new Error(result.error)
      expect(result.value.cleared).toBe(true)
      return result
    }
    const unlock = clear(account, 100, 0)
    expect(unlock.value.reward.commanderLevelTicket).toBe('unlock')
    expect(unlock.account.tickets.commanderLevel).toBe(1)
    expect(clear(unlock.account, 100, 0).account.tickets.commanderLevel).toBe(1)
    expect(clear(unlock.account, 101, 200).value.reward.commanderLevelTicket).toBeUndefined()
    const first = clear(unlock.account, 101, 199)
    expect(first.value.reward.commanderLevelTicket).toBe('clear')
    expect(clear(first.account, 101, 20).value.reward.commanderLevelTicket).toBeUndefined()
    expect(clear(first.account, 101, 19).account.tickets.commanderLevel).toBe(3)
  })
})
