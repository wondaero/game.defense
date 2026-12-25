import { describe, expect, it } from 'vitest'
import {
  spareLetters,
  WORDS,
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
  topAbilityOf,
  unitStatsNow,
  wordsNow,
  MONSTER_ABILITIES,
  unitLetter,
  type UnitInstance,
} from '../src/index.ts'

const cfg = DEFAULT_CONFIG
const rng = (s = 'words') => new Rng(createRngState(s))
const sup = (id: string, letter: string): UnitInstance => ({ ...promoteUnit(cfg, rng(id), 'supreme', id), ability: null, letter })

describe('안 쓰는 글자 · 넘치는 글자 (2026-12-25)', () => {
  it('한 단어가 쓰는 최대 개수를 넘는 만큼만 넘침, 단어에 없는 글자는 따로', () => {
    expect(spareLetters([...'XQOJXO'])).toEqual({ unused: [['J', 1], ['Q', 1]], extra: [['X', 1]] })
    expect(spareLetters([...'OOO'])).toEqual({ unused: [], extra: [['O', 1]] })
    expect(spareLetters([...'KKKKJJ'])).toEqual({ unused: [['J', 2]], extra: [['K', 1]] })
    expect(spareLetters([])).toEqual({ unused: [], extra: [] })
    // 단어를 모두 켜는 데 드는 만큼은 하나도 안 넘침
    for (const w of WORDS) expect(spareLetters([...w])).toEqual({ unused: [], extra: [] })
  })
})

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
  it('COOLTIME: 때린 병사 둘레 3×3(자기 포함) 남은 쿨타임 반으로 · 2번 슬롯도 (2026-12-20)', () => {
    expect(activeWords([...'COOLTIME'])).toEqual(['COOLTIME'])
    expect(activeWords([...'COLTIME'])).toEqual([])
    const full = cfg.tickRate * 1000
    let events = 0
    for (let stageNo = 60; stageNo <= 100; stageNo += 8) {
      const st = stageDef(stageNo)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      // 슬라임 기술은 빼고 (더 날려 보내기 등으로 자리가 바뀌면 3×3 확인이 어긋남)
      for (const m of Object.values(st.monsters)) if (m) m.abilities = []
      // 발동 0% 자장가를 1·2번 슬롯에 두고 쿨타임을 손으로 채움 → 쿨타임은 줄기만 함
      const off = { ...topAbilityOf('lullaby'), chanceBp: 0 } as UnitInstance['ability']
      const units = [...'COOLTIMEXZ'].map((l, i) => ({ ...sup(`c${i}`, l), ability: off, ability2: off }))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 5)
      expect(sim.words).toEqual(['COOLTIME'])
      for (const x of sim.units) {
        x.abilityReadyAt = full
        x.ability2ReadyAt = full
      }
      while (!sim.done && sim.tick < cfg.tickRate * 200) {
        const before = new Map(sim.units.map((x) => [x.inst.id, [x.abilityReadyAt - sim.tick - 1, x.ability2ReadyAt - sim.tick - 1] as const]))
        stepWave(sim)
        const cut = new Set<string>()
        for (const e of sim.events) {
          if (e.type !== 'word' || e.word !== 'COOLTIME') continue
          events++
          const hitter = sim.units.find((x) => x.inst.id === e.unitId)!
          expect(e.unitIds!.length).toBeGreaterThan(0)
          for (const id of e.unitIds!) {
            cut.add(id)
            const x = sim.units.find((y) => y.inst.id === id)!
            expect(Math.max(Math.abs(x.cell.x - hitter.cell.x), Math.abs(x.cell.y - hitter.cell.y))).toBeLessThanOrEqual(1)
          }
        }
        for (const x of sim.units) {
          const [b1, b2] = before.get(x.inst.id)!
          const r1 = x.abilityReadyAt - sim.tick
          const r2 = x.ability2ReadyAt - sim.tick
          if (cut.has(x.inst.id)) {
            // 1·2번 슬롯 모두 반 이하로
            if (b1 > 1) expect(r1).toBeLessThanOrEqual(Math.ceil(b1 / 2) + 1)
            if (b2 > 1) expect(r2).toBeLessThanOrEqual(Math.ceil(b2 / 2) + 1)
          } else if (b1 > 1) expect(r1).toBeGreaterThanOrEqual(b1 - 1)
        }
      }
    }
    expect(events).toBeGreaterThan(0)
  })
  it('BUFF: 때린 병사만 1초 모든 능력치 × 1.1 반올림 · 다시 걸리면 시간만 새로 (2026-12-20)', () => {
    expect(activeWords([...'BUFF'])).toEqual(['BUFF'])
    expect(activeWords([...'BUF'])).toEqual([])
    const rnd = (v: number) => Math.floor((v * 11_000 + 5000) / 10_000)
    let events = 0
    for (let stageNo = 60; stageNo <= 100; stageNo += 10) {
      const st = stageDef(stageNo)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st.mapId)!)
      const units = [...'BUFFXZQJVK'].map((l, i) => sup(`b${i}`, l))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 9)
      expect(sim.words).toEqual(['BUFF'])
      while (!sim.done && sim.tick < cfg.tickRate * 200) {
        stepWave(sim)
        const buffed = new Set(sim.events.flatMap((e) => (e.type === 'word' && e.word === 'BUFF' ? [e.unitId] : [])))
        events += buffed.size
        for (const x of sim.units) if (buffed.has(x.inst.id)) expect(x.wordBuffUntil).toBe(sim.tick - 1 + cfg.tickRate) // 이벤트는 틱이 넘어가기 전
      }
      // 버프 중 능력치: 버프 없을 때 값 × 1.1 반올림
      const x = sim.units[0]!
      x.wordBuffUntil = 0
      const base = unitStatsNow(sim, x)
      x.wordBuffUntil = sim.tick + 10
      const up = unitStatsNow(sim, x)
      expect(up.atk).toBe(rnd(base.atk))
      expect(up.range).toBe(rnd(base.range))
      expect(up.agility).toBe(rnd(base.agility))
      expect(up.resist).toBe(rnd(base.resist))
      expect(up.attackSpeed).toBe(Math.max(base.attackSpeed, Math.min(sim.windowTicks, rnd(base.attackSpeed))))
    }
    expect(events).toBeGreaterThan(0)
  })
  it('슬라임 기술 글자 끄기: 때린 사령관 글자를 2초 끄면 그 글자가 든 단어가 꺼짐 · 글자 없는 병사엔 안 터짐 (2026-12-20)', () => {
    const def = MONSTER_ABILITIES.letterOff as { chanceBp: number }
    const saved = def.chanceBp
    def.chanceBp = 10_000
    try {
      const st0 = stageDef(60)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st0.mapId)!)
      const st = { ...st0, monsters: Object.fromEntries(Object.entries(st0.monsters).map(([k, m]) => [k, { ...m!, abilities: ['letterOff' as const] }])) as typeof st0.monsters }
      const units = [...'BUFFXZQJVK'].map((l, i) => sup(`lo${i}`, l))
      const sim = createWave(cfg, map, st, units, smartPlace(cfg, map, units), cfg.startLives, 4)
      expect(sim.words).toEqual(['BUFF'])
      let fired = 0
      let offSeen = false
      while (!sim.done && sim.tick < cfg.tickRate * 120) {
        stepWave(sim)
        for (const e of sim.events) {
          if (e.type !== 'mskill' || e.kind !== 'letterOff') continue
          fired++
          const u = sim.units.find((x) => x.inst.id === e.unitIds[0])!
          expect(u.letterOffUntil).toBe(sim.tick - 1 + cfg.tickRate * 2)
        }
        const offBuff = sim.units.some((x) => sim.tick < x.letterOffUntil && 'BUF'.includes(x.inst.letter ?? '-'))
        if (offBuff) {
          offSeen = true
          expect(wordsNow(sim)).toEqual([])
        } else expect(wordsNow(sim)).toEqual(['BUFF'])
      }
      expect(fired).toBeGreaterThan(0)
      expect(offSeen).toBe(true)
      // 글자 없는 병사(일반 병사)만 있으면 안 터짐
      const plain = rollRoster(cfg, createRngState('lo-plain')).units.slice(0, 6)
      const sim2 = createWave(cfg, map, st, plain, smartPlace(cfg, map, plain), cfg.startLives, 4)
      while (!sim2.done && sim2.tick < cfg.tickRate * 60) {
        stepWave(sim2)
        for (const e of sim2.events) expect(e.type === 'mskill' && e.kind === 'letterOff').toBe(false)
      }
    } finally {
      def.chanceBp = saved
    }
  })
  it('슬라임 기술 더 날려 보내기: 3×3 병사·알파벳이 빈칸으로, 겹치지 않음 (2026-12-20)', () => {
    const def = MONSTER_ABILITIES.bigScatter as { chanceBp: number; cooldownMs: number }
    const saved = [def.chanceBp, def.cooldownMs]
    def.chanceBp = 10_000
    def.cooldownMs = 0
    try {
      const st0 = stageDef(60)
      const map = parseMap(MAP_DEFS.find((m) => m.id === st0.mapId)!)
      const st = { ...st0, monsters: Object.fromEntries(Object.entries(st0.monsters).map(([k, m]) => [k, { ...m!, abilities: ['bigScatter' as const] }])) as typeof st0.monsters }
      const units = rollRoster(cfg, createRngState('bs')).units.slice(0, 10)
      const structures = [...'ABCDEF'].map((l, i) => ({ id: `st${i}`, letter: l }))
      // 알파벳은 빈 배치 칸에 직접 (자동 배치는 단어를 못 만드는 글자는 안 놓음)
      const p = { ...smartPlace(cfg, map, units) }
      const used = new Set(Object.values(p).map((c) => `${c!.x},${c!.y}`))
      const freeCells: { x: number; y: number }[] = []
      map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && !used.has(`${x},${y}`) && freeCells.push({ x, y })))
      structures.forEach((st, i) => (p[st.id] = freeCells[i]!))
      expect(Object.keys(p).length).toBe(16)
      const sim = createWave(cfg, map, st, units, p, cfg.startLives, 2, structures)
      let fired = 0
      while (!sim.done && sim.tick < cfg.tickRate * 120) {
        stepWave(sim)
        for (const e of sim.events) if (e.type === 'mskill' && e.kind === 'bigScatter') fired++
        const cells = [...sim.units.map((u) => u.cell), ...sim.structureCells].map((c) => `${c.x},${c.y}`)
        expect(new Set(cells).size).toBe(cells.length)
        for (const c of [...sim.units.map((u) => u.cell), ...sim.structureCells]) expect(map.tiles[c.y]![c.x]).toBe('slot')
      }
      expect(fired).toBeGreaterThan(0)
      // 알파벳이 날아가도 단어는 자리와 상관없음
      expect(sim.structureLetters.join('')).toBe('ABCDEF')
    } finally {
      ;[def.chanceBp, def.cooldownMs] = saved as [number, number]
    }
  })
})

describe('무한 1000탄부터 슬라임 기술 3개 (2026-12-21)', () => {
  it('1159탄까지 2개 · 1160탄부터 3개(3개째는 약한 기술), 그 전 탄은 그대로', async () => {
    const { stageDef, THIRD_SKILL_STAGE, STRONG_MONSTER_ABILITIES } = await import('../src/index.ts')
    expect(THIRD_SKILL_STAGE).toBe(1160)
    const counts = (n: number) => Object.entries(stageDef(n).monsters).filter(([id]) => id !== 'boss').map(([, m]) => m.abilities.filter((a) => a !== 'rescue').length)
    for (const n of [1150, 1159]) expect(Math.max(...counts(n))).toBe(2)
    for (const n of [1160, 1161, 1170, 1500]) {
      expect(counts(n).every((c) => c === 3)).toBe(true)
      for (const m of Object.values(stageDef(n).monsters)) {
        const strong = m.abilities.filter((a) => STRONG_MONSTER_ABILITIES.includes(a)).length
        expect(strong).toBeLessThanOrEqual(2)
      }
    }
  })
})
