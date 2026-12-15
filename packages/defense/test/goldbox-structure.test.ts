import { describe, expect, it } from 'vitest'
import {
  applyBarracks,
  createRngState,
  createWave,
  DEFAULT_CONFIG,
  GOLD_BOX_PRICE,
  GOLD_BOX_TABLE,
  judgeStage,
  MAP_DEFS,
  newAccount,
  parseMap,
  promoteUnit,
  Rng,
  smartPlace,
  stageDef,
  validatePlacements,
  type Account,
  type UnitInstance,
} from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const rng = (s: string) => new Rng(createRngState(s))

describe('황금 상자 · 구조물 (2026-12-15)', () => {
  it('확률 합 100% · 10만 골드 · 막사가 꽉 차면 못 엶 · 결과대로 계정이 바뀜', () => {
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
      expect(acc.gold).toBe(before.gold - GOLD_BOX_PRICE)
      if (r.value.unit) {
        expect(acc.units.length).toBe(before.units.length + 1)
        acc = { ...acc, units: before.units }
      }
      if (r.value.structure) {
        expect(acc.structures!.length).toBe((before.structures ?? []).length + 1)
        expect(r.value.structure.letter).toMatch(/^[A-Z]$/)
        expect(r.value.structure.id.startsWith('st')).toBe(true)
      }
    }
    expect(seen.structure).toBeGreaterThan(5)
    expect(seen.rainbow).toBeGreaterThan(80)
    expect(seen.ticketSet).toBeGreaterThan(150)
    expect(new Set(acc.structures!.map((s) => s.id)).size).toBe(acc.structures!.length)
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
})
