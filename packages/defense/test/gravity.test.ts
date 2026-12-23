import { describe, expect, it } from 'vitest'
import {
  createRngState, createWave, DEFAULT_CONFIG, GRAVITY_LIMIT, MAP_DEFS, moraleMulBpOf, parseMap, pow10n, rollRoster,
  runWave, smartPlace, stageDef, statScore, type StageDef, type UnitInstance,
} from '../src/index.ts'

// 중력 (2026-12-18 사용자): 숫자 상한 없이, 판 계산에서만 양쪽을 같은 10^중력 으로 나눔 — 난이도는 그대로여야 함
const cfg = DEFAULT_CONFIG
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const pool: UnitInstance[] = []
for (let s = 1; pool.length < 30 && s < 5000; s++) {
  for (const u of rollRoster(cfg, createRngState('grav-' + s)).units) if (statScore(cfg, u) >= 85 && pool.length < 30) pool.push({ ...u, id: 'p' + pool.length })
}
/** 탄의 슬라임 값을 G 만큼 더 나눈 탄 (중력을 억지로 켬) */
const force = (st: StageDef, G: number): StageDef => {
  const d = pow10n(G)
  const sc = (v: number) => Number(BigInt(v) / d)
  const monsters: StageDef['monsters'] = {}
  for (const [k, m] of Object.entries(st.monsters)) monsters[k as keyof StageDef['monsters']] = { ...m!, hp: Math.max(1, sc(m!.hp)), armor: sc(m!.armor), agility: sc(m!.agility), armorUpAmount: sc(m!.armorUpAmount) }
  return { ...st, monsters, gravity: (st.gravity ?? 0) + G, skillPower: sc(st.skillPower!) }
}

describe('중력', () => {
  // 2026-12-19 지뢰 추가 뒤 calibrate 로 80~100탄 체력이 조금 올라 881 → 880탄으로 한 탄 당겨짐
  // 2026-12-23 새 기술 뒤 calibrate 로 100탄 체력이 조금 내려가 882탄까지
  it('882탄까지는 중력 0 (예전 값 그대로), 그 뒤는 가장 큰 슬라임 값이 1000억 이하가 되게', () => {
    expect(stageDef(882).gravity).toBe(0)
    for (const n of [883, 1000, 3000, 10_000]) {
      const st = stageDef(n)
      expect(st.gravity).toBeGreaterThan(0)
      const max = Math.max(...Object.values(st.monsters).flatMap((m) => [m!.hp, m!.armor, m!.agility]))
      expect(BigInt(max)).toBeLessThanOrEqual(GRAVITY_LIMIT)
      // 유효 숫자 9자리 이상 남음
      expect(max).toBeGreaterThan(1e9)
    }
    // 1만 탄: 실제 체력 ≈ 10^108 — 상한 없이 이어짐
    expect(stageDef(10_000).gravity).toBeGreaterThan(90)
  })

  it('사기 충전 배수 상한 없음 (200렙도 199렙보다 큼)', () => {
    expect(moraleMulBpOf({ rank: 'legend', commanderLevel: 200 })).toBeGreaterThan(moraleMulBpOf({ rank: 'legend', commanderLevel: 199 }) * 1.29)
  })

  it('중력을 억지로 켜도 판 결과가 같음 (무한 600~760탄)', () => {
    let same = 0
    let total = 0
    let cleared = 0
    for (let n = 600; n <= 760; n += 40) {
      const st = stageDef(n)
      const map = maps[st.mapId]!
      for (let d = 0; d < 3; d++) {
        for (const lv of [50, 70, 90]) {
          const deck: UnitInstance[] = [{ ...pool[d * 10]!, id: 'leg', rank: 'legend', commanderLevel: lv }, ...pool.slice(d * 10 + 1, d * 10 + 10)]
          const p = smartPlace(cfg, map, deck)
          const seed = n * 31 + d * 7 + lv
          const a = runWave(createWave(cfg, map, st, deck, p, cfg.startLives, seed))
          const b = runWave(createWave(cfg, map, force(st, 1), deck, p, cfg.startLives, seed))
          total++
          if (a.cleared) cleared++
          if (JSON.stringify(a) === JSON.stringify(b)) same++
        }
      }
    }
    expect(cleared).toBeGreaterThan(0)
    expect(cleared).toBeLessThan(total)
    expect(same).toBe(total)
  })

  it('병사가 슬라임보다 아주 세면 중력을 더 올려 숫자가 넘치지 않음', () => {
    const st = stageDef(200)
    const map = maps[st.mapId]!
    const deck: UnitInstance[] = [{ ...pool[0]!, id: 'leg', rank: 'legend', commanderLevel: 3000 }, ...pool.slice(1, 10)]
    const sim = createWave(cfg, map, st, deck, smartPlace(cfg, map, deck), cfg.startLives, 1)
    expect(sim.gravity).toBeGreaterThan(0)
    const r = runWave(sim)
    expect(r.cleared).toBe(true)
    expect(r.leaked).toBe(0)
  })
})
