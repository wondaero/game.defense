import { describe, expect, it } from 'vitest'
import { applyBarracks, autoBuffSpeed, autoPlace, BUFF_DURATION_MS, createRngState, GOLD_BOXES, judgeStage, makeConfig, MAP_DEFS, migrateAccount, newAccount, parseMap, Rng, stageDef, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig()
const rng = () => new Rng(createRngState('buff-ticket'))
const begin = 50_000
const until = begin + BUFF_DURATION_MS

describe('버프 티켓', () => {
  it('무료 선물은 계정당 한 번, 보상과 배속은 동시에 쓰고 각 사용은 한 장씩', () => {
    const gifted = migrateAccount({ ...newAccount(), buffTickets: undefined })
    expect(newAccount().buffTickets).toEqual(gifted.buffTickets)
    const stored = JSON.parse(JSON.stringify(gifted)) as typeof gifted
    expect(stored.buffTickets?.counts).toEqual({ rewardBoost: 1, autoSpeed2: 1 })
    expect(migrateAccount(stored)).toBe(stored)
    const previouslyClaimed = { ...stored, buffTickets: { giftClaimed: true, counts: { rewardBoost: 0, autoSpeed2: 0 } } }
    expect(migrateAccount(previouslyClaimed)).toBe(previouslyClaimed)
    const reward = applyBarracks(cfg, stored, { type: 'useBuffTicket', kind: 'rewardBoost' }, rng(), begin)
    if (!reward.ok) throw Error(reward.error)
    expect(reward.account.buffTickets).toMatchObject({ counts: { rewardBoost: 0, autoSpeed2: 1 }, rewardUntil: until })
    const speed = applyBarracks(cfg, reward.account, { type: 'useBuffTicket', kind: 'autoSpeed2' }, rng(), begin)
    if (!speed.ok) throw Error(speed.error)
    expect(speed.account.buffTickets).toMatchObject({ counts: { rewardBoost: 0, autoSpeed2: 0 }, rewardUntil: until })
    const loaded = JSON.parse(JSON.stringify(speed.account)) as typeof speed.account
    const roundSpeed = autoBuffSpeed(loaded.buffTickets, until - 2000)
    expect(roundSpeed).toBe(2)
    expect(autoBuffSpeed(loaded.buffTickets, until)).toBe(1)
  })

  it('같은 효과 사용 중에는 추가 티켓을 소모하지 않고, 상자별 확률이 정확함', () => {
    const acc = { ...newAccount(), buffTickets: { auto: { speed: 2 as const, until }, counts: { autoSpeed4: 2 } } }
    const action = { type: 'useBuffTicket', kind: 'autoSpeed4' } as const
    expect(applyBarracks(cfg, acc, action, rng(), until - 1).ok).toBe(false)
    const next = applyBarracks(cfg, acc, action, rng(), until)
    expect(next.ok && next.account.buffTickets?.counts?.autoSpeed4).toBe(1)
    expect(next.ok && autoBuffSpeed(next.account.buffTickets, until)).toBe(4)
    for (const [box, rates] of [[GOLD_BOXES.b50k, [100, 200, 100]], [GOLD_BOXES.b100k, [300, 500, 300]]] as const) {
      expect(box.table.reduce((sum, [, bp]) => sum + bp, 0)).toBe(10_000)
      expect(['rewardBoost', 'autoSpeed2', 'autoSpeed4'].map(kind => box.table.find(([key]) => key === kind)?.[1])).toEqual(rates)
    }
  })

  it('클리어 시각에 유효한 경우만 골드와 드랍 티켓의 수량을 두 배로 저장', () => {
    const stage = stageDef(10)
    const map = parseMap(MAP_DEFS.find(m => m.id === stage.mapId)!)
    const units: UnitInstance[] = Array.from({ length: 10 }, (_, i) => ({ id: `u${i}`, image: 'img1', atk: 30, range: 2, attackSpeed: 5, agility: 10, resist: 10, ability: null }))
    const acc = { ...newAccount(units), buffTickets: { rewardUntil: until } }
    const report = { stageNo: 10, placements: autoPlace(cfg, map, units), seed: 13 }
    const plain = judgeStage(cfg, acc, report, rng(), true, until)
    const buffed = judgeStage(cfg, acc, report, rng(), true, until - 1)
    if (!plain.ok || !buffed.ok) throw Error('탄 판정 실패')
    expect(plain.value.cleared).toBe(true)
    const ticket = plain.value.reward.ticket
    if (!ticket) throw Error('보스 첫 클리어 티켓 누락')
    expect(buffed.value.reward).toMatchObject({ gold: plain.value.reward.gold * 2, ticket, ticketCount: 2 })
    expect(buffed.account.tickets[ticket]).toBe(plain.account.tickets[ticket] + 1)
  })
})
