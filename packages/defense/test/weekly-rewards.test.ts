import { describe, expect, it } from 'vitest'
import {
  applyBarracks, autoPlace, createRngState, judgeStage, makeConfig, MAP_DEFS, newAccount,
  nextWeeklyRewardRefresh, parseMap, recordWeeklyReplay, Rng, stageDef, WEEKLY_REWARDS_FROM,
  weeklyRewardView, type UnitInstance,
} from '../src/index.ts'

const day = 86_400_000
const opens = WEEKLY_REWARDS_FROM
const cfg = makeConfig()
const rng = () => new Rng(createRngState('weekly'))
const claim = { type: 'claimWeeklyReward' } as const

describe('주간 보상', () => {
  it('한국 시간 새해 자정에 열리고 일요일에 새 주를 시작한다', () => {
    expect(new Date(opens).toISOString()).toBe('2026-12-31T15:00:00.000Z')
    expect(nextWeeklyRewardRefresh(opens - 1)).toBe(opens)
    expect(weeklyRewardView(undefined, opens - 1).enabled).toBe(false)
    expect(weeklyRewardView(undefined, opens).weekday).toBe(5)
    expect(recordWeeklyReplay(undefined, opens - 1, opens + 1)).toBeUndefined()
    const friday = recordWeeklyReplay(undefined, opens, opens)
    expect(weeklyRewardView(friday, opens).count).toBe(1)
    expect(weeklyRewardView(friday, opens + day).days[5]?.count).toBe(1)
    expect(weeklyRewardView(friday, opens + 2 * day).days).toEqual({})
  })

  it('판정 결과에서 수동 재클리어만 센다', () => {
    const map = parseMap(MAP_DEFS.find(m => m.id === stageDef(1).mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({
      id: `u${i}`, image: 'img1', atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null,
    }))
    const acc = newAccount(units)
    const report = { stageNo: 1, placements: autoPlace(cfg, map, units), seed: 13 }
    const first = judgeStage(cfg, acc, report, rng(), false, opens + 1, opens)
    if (!first.ok || !first.value.cleared) throw Error('첫 클리어 실패')
    expect(first.account.weeklyRewards).toBeUndefined()
    const auto = judgeStage(cfg, first.account, report, rng(), false, opens + 1)
    expect(auto.ok && auto.account.weeklyRewards).toBeUndefined()
    const replay = judgeStage(cfg, first.account, report, rng(), false, opens + 1, opens)
    expect(replay.ok && weeklyRewardView(replay.account.weeklyRewards, opens + 1).count).toBe(1)
    const weakAccount = { ...first.account, units: units.map(unit => ({ ...unit, atk: 1, range: 1, attackSpeed: 1 })) }
    const bad = judgeStage(cfg, weakAccount, { ...report, placements: { u0: report.placements.u0! } }, rng(), false, opens + 1, opens)
    expect(bad.ok && bad.value.cleared).toBe(false)
    expect(bad.ok && bad.account.weeklyRewards).toBeUndefined()
  })

  it('매일 한 번만 지급하며 4·5·6·7일 누적 보상도 한 번씩 더한다', () => {
    const base = newAccount()
    let account = base
    for (let offset = 2; offset < 9; offset++) {
      const now = opens + offset * day
      for (let round = 0; round < 9; round++) account.weeklyRewards = recordWeeklyReplay(account.weeklyRewards, now, now)
      expect(applyBarracks(cfg, account, claim, rng(), now).ok).toBe(false)
      for (let round = 0; round < 2; round++) account.weeklyRewards = recordWeeklyReplay(account.weeklyRewards, now, now)
      expect(weeklyRewardView(account.weeklyRewards, now).count).toBe(10)
      const result = applyBarracks(cfg, account, claim, rng(), now)
      if (!result.ok) throw Error(result.error)
      account = JSON.parse(JSON.stringify(result.account)) as typeof account
      expect(applyBarracks(cfg, account, claim, rng(), now).ok).toBe(false)
    }
    expect(account.tickets.draw - base.tickets.draw).toBe(5)
    expect(account.tickets.statNormal - base.tickets.statNormal).toBe(3)
    expect(account.tickets.statHigh).toBe(1)
    expect(account.tickets.statTop).toBe(1)
    expect(account.tickets.ability - base.tickets.ability).toBe(2)
    expect(account.tickets.abilityGrant).toBe(1)
    expect(account.tickets.rainbow).toBe(1)
    expect(account.tickets.commanderLevel).toBe(1)
    expect(account.buffTickets?.counts).toMatchObject({ rewardBoost: 2, autoSpeed2: 2 })
    expect(applyBarracks(cfg, account, claim, rng(), opens + 9 * day).ok).toBe(false)
  })
})
