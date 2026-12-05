import { describe, expect, it } from 'vitest'
import { pierceLine, type GameMap } from '../src/index.ts'

/**
 * 관통 줄 (spec 17, 2026-12-02: 레이저가 지나가는 칸 전부)
 *   ㅁㅁㅁㅁㅇㅅ      ㅁ = 길, ㅇ = 맞은 슬라임, ㅅ = 캐릭
 *   ㅁ         ㅁ
 *   ㅁㅁㅁㅁㅁ
 */
const path = [
  ...[0, 1, 2, 3, 4].map((x) => ({ x, y: 0 })),
  { x: 0, y: 1 },
  ...[0, 1, 2, 3, 4].map((x) => ({ x, y: 2 })),
  { x: 5, y: 1 },
]
const map = { width: 6, height: 3, path, tiles: [] } as unknown as GameMap

const key = (cs: { x: number; y: number }[]) => cs.map((c) => `${c.x},${c.y}`).sort()
describe('관통 줄', () => {
  it('가로로 쏘면 그 줄의 길 칸 전부 (내 쪽 · 판 끝까지)', () => {
    expect(key(pierceLine(map, { x: 5, y: 0 }, { x: 4, y: 0 }))).toEqual(key([0, 1, 2, 3, 4].map((x) => ({ x, y: 0 }))))
  })
  it('세로로 쏘면 그 세로줄 전부 — 풀밭 너머 다른 길도', () => {
    // (2,0) 을 위에서 때리면 (2,1) 은 풀밭이지만 레이저는 지나가서 (2,2) 도 맞음
    expect(key(pierceLine(map, { x: 2, y: -1 }, { x: 2, y: 0 }))).toEqual(key([{ x: 2, y: 0 }, { x: 2, y: 2 }]))
    expect(key(pierceLine(map, { x: 0, y: -1 }, { x: 0, y: 0 }))).toEqual(key([0, 1, 2].map((y) => ({ x: 0, y }))))
  })
  it('대각선이면 그 대각선 위의 길 칸', () => {
    // (5,1) → (4,0) 방향 (-1,-1): 이 대각선 위 길 칸은 (4,0) · (5,1)
    expect(key(pierceLine(map, { x: 5, y: 1 }, { x: 4, y: 0 }))).toEqual(key([{ x: 4, y: 0 }, { x: 5, y: 1 }]))
  })
  it('비스듬하면 직선에서 반 칸 안의 칸만', () => {
    // (6,1) → (4,0) 방향 (-2,-1): 맞힌 칸은 늘 들어감
    expect(key(pierceLine(map, { x: 6, y: 1 }, { x: 4, y: 0 }))).toContain('4,0')
  })
})

import { makeConfig, MAP_DEFS, parseMap, rollRoster, createRngState, smartPlace, pathCorners, statScore, deployCount } from '../src/index.ts'
describe('스마트 배치', () => {
  const cfg = makeConfig()
  const map = parseMap(MAP_DEFS[0]!)
  const roster = rollRoster(cfg, createRngState('스마트')).units
  it('능력치 점수 높은 10명 · 겹치지 않음 · 같은 입력이면 같은 결과', () => {
    const p = smartPlace(cfg, map, roster)
    const ids = Object.keys(p)
    // 깍두기가 섞이면 한 명 더 (출전 인원으로 셈)
    expect(deployCount(roster, ids)).toBe(cfg.maxDeploy)
    expect(new Set(Object.values(p).map((c) => `${c!.x},${c!.y}`)).size).toBe(ids.length)
    const top = [...roster].sort((a, b) => statScore(cfg, { ...b, ability: null }) - statScore(cfg, { ...a, ability: null }))[0]!
    expect(ids).toContain(top.id)
    expect(smartPlace(cfg, map, roster)).toEqual(p)
    expect(pathCorners(map).length).toBeGreaterThan(0)
  })
  it('이미 놓은 캐릭은 그대로, 빈 자리만', () => {
    const first = smartPlace(cfg, map, roster)
    const [id, cell] = Object.entries(first)[0]!
    const p = smartPlace(cfg, map, roster, { [id]: cell! })
    expect(p[id]).toEqual(cell)
    expect(deployCount(roster, Object.keys(p))).toBe(cfg.maxDeploy)
  })
})
