import { describe, expect, it } from 'vitest'
import { activeWords, applyBarracks, createRngState, makeConfig, MAP_DEFS, newAccount, parseMap, placedStructureLetters, placeLetters, Rng, structureLetters, type Account } from '../src/index.ts'

const cfg = makeConfig()
const rng = (s: string) => new Rng(createRngState(s))
const acc = (letters: string[]): Account => ({ ...newAccount([]), structures: letters.map((letter, i) => ({ id: `st${i + 1}`, letter })), nextStructureId: letters.length + 1 })
const bind = (a: Account, ids: string[], seed = 'b') => applyBarracks(cfg, a, { type: 'bindStructures', ids }, rng(seed))

describe('글자 묶기 (2026-12-23)', () => {
  it('2명 50% · 3명 25%, 성공하면 알파벳순 1명 · 실패하면 모두 사라짐', () => {
    const base = acc(['W', 'S', 'L', 'O'])
    for (const [ids, word, pct] of [[['st1', 'st2'], 'SW', 50], [['st1', 'st2', 'st3'], 'LSW', 25]] as const) {
      let win = 0
      for (let i = 0; i < 4000; i++) {
        const r = bind(base, [...ids], `s${i}`)
        if (!r.ok || r.value.type !== 'structuresBound') throw new Error('fail')
        const left = r.account.structures!
        expect(ids.some((id) => left.some((x) => x.id === id))).toBe(false)
        if (r.value.structure) {
          win++
          expect(r.value.structure).toEqual({ id: 'st5', letter: word })
          expect(left.length).toBe(4 - ids.length + 1)
        } else expect(left.length).toBe(4 - ids.length)
      }
      expect(Math.abs(win / 40 - pct)).toBeLessThan(3)
    }
  })
  it('1명 · 4명 · 같은 병사 · 없는 병사 · 묶은 병사는 못 묶음', () => {
    const base = acc(['A', 'B', 'C', 'D', 'LO', 'E', 'F'])
    for (const ids of [['st1'], ['st1', 'st2', 'st3', 'st4'], ['st1', 'st1'], ['st1', 'st99'], ['st1', 'st5']]) expect(bind(base, ids).ok).toBe(false)
    expect(applyBarracks(cfg, base, { type: 'mergeStructures', ids: ['st1', 'st2', 'st3', 'st4', 'st5'] }, rng('m')).ok).toBe(false)
    expect(applyBarracks(cfg, base, { type: 'rerollStructure', structureId: 'st5', materialIds: [] }, rng('r')).ok).toBe(false)
  })
  it('묶은 글자도 단어를 켜고, 자동 배치는 칸이 적게 드는 묶은 병사를 먼저', () => {
    const map = parseMap(MAP_DEFS[0]!)
    const own = ['S', 'L', 'O', 'W', 'LOS', 'QZ'].map((letter, i) => ({ id: `st${i + 1}`, letter }))
    expect(structureLetters([own[4]!])).toEqual(['L', 'O', 'S'])
    const p = placeLetters(map, {}, [], own)
    expect(Object.keys(p).sort()).toEqual(['st4', 'st5'])
    expect(activeWords(placedStructureLetters(own, p))).toEqual(['SLOW'])
  })
})
