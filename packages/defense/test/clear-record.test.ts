import { expect, it } from 'vitest'
import { clearRecord, DEFAULT_CONFIG as cfg, type UnitInstance } from '../src/index.ts'

const u = (id: string, x: Partial<UnitInstance> = {}): UnitInstance => ({ id, image: 'img1', atk: 10, range: 1, attackSpeed: 1, agility: 5, resist: 1, ability: null, ...x })
const max = { atk: cfg.atk.max, range: cfg.range.max, attackSpeed: cfg.attackSpeed.max, agility: cfg.agility.max, resist: cfg.resist.max }
const at = { x: 0, y: 0 }

it('깬 덱 기록: 출전한 병사 중 가장 좋은 한 명 · 인원 · 등급별 수', () => {
  const units = [u('u1'), u('u2', max), u('u3', { rank: 'supreme' }), u('u4', { rank: 'legend', commanderLevel: 5 }), u('u5', { rank: 'legend', commanderLevel: 9 })]
  expect(clearRecord(cfg, units, { u1: at })).toMatchObject({ grade: 1, level: 0, count: 1, letters: false, deck: { 1: 1 }, unit: { id: 'u1' } })
  expect(clearRecord(cfg, units, { u1: at, u2: at, st1: at })).toMatchObject({ grade: 7, count: 2, letters: true, deck: { 1: 1, 7: 1 }, unit: { id: 'u2' } })
  expect(clearRecord(cfg, units, { u3: at, u2: at })?.unit.id).toBe('u3')
  expect(clearRecord(cfg, units, { u3: at, u4: at, u5: at })).toMatchObject({ grade: 9, level: 9, unit: { id: 'u5' } })
  expect(clearRecord(cfg, units, {})).toBeNull()
})
