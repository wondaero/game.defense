import { describe, expect, it } from 'vitest'
import { deployCount, makeConfig, MAP_DEFS, parseMap, pickDeploy, smartPlace, stageDef, validatePlacements, type Placements, type UnitInstance } from '../src/index.ts'

const cfg = makeConfig({})
const unit = (id: string, ghost = false): UnitInstance => ({ id, image: 'img1', atk: 20, range: 2, attackSpeed: 3, agility: 8, ability: ghost ? { kind: 'ghost', chanceBp: 0 } : null })

describe('spec 병사 24 깍두기 — 출전 인원에 안 셈 (2026-12-01)', () => {
  const plain = Array.from({ length: 12 }, (_, i) => unit(`p${i}`))
  const ghosts = [unit('g0', true), unit('g1', true)]
  const roster = [...plain, ...ghosts]

  it('깍두기 한 명만 인원에서 빠짐 (여럿이어도 한 명)', () => {
    expect(deployCount(roster, ['p0', 'p1'])).toBe(2)
    expect(deployCount(roster, ['p0', 'g0'])).toBe(1)
    expect(deployCount(roster, ['p0', 'g0', 'g1'])).toBe(2)
  })

  it('고르기: 10명 + 깍두기 한 명 덤, 두 번째 깍두기는 인원에 셈', () => {
    const picked = pickDeploy(cfg, [...plain.slice(0, 9), ...ghosts, ...plain.slice(9)])
    expect(picked.length).toBe(11)
    expect(deployCount(roster, picked.map((u) => u.id))).toBe(10)
  })

  it('판정: 10명 + 깍두기 = 통과, 11명(깍두기 없음) = 안 됨', () => {
    const map = parseMap(MAP_DEFS.find((m) => m.id === stageDef(1).mapId)!)
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const place = (ids: string[]): Placements => Object.fromEntries(ids.map((id, i) => [id, slots[i]!]))
    const ten = plain.slice(0, 10).map((u) => u.id)
    expect(validatePlacements(cfg, map, roster, place([...ten, 'g0']))).toBeNull()
    expect(validatePlacements(cfg, map, roster, place([...ten, 'p10']))).not.toBeNull()
    expect(validatePlacements(cfg, map, roster, place([...ten, 'g0', 'g1']))).not.toBeNull()
  })

  it('자동 배치: 깍두기가 있으면 11명까지', () => {
    const map = parseMap(MAP_DEFS.find((m) => m.id === stageDef(1).mapId)!)
    const p = smartPlace(cfg, map, roster)
    const ids = Object.keys(p)
    expect(deployCount(roster, ids)).toBeLessThanOrEqual(10)
    expect(ids.some((id) => id.startsWith('g'))).toBe(true)
  })
})
