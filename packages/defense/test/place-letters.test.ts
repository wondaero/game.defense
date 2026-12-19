import { describe, expect, it } from 'vitest'
import { activeWords, MAP_DEFS, parseMap, placeLetters, type Placements } from '../src/index.ts'

const map = parseMap(MAP_DEFS[0]!)
const st = (s: string) => s.split('').map((letter, i) => ({ id: `st${i + 1}`, letter }))
const lettersOf = (p: Placements, c: { id: string; letter: string }[]) => c.filter((x) => p[x.id]).map((x) => x.letter)

describe('자동 배치 알파벳 (2026-12-18)', () => {
  it('완성에 쓰이는 글자만 놓고 쓸모없는 글자 · 남는 같은 글자는 안 놓음', () => {
    const c = st('SLOWBDGSS')
    const p = placeLetters(map, {}, [], c)
    expect(lettersOf(p, c).sort()).toEqual(['L', 'O', 'S', 'W'])
  })
  it('사령관 글자와 합쳐 단어를 만들고, 사령관이 가진 글자는 다시 놓지 않음', () => {
    const c = st('SEALCN')
    const p = placeLetters(map, {}, ['A', 'L'], c)
    const placed = lettersOf(p, c)
    expect(activeWords(['A', 'L', ...placed]).sort()).toEqual(['CLEAN', 'SEAL'])
    expect(placed.sort()).toEqual(['C', 'E', 'N', 'S'])
  })
  it('단어끼리 글자를 같이 씀 (CLEAN + CANCEL)', () => {
    const c = st('CCLEANAN')
    const placed = lettersOf(placeLetters(map, {}, [], c), c)
    expect(activeWords(placed).sort()).toEqual(['CANCEL', 'CLEAN'])
    expect(placed.length).toBe(6)
  })
  it('병사 칸 · 이미 쓴 칸에는 안 놓고 칸이 모자라면 그 안에서', () => {
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const existing: Placements = {}
    slots.slice(0, slots.length - 4).forEach((c, i) => (existing[`u${i}`] = c))
    const c = st('SLOWCOPY')
    const p = placeLetters(map, existing, [], c)
    const placed = lettersOf(p, c)
    expect(placed.length).toBe(4)
    expect(activeWords(placed).length).toBe(1)
    const cells = Object.values(p).map((q) => `${q!.x},${q!.y}`)
    expect(new Set(cells).size).toBe(cells.length)
  })
  it('완성되는 단어가 없으면 아무것도 안 놓음', () => {
    const c = st('SLOBDG')
    expect(placeLetters(map, {}, [], c)).toEqual({})
  })
})
