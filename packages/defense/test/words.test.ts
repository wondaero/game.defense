import { describe, expect, it } from 'vitest'
import {
  activeWords,
  applyBarracks,
  createRngState,
  createWave,
  DEFAULT_CONFIG,
  deployedWords,
  LETTER_RANGES,
  LETTER_SWAP_COST,
  letterMaterialTier,
  MAP_DEFS,
  migrateAccount,
  missingLetters,
  newAccount,
  parseMap,
  promoteUnit,
  rollRoster,
  Rng,
  runWave,
  smartPlace,
  stageDef,
  stepWave,
  unitLetter,
  type UnitInstance,
} from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const rng = (s = 'words') => new Rng(createRngState(s))
const sup = (id: string, letter: string): UnitInstance => ({ ...promoteUnit(cfg, rng(id), 'supreme', id), ability: null, letter })

describe('사령관 알파벳 · 단어 (2026-12-11)', () => {
  it('철자가 모두 있으면 켜짐 · 단어 안 같은 글자는 사령관 2명 · 단어끼리는 글자 같이 씀', () => {
    expect(activeWords([...'CRITCAL'])).toEqual([])
    expect(activeWords([...'CRITICAL'])).toEqual(['CRITICAL'])
    expect(activeWords([...'SLOWEA'])).toEqual(['SLOW', 'SEAL'])
    expect(activeWords([...'SPLAH'])).toEqual([])
    expect(activeWords([...'SSPLAHOWE'])).toEqual(['SPLASH', 'SLOW', 'SEAL'])
    expect(activeWords([...'CLEAN'])).toEqual(['CLEAN'])
    expect(missingLetters('SPLASH', [...'SPLAH'])).toEqual(['S'])
  })

  it('사령관만 글자가 셈 (총사령관 · 다른 병사에 글자가 있어도 무시)', () => {
    const leg = { ...promoteUnit(cfg, rng(), 'legend', 'L'), letter: 'S' }
    const plain = { ...rollRoster(cfg, createRngState('p')).units[0]!, letter: 'S' }
    expect(deployedWords([sup('a', 'L'), sup('b', 'O'), sup('c', 'W'), leg, plain])).toEqual([])
    expect(deployedWords([sup('a', 'L'), sup('b', 'O'), sup('c', 'W'), sup('d', 'S')])).toEqual(['SLOW'])
    expect(unitLetter(leg)).toBe(null)
  })

  it('새 사령관(승급 · 분해 · 무지개)은 글자가 있고, 총사령관이 되면 없어짐', () => {
    const s = promoteUnit(cfg, rng(), 'supreme', 'x')
    expect(unitLetter(s)).toMatch(/^[A-Z]$/)
    expect(promoteUnit(cfg, rng(), 'legend', 'y').letter).toBeUndefined()
    // 26자가 고루 나옴
    const r = rng('spread')
    const seen = new Set(Array.from({ length: 2000 }, (_, i) => promoteUnit(cfg, r, 'supreme', `s${i}`).letter))
    expect(seen.size).toBe(26)
  })

  it('옛 계정: 글자 없는 사령관에 한 번 글자를 줌 (몇 번 불러도 같음)', () => {
    const old = { ...promoteUnit(cfg, rng(), 'supreme', 'u7') }
    delete old.letter
    const acc = migrateAccount(newAccount([old]))
    const l = acc.units[0]!.letter
    expect(l).toMatch(/^[A-Z]$/)
    expect(migrateAccount(newAccount([old])).units[0]!.letter).toBe(l)
    const again = migrateAccount(acc)
    expect(again).toBe(acc)
  })

  it('글자 바꾸기: 같은 색 20명 → 그 색 구간 글자 (지금 글자와 다름) · 섞인 20명 → A~Z 전체 · 재료는 사라짐', () => {
    const s = sup('S1', 'A')
    const pool = rollRoster({ ...cfg, rosterSize: 400 }, createRngState('mat')).units.map((u, i) => ({ ...u, id: `m${i}` }))
    const whites = pool.filter((u) => letterMaterialTier(cfg, u) === 1).slice(0, LETTER_SWAP_COST)
    const yellow = pool.find((u) => letterMaterialTier(cfg, u) === 2)!
    expect(whites).toHaveLength(20)
    const acc = { ...newAccount([s, ...whites, yellow]), barracksExpanded: true }
    for (let i = 0; i < 30; i++) {
      const r = applyBarracks(cfg, acc, { type: 'swapLetter', unitId: s.id, materialIds: whites.map((u) => u.id) }, rng(`sw${i}`))
      if (!r.ok) throw new Error(r.error)
      const l = r.account.units.find((u) => u.id === s.id)!.letter!
      expect(LETTER_RANGES[1]).toContain(l)
      expect(l).not.toBe('A')
      expect(r.account.units).toHaveLength(2)
    }
    // 색이 섞인 20명 → A~Z 전체 (지금 글자 A 빼고, 2026-12-16 사용자)
    const mixed = [...whites.slice(0, 19), yellow].map((u) => u.id)
    const seen = new Set<string>()
    for (let i = 0; i < 300; i++) {
      const r = applyBarracks(cfg, acc, { type: 'swapLetter', unitId: s.id, materialIds: mixed }, rng(`mx${i}`))
      if (!r.ok) throw new Error(r.error)
      seen.add(r.account.units.find((u) => u.id === s.id)!.letter!)
    }
    expect(seen.has('A')).toBe(false)
    expect([...seen].some((l) => !LETTER_RANGES[1].includes(l) && !LETTER_RANGES[2].includes(l))).toBe(true)
    expect(seen.size).toBeGreaterThan(20)
    // 수 모자람 · 사령관 아님 · 무지개 재료는 거절
    expect(applyBarracks(cfg, acc, { type: 'swapLetter', unitId: s.id, materialIds: whites.slice(0, 19).map((u) => u.id) }, rng()).ok).toBe(false)
    expect(applyBarracks(cfg, acc, { type: 'swapLetter', unitId: whites[0]!.id, materialIds: whites.slice(1).map((u) => u.id) }, rng()).ok).toBe(false)
  })

  it('단어 없는 판은 난수를 더 안 씀 (글자가 있어도 단어가 안 되면 예전과 결과가 같음)', () => {
    const st = stageDef(60)
    const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
    const withL = [sup('a', 'Q'), sup('b', 'Z'), sup('c', 'X')]
    const noL = withL.map((u) => ({ ...u, letter: undefined }))
    const p = smartPlace(cfg, map, withL)
    const a = runWave(createWave(cfg, map, st, withL, p, cfg.startLives, 5))
    const b = runWave(createWave(cfg, map, st, noL, p, cfg.startLives, 5))
    expect(a).toEqual(b)
  })

  it('전투: 명중했을 때만 발동 · CRITICAL 은 치명 피해 · SLOW 는 감속 · SEAL 이 터진 평타엔 슬라임 기술 판정 없음', () => {
    const counts: Record<string, number> = {}
    for (const [stageNo, letters] of [
      [60, 'CRITICALSE'],
      [90, 'SSPLAHOWE'],
      [120, 'CLEANSOW'],
      [140, 'COPYSEAL'],
    ] as const) {
      const st = stageDef(stageNo)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const units = [...letters].map((l, i) => sup(`w${i}`, l))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 3)
      expect(sim.words.length).toBeGreaterThan(0)
      while (!sim.done && sim.tick < cfg.tickRate * 200) {
        stepWave(sim)
        for (const e of sim.events) {
          if (e.type !== 'word') continue
          counts[e.word] = (counts[e.word] ?? 0) + 1
          // 빗나간 평타에는 안 붙음
          expect(sim.events.some((x) => x.type === 'miss' && x.unitId === e.unitId && x.monsterId === e.monsterId && !sim.events.some((h) => h.type === 'hit' && h.unitId === e.unitId && h.monsterId === e.monsterId))).toBe(false)
          if (e.word === 'SEAL') expect(sim.events.some((x) => x.type === 'mresist' && x.unitId === e.unitId && x.monsterId === e.monsterId)).toBe(false)
          if (e.word === 'SLOW') {
            const m = sim.monsters.find((x) => x.id === e.monsterId)
            // 같은 평타에서 슬라임 정화 · 무적이면 풀릴 수 있음
            const cleared = sim.events.some((x) => x.type === 'mskill' && (x.kind === 'selfCleanse' || x.kind === 'cleanse' || x.kind === 'invincible'))
            if (m && !cleared && sim.tick >= m.invincibleUntil) expect(m.chillUntil).toBeGreaterThan(sim.tick - 1)
          }
          if (e.word === 'CLEAN') expect(e.unitIds?.length).toBeGreaterThan(0)
          if (e.word === 'COPY') {
            // 회피 복사: 그 병사 명중률에 슬라임 회피가 3초 동안 더해짐
            const u = sim.units.find((x) => x.inst.id === e.unitId)!
            expect(u.agiCopyUntil).toBeGreaterThan(sim.tick)
            expect(u.agiCopy).toBeGreaterThan(0)
          }
        }
      }
    }
    for (const w of ['CRITICAL', 'SEAL', 'SPLASH', 'SLOW', 'COPY']) expect(counts[w] ?? 0).toBeGreaterThan(0)
  })
  it('CANCEL: 맞은 슬라임 버프(무적·흡수·거대화·질주·사이렌·단단해지기·민첩 빼앗기·바나나·미끼)를 모두 끝냄 · 지운 게 있을 때만 표시', () => {
    let n = 0
    for (let stageNo = 100; stageNo <= 200 && n < 5; stageNo += 4) {
      const st = stageDef(stageNo)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const units = [...'CANCELQXZJ'].map((l, i) => sup(`c${i}`, l))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 2)
      expect(sim.words).toContain('CANCEL')
      while (!sim.done && sim.tick < cfg.tickRate * 200) {
        stepWave(sim)
        for (const e of sim.events) {
          if (e.type !== 'word' || e.word !== 'CANCEL') continue
          // 같은 틱에 그 슬라임이 다시 기술을 쓰면 새로 걸릴 수 있음
          if (sim.events.some((x) => x.type === 'mskill' && x.monsterId === e.monsterId)) continue
          const m = sim.monsters.find((x) => x.id === e.monsterId)
          if (!m) continue
          n++
          const t = sim.tick
          expect(t < m.invincibleUntil || t < m.absorbUntil || t < m.hasteUntil || t < m.sirenUntil || t < m.armorUpUntil || t < m.stolenUntil || t < m.giantUntil).toBe(false)
          expect(m.bananaLeft).toBe(0)
          expect(sim.decoyId).not.toBe(m.id)
          if (m.giantBaseMax) expect(m.maxHp).toBeLessThanOrEqual(m.giantBaseMax)
        }
      }
    }
    expect(n).toBeGreaterThan(0)
  })
  it('THRU: 관통 레이저 — 지나가는 칸의 다른 슬라임에 공격력 50% − 방어력 (2026-12-15)', () => {
    expect(activeWords([...'THRU'])).toEqual(['THRU'])
    let procs = 0
    let extra = 0
    for (let stageNo = 100; stageNo <= 160; stageNo += 4) {
      const st = stageDef(stageNo)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const units = [...'THRUQXZJVK'].map((l, i) => sup(`t${i}`, l))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 3)
      expect(sim.words).toEqual(['THRU'])
      while (!sim.done && sim.tick < cfg.tickRate * 200) {
        stepWave(sim)
        for (const e of sim.events) {
          if (e.type !== 'word' || e.word !== 'THRU') continue
          procs++
          // 같은 병사가 같은 틱에 다른 슬라임을 덤으로 맞힘 (splash 표시)
          for (const x of sim.events) if (x.type === 'hit' && x.unitId === e.unitId && x.splash && x.monsterId !== e.monsterId) extra++
        }
      }
    }
    expect(procs).toBeGreaterThan(0)
    expect(extra).toBeGreaterThan(0)
  })
})
