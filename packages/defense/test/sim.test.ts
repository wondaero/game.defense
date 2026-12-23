// 엔진 tsconfig 는 node 타입을 안 쓰므로 테스트에서 쓰는 것만 선언
declare const process: { env: Record<string, string | undefined> }
declare const console: { log: (...a: unknown[]) => void }

import { describe, expect, it } from 'vitest'
import {
  BOSS_HP_BP,
  bossHpBp,
  CELL,
  createRngState,
  createWave,
  agilityChanceBp,
  stepWave,
  type Ability,
  inRange,
  makeConfig,
  MAP_DEFS,
  parseMap,
  positionAt,
  rollRoster,
  runWave,
  stageDef,
  orderedMapIds,
  type DefenseConfig,
  type GameMap,
  type Placements,
  type UnitInstance,
  unitStats,
  MONSTER_ABILITIES,
  MONSTER_ABILITY_KINDS,
  monsterAgility,
  unitStatsNow,
  type WaveSim,
  autoPlace,
  REFERENCE_MAX_STAGE,
  TOP_TARGET_STAGE,
  referenceDeck,
  referencePasses,
  starsFor,
  baseStats,
  statScore,
  type MonsterAbilityKind,
  STAGE_HP_BP,
  stageHpBp,
  stageDefWithHp,
  HP_GROWTH_AFTER_BP,
} from '../src/index.ts'

const unitStatsOf = (sim: WaveSim, speed: number) => unitStats(sim, unit(0, 1, 1, speed, 5)).attackSpeed

const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)])) as Record<string, GameMap>
const cfg = makeConfig()

/** 시험용 자동 배치 = 엔진의 autoPlace (탄 체력 보정에 쓰는 것과 같음) */
export const greedyPlacements = autoPlace

/** 1탄부터 차례로 깨서 어디까지 가나 (매 탄 목숨 새로) + 1~100탄 중 깨는 탄 수 */
function bestStage(roster: readonly UnitInstance[], max = 100): string {
  let first = -1
  let total = 0
  for (let n = 1; n <= max; n++) {
    const st = stageDef(n)
    const map = maps[st.mapId]!
    const r = runWave(createWave(cfg, map, st, roster, greedyPlacements(cfg, map, roster), cfg.startLives))
    if (r.cleared) total++
    else if (first < 0) first = n - 1
  }
  return `${first < 0 ? max : first}탄까지 연속 (1~${max}탄 중 ${total}개 깸)`
}

const unit = (i: number, atk: number, range: number, attackSpeed: number, agility: number): UnitInstance => ({
  id: `t${i}`,
  image: `img${(i % 8) + 1}`,
  atk,
  range,
  attackSpeed,
  agility,
  ability: null,
})

describe('맵', () => {
  it('알파벳 맵 26개 (엑셀에서 가져옴): 모두 7×9, 한 줄 길, 출전 10명을 세울 배치 칸', () => {
    expect(Object.keys(maps).join('')).toBe('abcdefghijklmnopqrstuvwxyz')
    for (const m of Object.values(maps)) {
      expect([m.width, m.height]).toEqual([7, 9])
      expect(m.path.length).toBeGreaterThanOrEqual(15)
      expect(m.tiles.flat().filter((t) => t === 'slot').length).toBeGreaterThanOrEqual(10)
    }
    expect(maps.e!.path.length).toBe(33)
    expect(maps.l!.path.length).toBe(15)
  })
  it('탄 → 맵: 쉬운 맵부터 난이도 순서(mapOrder)로 4탄씩, 104탄 뒤엔 처음부터 다시', () => {
    const ids = orderedMapIds()
    expect([...ids].sort().join('')).toBe('abcdefghijklmnopqrstuvwxyz')
    expect([1, 4, 5, 104, 105].map((n) => stageDef(n).mapId)).toEqual([ids[0], ids[0], ids[1], ids[25], ids[0]])
  })
  it('몬스터 좌표가 끊기지 않고 이어짐', () => {
    for (const m of Object.values(maps)) {
      let prev = positionAt(m, 0)
      for (let d = 10; d <= m.length; d += 10) {
        const p = positionAt(m, d)
        expect(Math.hypot(p.x - prev.x, p.y - prev.y)).toBeLessThan(0.0101 + 1e-9)
        prev = p
      }
      const mid = positionAt(m, 5 * CELL + CELL / 2)
      expect(mid).toEqual({ x: m.path[5]!.x + 0.5, y: m.path[5]!.y + 0.5 })
    }
  })
})

describe('탄', () => {
  it('같은 탄 번호면 같은 구성', () => {
    expect(stageDef(37)).toEqual(stageDef(37))
    expect(stageDef(150).stage).toBe(150) // 무한 구간
  })
  it('10탄마다 보스, 10탄부터 몬스터 능력', () => {
    expect(stageDef(10).isBoss).toBe(true)
    expect(stageDef(11).isBoss).toBe(false)
    const abil = (n: number) => Object.values(stageDef(n).monsters).flatMap((m) => m!.abilities)
    expect(abil(5).length).toBe(0)
    expect(abil(15).length).toBeGreaterThan(0)
    expect(abil(75).length).toBeGreaterThan(abil(15).length)
  })
  it('민첩 대결: 내 민첩 ÷ (내 민첩 + 상대 민첩)', () => {
    expect(agilityChanceBp(11, 8)).toBe(5789) // 11/19
    expect(agilityChanceBp(10, 10)).toBe(5000)
    expect(agilityChanceBp(5, 0)).toBe(10000)
  })
})

describe('진행', () => {
  const roster = rollRoster(cfg, createRngState('test')).units

  it('같은 배치면 같은 결과 (명중 확률 포함, 결정적)', () => {
    for (const n of [1, 25, 70]) {
      const st = stageDef(n)
      const map = maps[st.mapId]!
      const p = greedyPlacements(cfg, map, roster)
      expect(runWave(createWave(cfg, map, st, roster, p, 20))).toEqual(runWave(createWave(cfg, map, st, roster, p, 20)))
    }
  })

  it('배치 규칙: 길 위·같은 칸·다른 맵은 거부', () => {
    const st = stageDef(1)
    const map = maps[st.mapId]!
    expect(() => createWave(cfg, map, st, roster, { [roster[0]!.id]: { x: 0, y: 0 } }, 20)).toThrow()
    expect(() => createWave(cfg, map, st, roster, { [roster[0]!.id]: { x: 0, y: 1 }, [roster[1]!.id]: { x: 0, y: 1 } }, 20)).toThrow()
    const other = Object.values(maps).find((m) => m.id !== st.mapId)!
    expect(() => createWave(cfg, other, st, roster, {}, 20)).toThrow()
  })

  it('특수능력 8종 (확률 100%로 시험): 발동·결정성', () => {
    // 몬스터가 판 끝까지 오는 탄이어야 뒤쪽 캐릭도 공격함 → 길이 긴 m 맵으로 고정
    const st = { ...stageDef(49), mapId: 'm' }
    const map = maps.m!
    const abilities: Ability[] = [
      // 단순 배치는 앞 순서 캐릭부터 좋은 자리 → 뒤쪽 캐릭까지 몬스터가 오게 약한 능력을 앞에
      { kind: 'obstacle', chanceBp: 10000, obstacle: 'damage', amountBp: 1000 },
      { kind: 'recall', chanceBp: 10000 },
      { kind: 'stun', chanceBp: 10000, durationMs: 1500 },
      { kind: 'teamLevel', chanceBp: 10000, stat: 'all', level: 3 },
      { kind: 'splash', chanceBp: 10000 },
      { kind: 'crit', chanceBp: 10000 },
      { kind: 'allAttack', chanceBp: 10000 },
      { kind: 'poison', chanceBp: 10000, pctBp: 3000 },
    ]
    const cfg = makeConfig({ maxDeploy: abilities.length }) // 7종 모두 출전
    const ros = abilities.map((ability, i) => ({ ...unit(i, 20, 2, 1, 8), ability }))
    const p = greedyPlacements(cfg, map, ros)
    const sim = createWave(cfg, map, st, ros, p, 20)
    const kinds = new Set<string>()
    let stunned = false
    let recalled = false
    let recallResisted = false
    while (!sim.done) {
      const before = new Map(sim.monsters.map((m) => [m.id, m.dist]))
      stepWave(sim)
      for (const e of sim.events) {
        if (e.type === 'proc') kinds.add(e.kind)
        if (e.type === 'resist' && e.kind === 'recall') recallResisted = true
      }
      if (sim.monsters.some((m) => sim.tick <= m.stunnedUntil)) stunned = true
      if (sim.monsters.some((m) => (before.get(m.id) ?? 0) > 2000 && m.dist === 0)) recalled = true
    }
    expect([...kinds].sort()).toEqual(['allAttack', 'crit', 'obstacle', 'poison', 'recall', 'splash', 'stun', 'teamLevel'])
    expect(sim.obstacles.length).toBe(1) // 판당 1회
    // 출발지로 보내기는 저항(민첩)으로 버틸 수 있음 → 보내졌거나 버텼으면 됨 (탄 구성이 바뀌어도 운에 덜 흔들리게)
    expect(stunned && (recalled || recallResisted)).toBe(true)
    expect(runWave(createWave(cfg, map, st, ros, p, 20))).toEqual(runWave(createWave(cfg, map, st, ros, p, 20)))
  })

  it('맹독: 몬스터당 한 번만 걸리고(중첩 없음) 1초마다 공격력의 % 피해 (방어 무시)', () => {
    const st = stageDef(12)
    const map = maps[st.mapId]!
    const cfg1 = makeConfig({ maxDeploy: 1 })
    const ros = [{ ...unit(0, 20, 16, 5, 10), ability: { kind: 'poison', chanceBp: 10000, pctBp: 3000 } as Ability }]
    const spot = map.tiles.flat().indexOf('slot')
    const sim = createWave(cfg1, map, { ...st, groups: [{ monster: st.groups[0]!.monster, count: 1, delayMs: 0, intervalMs: 0 }] }, ros, { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20)
    stepWave(sim)
    const m = sim.monsters[0]!
    m.hp = m.maxHp = 1e9
    m.speed = 0
    const ticks: number[] = []
    for (let t = 0; t < 100; t++) {
      stepWave(sim)
      for (const e of sim.events) if (e.type === 'poison') ticks.push(e.amount)
    }
    expect(m.poisonDmg).toBe(6) // 공격력 20 × 30%
    expect(ticks.length).toBeGreaterThanOrEqual(3) // 5초 동안 1초마다 (민첩으로 버티면 조금 늦게 걸림)
    expect(new Set(ticks)).toEqual(new Set([6])) // 여러 번 맞아도 중첩 없음
  })

  it('저항: 발동해도 20 / (20 + 몬스터 민첩) 확률로만 걸림', () => {
    const st0 = stageDef(12)
    const map = maps[st0.mapId]!
    const cfg1 = makeConfig({ maxDeploy: 1 })
    const ros = [{ ...unit(0, 1, 16, 5, 10), ability: { kind: 'stun', chanceBp: 10000, durationMs: 500 } as Ability }]
    const spot = map.tiles.flat().indexOf('slot')
    const mon = st0.groups[0]!.monster
    const sim = createWave(cfg1, map, { ...st0, groups: [{ monster: mon, count: 1, delayMs: 0, intervalMs: 0 }] }, ros, { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20)
    let procs = 0
    let resists = 0
    for (let t = 0; t < 4000; t++) {
      stepWave(sim)
      const m = sim.monsters[0]
      if (m) {
        m.hp = m.maxHp = 1e9
        m.speed = 0
        m.stunImmuneUntil = 0
        m.stunnedUntil = 0
        if (sim.units[0]) sim.units[0].abilityReadyAt = 0
      }
      for (const e of sim.events) {
        if (e.type === 'proc') procs++
        if (e.type === 'resist') resists++
      }
    }
    const agi = st0.monsters[mon]!.agility
    const expected = 20 / (20 + agi)
    expect(procs).toBeGreaterThan(300)
    expect(Math.abs(1 - resists / procs - expected)).toBeLessThan(0.07)
  })

  it('판 씨앗: 다시 하면 장애물 자리가 달라지고, 같은 씨앗이면 같음', () => {
    const st = stageDef(12)
    const map = maps[st.mapId]!
    const cfg = makeConfig({ maxDeploy: 1 })
    const ros = [{ ...unit(0, 20, 2, 1, 8), ability: { kind: 'obstacle', chanceBp: 10000, obstacle: 'damage', amountBp: 1000 } as Ability }]
    const p = greedyPlacements(cfg, map, ros)
    const spot = (seed: number) => {
      const sim = createWave(cfg, map, st, ros, p, 20, seed)
      while (!sim.done && !sim.obstacles.length) stepWave(sim)
      return sim.obstacles[0]?.index
    }
    const spots = new Set([1, 2, 3, 4, 5, 6, 7, 8].map(spot))
    expect(spots.size).toBeGreaterThan(3) // 판마다 다른 자리
    expect(spot(12345)).toBe(spot(12345)) // 같은 씨앗 = 같은 결과 (서버 검증)
  })

  it('공속 N = 1초에 정확히 N대 (레벨업 중 최대 8)', () => {
    // 체력이 아주 많은 몬스터 한 마리를 사거리 안에 계속 두고 10초 동안 공격 횟수를 셈
    const st = stageDef(1)
    const map = maps[st.mapId]!
    // 맵의 첫 배치 칸 (사거리 16이라 판 어디든 닿음)
    const slot = { x: map.tiles.flat().indexOf('slot') % map.width, y: Math.floor(map.tiles.flat().indexOf('slot') / map.width) }
    for (const speed of [1, 2, 3, 4, 5]) {
      const ros = [unit(0, 1, 16, speed, 100)]
      const sim = createWave(cfg, map, { ...st, groups: [{ monster: 'normal', count: 1, delayMs: 0, intervalMs: 0 }] }, ros, { t0: slot }, 20)
      sim.monsters.length = 0
      stepWave(sim) // 출현
      const m = sim.monsters[0]!
      m.hp = m.maxHp = 1e9
      m.speed = 0
      let hits = 0
      for (let t = 0; t < 200; t++) {
        stepWave(sim)
        hits += sim.events.filter((e) => e.type === 'hit' || e.type === 'miss').length
      }
      expect(hits).toBe(speed * 10) // 10초
    }
    const sim = createWave(cfg, map, st, [unit(0, 1, 1, 5, 5)], {}, 20)
    sim.levelBuffs.push({ stat: 'speed', level: 3, until: 1e9 }, { stat: 'all', level: 3, until: 1e9 })
    expect(unitStatsOf(sim, 5)).toBe(8)
  })

  it('몬스터 능력 9종 (확률 100%로 시험): 발동·횟수 제한·효과·결정성', () => {
    const base = stageDef(1)
    const map = maps[base.mapId]!
    const ros = Array.from({ length: 6 }, (_, i) => unit(i, 12, 2, 2, 1))
    const p = greedyPlacements(cfg, map, ros)
    // 구조물 점거는 길 위 구조물이 있어야 해서 new-skills 에서.
    // 헤드셋은 발동하는 능력이 아니라(항상 자장가 면역) 따로 시험. 부활·반사는 맞을 때 굴리지 않아 spec-armor-curse-revive-reflect 에서. 글자 끄기는 사령관만이라 words.test 에서
    for (const kind of MONSTER_ABILITY_KINDS.filter((k) => k !== 'headset' && k !== 'cleanse' && k !== 'selfCleanse' && k !== 'revive' && k !== 'bigRevive' && k !== 'reflect' && k !== 'letterOff' && k !== 'campZone')) {
      const def = MONSTER_ABILITIES[kind] as { chanceBp: number }
      const saved = def.chanceBp
      def.chanceBp = 10_000
      try {
        const spec = { ...base.monsters.normal!, hp: 400, abilities: [kind] }
        const stage = { ...base, monsters: { normal: spec }, groups: [{ monster: 'normal' as const, count: 4, delayMs: 0, intervalMs: 1500 }] }
        const run = () => {
          const sim = createWave(cfg, map, stage, ros, p, 20)
          const fired = new Map<number, number>()
          let blocked = 0
          let invincibleHit = false
          while (!sim.done) {
            const inv = new Set(sim.monsters.filter((m) => sim.tick < m.invincibleUntil).map((m) => m.id))
            stepWave(sim)
            for (const e of sim.events) {
              if (e.type === 'mskill' && e.kind === kind) fired.set(e.monsterId, (fired.get(e.monsterId) ?? 0) + 1)
              // 순간이동은 출구 앞 칸 가운데까지만 (바로 새지 않음)
              if (e.type === 'mskill' && e.kind === 'blink') expect(e.dist).toBeLessThanOrEqual(map.length - CELL)
              if (e.type === 'block') blocked++
              if (e.type === 'hit' && inv.has(e.monsterId) && !e.splash) invincibleHit = true
            }
            // 날려 보내기: 캐릭은 항상 서로 다른 배치 칸에
            const cells = sim.units.map((u) => `${u.cell.x},${u.cell.y}`)
            expect(new Set(cells).size).toBe(cells.length)
            for (const u of sim.units) expect(map.tiles[u.cell.y]![u.cell.x]).toBe('slot')
          }
          return { sim, fired, blocked, invincibleHit }
        }
        const r = run()
        expect(r.fired.size, kind).toBeGreaterThan(0)
        const uses = MONSTER_ABILITIES[kind].uses
        if (uses) for (const n of r.fired.values()) expect(n, kind).toBeLessThanOrEqual(uses)
        if (kind === 'invincible') {
          expect(r.blocked).toBeGreaterThan(0)
          expect(r.invincibleHit).toBe(false)
        }
        const r2 = run()
        expect([r2.sim.tick, r2.sim.lives, r2.sim.killed, [...r2.fired]]).toEqual([r.sim.tick, r.sim.lives, r.sim.killed, [...r.fired]])
      } finally {
        def.chanceBp = saved
      }
    }
  })

  it('탄 체력 표: 1~50탄 모두 기준 덱이 겨우 깸 (npm run calibrate 결과와 맞는지)', () => {
    // 2026-11-28: 표는 100탄까지 (71~100 = 무지개 + 특수능력 상급 목표)
    expect(STAGE_HP_BP.length).toBe(TOP_TARGET_STAGE)
    for (let n = 1; n <= REFERENCE_MAX_STAGE; n++) {
      // 보스 탄은 보스를 뺀 잔몹으로 맞춤 (2026-11-30: 보스 탄 = 평소 탄 + 보스, 보스 체력은 BOSS_HP_BP 따로)
      const full = stageDef(n)
      const st = { ...full, groups: full.groups.filter((g) => g.monster !== 'boss') }
      const map = maps[st.mapId]!
      const deck = referenceDeck(n)
      const r = runWave(createWave(cfg, map, st, deck, autoPlace(cfg, map, deck), cfg.startLives))
      expect(referencePasses(r), `${n}탄 — 규칙을 바꿨으면 npm run calibrate`).toBe(true)
    }
    // 보스 체력은 보스 탄마다 따로 (10·20·…·100탄), 무한 보스는 100탄 보스에서 ×1.1
    expect(BOSS_HP_BP.length).toBe(TOP_TARGET_STAGE / 10)
    expect(stageDef(30).monsters.boss!.hp).toBeLessThan(stageDefWithHp(30, stageHpBp(30)).monsters.boss!.hp)
    expect(bossHpBp(100)).toBe(BOSS_HP_BP[9])
    let b = BOSS_HP_BP[9]!
    for (let k = 0; k < 10; k++) b = Math.floor((b * HP_GROWTH_AFTER_BP) / 10000)
    expect(bossHpBp(110)).toBe(b)
    // 101탄부터(무한): 91~99탄 평균 바탕으로 탄마다 × HP_GROWTH_AFTER_BP (정수, 2026-11-30 ×1.1 → 12-02 ×1.025, 보스 탄 잔몹도 같음)
    const tail = STAGE_HP_BP.slice(90, 99)
    const normalBase = Math.floor(tail.reduce((a, b) => a + b, 0) / tail.length)
    expect(stageHpBp(100)).toBe(STAGE_HP_BP[99])
    expect(stageHpBp(101)).toBe(Math.floor((normalBase * HP_GROWTH_AFTER_BP) / 10000))
    expect(stageHpBp(150)).toBeGreaterThan(stageHpBp(100))
  })

  it('전체 강화: 공격력·사거리·공속·명중률·저항 모두 × 1.1/1.2/1.3 반올림 (2026-12-01, 최대를 넘을 수 있음, 봉인 중엔 원래 값), 헬멧 점수는 그대로', () => {
    const base = unit(0, 17, 1, 3, 7)
    const b = (mulBp: number) => ({ ...base, ability: { kind: 'boostAll', chanceBp: 0, mulBp } as Ability })
    expect(baseStats(cfg, b(11_000))).toEqual({ atk: 19, range: 1, attackSpeed: 3, agility: 8, resist: 11 }) // 17 × 1.1 = 18.7 → 19, 3.3 → 3, 7.7 → 8
    expect(baseStats(cfg, b(12_000))).toEqual({ atk: 20, range: 1, attackSpeed: 4, agility: 8, resist: 12 })
    expect(baseStats(cfg, { ...unit(0, 30, 2, 5, 10), ability: { kind: 'boostAll', chanceBp: 0, mulBp: 13_000 } })).toEqual({ atk: 39, range: 3, attackSpeed: 7, agility: 13, resist: 13 }) // 최대 초과, 사거리 2.6 → 3
    expect(baseStats(cfg, b(13_000), true)).toEqual({ atk: 17, range: 1, attackSpeed: 3, agility: 7, resist: 10 }) // 봉인
    // 헬멧 점수(이름)는 원래 뽑은 능력치 기준 — 강화해도 그대로 (2026-11-28)
    expect(statScore(cfg, b(13_000))).toBe(statScore(cfg, base))
  })

  it('몬스터 봉인: 걸린 캐릭은 3초 동안 특수능력이 발동 안 함', () => {
    const st0 = stageDef(12)
    const map = maps[st0.mapId]!
    const t = st0.groups[0]!.monster
    const spec = { ...st0.monsters[t]!, abilities: ['seal'] as MonsterAbilityKind[] }
    const st = { ...st0, monsters: { [t]: spec }, groups: [{ monster: t, count: 1, delayMs: 0, intervalMs: 0 }] }
    const cfg1 = makeConfig({ maxDeploy: 1 })
    // 민첩 0 → 봉인을 못 피함. 2배 데미지 확률 100% 로 발동 여부를 봄
    const ros = [{ ...unit(0, 1, 16, 5, 0), ability: { kind: 'crit', chanceBp: 10000 } as Ability }]
    const spot = map.tiles.flat().indexOf('slot')
    const sim = createWave(cfg1, map, st, ros, { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20)
    let sealedTicks = 0
    let procsWhileSealed = 0
    let procs = 0
    for (let k = 0; k < 200; k++) {
      const sealedBefore = sim.tick < sim.units[0]!.sealedUntil
      stepWave(sim)
      const m = sim.monsters[0]
      if (m) {
        m.hp = m.maxHp = 1e9
        m.speed = 0
      }
      if (sealedBefore) sealedTicks++
      for (const e of sim.events) if (e.type === 'proc') sealedBefore ? procsWhileSealed++ : procs++
    }
    expect(sealedTicks).toBeGreaterThan(0)
    expect(procs).toBeGreaterThan(0)
    expect(procsWhileSealed).toBe(0)
  })

  it('호크아이: 원래 사거리 + 1/2/3 (봉인 중엔 원래 사거리)', () => {
    const h = (plus: number) => ({ ...unit(0, 20, 2, 3, 7), ability: { kind: 'hawkeye', chanceBp: 0, plus } as Ability })
    expect([1, 2, 3].map((k) => baseStats(cfg, h(k)).range)).toEqual([3, 4, 5])
    expect(baseStats(cfg, h(3), true).range).toBe(2)
  })

  it('최면: 맞은 몬스터가 5칸 뒤로 갔다가 다시 옴, 몬스터당 한 번', () => {
    const st0 = stageDef(1)
    const map = maps[st0.mapId]!
    const st = { ...st0, groups: [{ monster: st0.groups[0]!.monster, count: 1, delayMs: 0, intervalMs: 0 }] }
    const cfg1 = makeConfig({ maxDeploy: 1 })
    // 길 9칸째 옆 배치 칸에 확률 100% 최면 캐릭
    const pc = map.path[9]!
    const spot = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([dx, dy]) => ({ x: pc.x + dx!, y: pc.y + dy! })).find((c) => map.tiles[c.y]?.[c.x] === 'slot')!
    const ros = [{ ...unit(0, 1, 1, 2, 10), ability: { kind: 'hypnosis', chanceBp: 10000 } as Ability }]
    const sim = createWave(cfg1, map, st, ros, { t0: spot }, 20)
    let maxDist = 0
    let backAt = -1
    let minAfter = Infinity
    for (let k = 0; k < 5000 && !sim.done; k++) {
      stepWave(sim)
      const m = sim.monsters[0]
      if (!m) continue
      m.hp = m.maxHp = 1e9
      if (m.hypnotized && backAt < 0) backAt = m.dist
      if (backAt >= 0) minAfter = Math.min(minAfter, m.dist)
      maxDist = Math.max(maxDist, m.dist)
    }
    expect(backAt).toBeGreaterThan(0)
    // 뒤로 간 거리 = 5칸 (출발지보다 뒤로는 안 감)
    expect(backAt - minAfter).toBe(Math.min(5 * 1000, backAt))
    // 다시 앞으로 와서 결국 출구까지 (한 번만 걸려서 또 안 돌아감)
    expect(sim.leaked).toBe(1)
  })

  it('광폭화: 발동하면 2초 동안 공속 2배 (확률 5/10% · 쿨 5/8초 따로 뽑음)', () => {
    const st0 = stageDef(1)
    const map = maps[st0.mapId]!
    const st = { ...st0, groups: [{ monster: st0.groups[0]!.monster, count: 1, delayMs: 0, intervalMs: 0 }] }
    const cfg1 = makeConfig({ maxDeploy: 1 })
    const spot = map.tiles.flat().indexOf('slot')
    const count = (ability: Ability | null) => {
      const ros = [{ ...unit(0, 1, 16, 2, 10), ability }]
      const sim = createWave(cfg1, map, st, ros, { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20)
      let n = 0
      for (let k = 0; k < 200; k++) {
        stepWave(sim)
        const m = sim.monsters[0]
        if (m) {
          m.hp = m.maxHp = 1e9
          m.speed = 0
        }
        n += sim.events.filter((e) => e.type === 'hit' || e.type === 'miss').length
      }
      return n
    }
    const plain = count(null)
    // 확률 100%·쿨 2초면 늘 광폭화 → 10초에 공속 2 의 2배 근처
    const always = count({ kind: 'frenzy', chanceBp: 10000, cooldownMs: 2000 })
    expect(plain).toBeGreaterThanOrEqual(20) // 공속 2 × 10초 (+ 처음 바로 한 대)
    expect(plain).toBeLessThanOrEqual(21)
    expect(always).toBeGreaterThan(plain * 1.7)
  })

  it('통과 규칙: 3마리째 통과하면 실패, 별 = 통과 0 → 3개 · 1 → 2개 · 2 → 1개', () => {
    expect([0, 1, 2].map((k) => starsFor(true, k))).toEqual([3, 2, 1])
    expect(starsFor(false, 3)).toBe(0)
    const st = stageDef(1)
    const r = runWave(createWave(cfg, maps[st.mapId]!, st, roster, {}, cfg.startLives))
    expect(cfg.startLives).toBe(3)
    expect([r.cleared, r.leaked, r.stars]).toEqual([false, 3, 0]) // 아무도 안 세우면 3마리째에 끝
  })

  it('왕(보스)이 통과하면 목숨이 남아도 바로 실패', () => {
    const st0 = stageDef(10)
    const st = { ...st0, groups: st0.groups.filter((g) => g.monster === 'boss').map((g) => ({ ...g, count: 1, delayMs: 0 })) }
    const r = runWave(createWave(cfg, maps[st.mapId]!, st, roster, {}, 100))
    expect([r.leaked, r.cleared, r.stars]).toEqual([1, false, 0])
  })

  it('아무도 없으면 전부 출구로', () => {
    const st = stageDef(1)
    const r = runWave(createWave(cfg, maps[st.mapId]!, st, roster, {}, 100))
    expect(r.leaked).toBe(st.groups.reduce((s, g) => s + g.count, 0))
  })

  it('난이도 곡선 참고 (SIM=1 일 때 출력): 간단 배치로 어디까지 가나', () => {
    if (!process.env.SIM) return
    const make = (atk: number, range: number, attackSpeed: number, acc: number) =>
      Array.from({ length: cfg.maxDeploy }, (_, i) => unit(i, atk, range, attackSpeed, acc))
    const rows = [
      `최저 덱 (공10·사1·공속1·민첩5): ${bestStage(make(10, 1, 1, 5))}`,
      `평균 덱 (공20·사1~2·공속3·민첩8): ${bestStage(make(20, 1, 3, 8).map((u, i) => ({ ...u, range: i % 2 ? 2 : 1 })))}`,
      `최고 덱 (공30·사2·공속5·민첩10): ${bestStage(make(30, 2, 5, 10))}`,
    ]
    for (let s = 0; s < 6; s++) {
      const ros = rollRoster(makeConfig({ abilityChanceBp: 0 }), createRngState(`r${s}`)).units
      rows.push(`무작위 덱 ${s} (능력 없음): ${bestStage(ros)}`)
    }
    for (let s = 0; s < 6; s++) {
      const ros = rollRoster(makeConfig({ abilityChanceBp: 10_000 }), createRngState(`r${s}`)).units
      rows.push(`무작위 덱 ${s} (전원 특수능력): ${bestStage(ros)}`)
    }
    console.log(rows.join('\n'))
  }, 120_000)
})

describe('새 능력 (2026-11-28: 캐릭 즉사·빙결·자장가·민첩 복사 / 몬스터 민첩 빼앗기·흡수·분열)', () => {
  /** 사거리 16 캐릭 1명 + 몬스터 count 마리 (멈춰 있음, 체력 아주 많음). 몬스터 민첩 0 = 저항 없음 */
  function setup(ability: Ability | null, opts: { boss?: boolean; count?: number; mAbilities?: MonsterAbilityKind[]; agility?: number; unitAgi?: number } = {}) {
    const st0 = stageDef(opts.boss ? 10 : 12)
    const map = maps[st0.mapId]!
    const type = opts.boss ? 'boss' : st0.groups[0]!.monster
    // 체력은 처음부터 많이 (보정 결과 10탄 보스 체력이 아주 작으면 준비 틱 첫 공격에 죽음, 2026-12-01)
    const spec = { ...st0.monsters[type]!, hp: 1_000_000, agility: opts.agility ?? 0, armor: 0, abilities: [] as MonsterAbilityKind[] }
    const st = { ...st0, monsters: { [type]: spec }, groups: [{ monster: type, count: opts.count ?? 1, delayMs: 0, intervalMs: 0 }] }
    const spot = map.tiles.flat().indexOf('slot')
    // 저항 0: 슬라임 기술이 막히지 않게 (2026-12-01 저항)
    const ros = [{ ...unit(0, 10, 16, 5, opts.unitAgi ?? 10), resist: 0, ability }]
    const sim = createWave(makeConfig({ maxDeploy: 1 }), map, st, ros, { t0: { x: spot % map.width, y: Math.floor(spot / map.width) } }, 20)
    sim.monsters.length = 0
    stepWave(sim)
    for (const m of sim.monsters) {
      m.hp = m.maxHp = 1_000_000
      m.speed = 50
    }
    // 몬스터 능력은 준비(첫 틱) 뒤에 붙임 — 첫 공격에서 미리 터지지 않게
    spec.abilities = opts.mAbilities ?? []
    return { sim, u: sim.units[0]!, ms: sim.monsters }
  }
  /** 다음에 그 이벤트가 나올 때까지 진행 */
  function until(sim: WaveSim, pred: () => boolean, max = 100) {
    for (let t = 0; t < max && !pred(); t++) stepWave(sim)
  }
  /** 몬스터 능력 확률을 잠시 100% 로 */
  function always<T>(kind: MonsterAbilityKind, f: () => T): T {
    const d = MONSTER_ABILITIES[kind] as { chanceBp: number }
    const saved = d.chanceBp
    d.chanceBp = 10_000
    try {
      return f()
    } finally {
      d.chanceBp = saved
    }
  }

  it('즉사: 몬스터는 바로 죽고, 왕에겐 안 통함', () => {
    const a = { kind: 'instakill', chanceBp: 10_000 } as Ability
    const n = setup(a)
    stepWave(n.sim)
    expect(n.sim.killed).toBe(1)
    const b = setup(a, { boss: true })
    let immune = 0
    for (let t = 0; t < 20; t++) {
      stepWave(b.sim)
      immune += b.sim.events.filter((e) => e.type === 'immune').length
    }
    expect(immune).toBeGreaterThan(0)
    expect(b.sim.killed).toBe(0)
  })

  it('빙결: 맞은 몬스터가 있는 칸의 몬스터 모두 1초 멈춤 + 스턴과 면역 공유', () => {
    const n = setup({ kind: 'iceTile', chanceBp: 10_000 }, { count: 3 })
    stepWave(n.sim)
    const frozen = n.ms.filter((m) => n.sim.tick <= m.iceUntil)
    expect(frozen.length).toBe(3) // 셋 다 같은 칸(입구)
    const at = n.ms.map((m) => m.dist)
    for (let t = 0; t < 10; t++) stepWave(n.sim)
    expect(n.ms.map((m) => m.dist)).toEqual(at) // 0.5초 동안 그대로
    // 풀린 뒤 1초 면역 → 다시 바로 얼지 않음
    for (let t = 0; t < 12; t++) stepWave(n.sim)
    expect(n.ms.every((m) => n.sim.tick >= m.stunnedUntil)).toBe(true)
  })

  it('자장가: 모두 잠들어 안 움직이고, 5대 맞으면 깸', () => {
    const n = setup({ kind: 'lullaby', chanceBp: 10_000 }, { count: 2 })
    stepWave(n.sim)
    const asleep = n.ms.filter((m) => n.sim.tick < m.sleepUntil)
    expect(asleep.length).toBe(2)
    const before = n.ms.map((m) => m.dist)
    for (let t = 0; t < 10; t++) stepWave(n.sim)
    expect(n.ms.map((m) => m.dist)).toEqual(before) // 자는 동안 안 움직임
    // 맞은 수 세기: 몬스터를 세워 두고(앞선 몬스터가 바뀌지 않게) 잠을 길게 늘려 5대째에 깨는지
    // (속도 0 이어도 엔진은 최소 1씩 움직이므로, 먼저 깬 몬스터가 앞서지 않게 둘 다 오래 재움)
    for (const m of n.ms) {
      m.sleepUntil = n.sim.tick + 1000
      m.sleepHits = 0
    }
    const target = n.ms[0]!
    until(n.sim, () => target.sleepUntil === 0)
    expect(target.sleepHits).toBe(5)
  })

  it('민첩 복사: 때린 몬스터 민첩을 3초 동안 내 민첩에 더함', () => {
    const n = setup({ kind: 'agiCopy', chanceBp: 10_000 }, { agility: 7 })
    stepWave(n.sim)
    expect(unitStatsNow(n.sim, n.u).agility).toBe(17)
    for (let t = 0; t < 70; t++) stepWave(n.sim)
    // 쿨타임 10초라 3초 뒤엔 원래대로
    expect(unitStatsNow(n.sim, n.u).agility).toBe(10)
  })

  it('몬스터 민첩 빼앗기: 캐릭 민첩 1, 뺏은 만큼 몬스터 민첩 +', () => {
    always('agiSteal', () => {
      // 몬스터 민첩 30 → 캐릭(10)이 피할 확률 25%. 피하면 쿨 10초라 몬스터를 세워 둠
      const n = setup(null, { mAbilities: ['agiSteal'], agility: 30, unitAgi: 10 })
      n.ms[0]!.speed = 0
      // 피하면(민첩 대결) 쿨타임 10초 뒤 다시 → 걸릴 때까지
      until(n.sim, () => n.sim.tick < n.u.agiStolenUntil, 3000)
      expect(unitStatsNow(n.sim, n.u).agility).toBe(1)
      expect(monsterAgility(n.sim, n.ms[0]!)).toBe(30 + 9)
    })
  })

  it('몬스터 흡수: 1초 동안 피해가 체력으로 (최대 체력까지)', () => {
    always('absorb', () => {
      const n = setup(null, { mAbilities: ['absorb'] })
      const m = n.ms[0]!
      until(n.sim, () => n.sim.tick < m.absorbUntil) // 맞으면 흡수 시작 (그 공격은 이미 들어감)
      m.hp = m.maxHp - 3
      until(n.sim, () => n.sim.events.some((e) => e.type === 'heal'))
      expect(m.hp).toBe(m.maxHp) // 공격력 10 피해 → 체력으로, 3만 차서 최대
    })
  })

  it('몬스터 분열: 체력 반씩 두 마리, 나온 쪽은 능력 없음, 마리당 1번, 왕은 분열 능력이 없음', () => {
    always('split', () => {
      const n = setup(null, { mAbilities: ['split'] })
      const m = n.ms[0]!
      m.hp = 1001
      until(n.sim, () => n.sim.monsters.length === 2)
      const clone = n.sim.monsters.find((x) => x.isClone)!
      expect(clone.spec.abilities).toEqual([])
      expect(clone.hp + m.hp).toBe(1001 - 10) // 공격력 10 맞고 나서 반씩
      expect(Math.abs(clone.hp - m.hp)).toBeLessThanOrEqual(1)
      for (let t = 0; t < 40; t++) stepWave(n.sim)
      expect(n.sim.monsters.length).toBe(2) // 다시 분열 안 함
    })
    for (let s = 10; s <= 200; s += 10) expect(stageDef(s).monsters.boss!.abilities).not.toContain('split')
  })
})

describe('총사령관 사기 충전 (2026-11-29)', () => {
  const st = stageDef(1)
  const map = maps[st.mapId]!
  // 배치 칸 중 서로 붙은 두 칸 + 멀리 떨어진 한 칸
  const slots: { x: number; y: number }[] = []
  map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
  const a = slots.find((s) => slots.some((o) => o !== s && Math.max(Math.abs(o.x - s.x), Math.abs(o.y - s.y)) === 1))!
  const b = slots.find((o) => o !== a && Math.max(Math.abs(o.x - a.x), Math.abs(o.y - a.y)) === 1)!
  const far = slots.find((o) => Math.max(Math.abs(o.x - a.x), Math.abs(o.y - a.y)) > 2)!
  const mk = (id: string, atk: number, range: number, speed: number, agi: number): UnitInstance => ({ id, image: 'img1', atk, range, attackSpeed: speed, agility: agi, ability: null })
  const boss = mk('cmd', cfg.atk.max, cfg.range.max, cfg.attackSpeed.max, cfg.agility.max)
  const near = mk('near', 15, 1, 2, 6)
  const away = mk('away', 15, 1, 2, 6)
  it('총사령관 자신 + 주변 8칸 아군만 모든 능력치 +1, 봉인되면 꺼짐', () => {
    const sim = createWave(cfg, map, st, [boss, near, away], { cmd: a, near: b, away: far }, 3)
    const s = (id: string) => unitStatsNow(sim, sim.units.find((u) => u.inst.id === id)!)
    expect(s('near')).toMatchObject({ atk: 16, range: 2, attackSpeed: 3, agility: 7 })
    expect(s('away')).toMatchObject({ atk: 15, range: 1, attackSpeed: 2, agility: 6 })
    expect(s('cmd').range).toBe(cfg.range.max + 1)
    sim.units.find((u) => u.inst.id === 'cmd')!.sealedUntil = sim.tick + 10
    expect(s('near')).toMatchObject({ atk: 15, range: 1 })
  })
  it('총사령관이 둘이어도 +1 까지', () => {
    const boss2 = { ...boss, id: 'cmd2' }
    const c = slots.find((o) => o !== a && o !== b && Math.max(Math.abs(o.x - b.x), Math.abs(o.y - b.y)) === 1)
    if (!c) return
    const sim = createWave(cfg, map, st, [boss, boss2, near], { cmd: a, cmd2: c, near: b }, 3)
    expect(unitStatsNow(sim, sim.units.find((u) => u.inst.id === 'near')!).atk).toBe(16)
  })
  it('전설(2026-12-01): 사기 충전 +2 · 공속 최대 10 · 사령관과 겹치면 센 쪽 하나', () => {
    const legend: UnitInstance = { ...boss, id: 'leg', rank: 'legend' }
    const sim = createWave(cfg, map, st, [legend, near, away], { leg: a, near: b, away: far }, 3)
    const s = (id: string) => unitStatsNow(sim, sim.units.find((u) => u.inst.id === id)!)
    expect(s('near')).toMatchObject({ atk: 17, range: 3, attackSpeed: 4, agility: 8 })
    expect(s('away')).toMatchObject({ atk: 15, range: 1 })
    // round(60 × 1.01) + 2 = 63 · 공속 10 + 2 = 12 → 최대 10
    expect(s('leg')).toMatchObject({ atk: 63, range: 6, attackSpeed: 10 })
  })
})

describe('2026-11-29 새 능력 (멀티샷 · 표적 · 헤드셋 · 사이렌 · 차원이동)', () => {
  const st0 = stageDef(1)
  const map = maps[st0.mapId]!
  const slots: { x: number; y: number }[] = []
  map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
  const cfgP = makeConfig({ forceProc: true })
  const mk = (ability: Ability | null, range = 2): UnitInstance => ({ id: 'u', image: 'img1', atk: 30, range, attackSpeed: 5, agility: 10, ability })
  const monType = st0.groups[0]!.monster
  const stageWith = (abilities: MonsterAbilityKind[], count = 6) => ({ ...st0, monsters: { [monType]: { ...st0.monsters[monType]!, abilities, hp: 100_000 } }, groups: [{ monster: monType, count, delayMs: 0, intervalMs: 50 }] })
  /** 첫 길 칸 근처 배치 칸 */
  const near = slots.find((s) => map.path.slice(0, 4).some((c) => Math.abs(c.x - s.x) + Math.abs(c.y - s.y) <= 1))!
  it('멀티샷: 한 번에 여러 마리가 맞음', () => {
    const sim = createWave(cfgP, map, stageWith([]), [mk({ kind: 'multishot', chanceBp: 1000, count: 5 })], { u: near }, 20)
    let most = 0
    for (let t = 0; t < 200 && !sim.done; t++) {
      stepWave(sim)
      const hit = new Set(sim.events.filter((e) => e.type === 'hit' || e.type === 'miss').map((e) => (e as { monsterId: number }).monsterId))
      most = Math.max(most, hit.size)
    }
    expect(most).toBeGreaterThan(1)
  })
  it('표적: 찍은 슬라임이 사거리 밖으로 가도 그것만 공격', () => {
    const sim = createWave(cfgP, map, stageWith([], 1), [mk({ kind: 'mark', chanceBp: 1000 }, 1)], { u: near }, 20)
    let markedId = 0
    let hitOutside = false
    for (let t = 0; t < 2000 && !sim.done; t++) {
      stepWave(sim)
      const u = sim.units[0]!
      if (u.markId) markedId = u.markId
      for (const e of sim.events) {
        if ((e.type === 'hit' || e.type === 'miss') && e.monsterId === markedId) {
          const c = map.path[Math.min(map.path.length - 1, Math.floor(e.dist / CELL))]!
          if (!inRange(u.cell, c, 1, cfg.rangeShape)) hitOutside = true
        }
      }
    }
    expect(markedId).toBeGreaterThan(0)
    expect(hitOutside).toBe(true)
  })
  it('헤드셋 슬라임은 자장가에 안 걸림', () => {
    const sim = createWave(cfgP, map, stageWith(['headset'], 3), [mk({ kind: 'lullaby', chanceBp: 300 })], { u: near }, 20)
    let slept = false
    for (let t = 0; t < 300 && !sim.done; t++) {
      stepWave(sim)
      if (sim.monsters.some((m) => sim.tick < m.sleepUntil)) slept = true
    }
    expect(slept).toBe(false)
  })
  it('차원이동: 통로가 생기면 입구에 닿은 슬라임이 출구로 건너뜀', () => {
    const cfgM = makeConfig()
    const sim = createWave(cfgM, map, stageWith(['portal'], 1), [], {}, 20)
    stepWave(sim)
    sim.portals.push({ from: 2, to: 5 })
    let jumped = false
    for (let t = 0; t < 400 && !sim.done; t++) {
      const before = sim.monsters[0]?.dist ?? 0
      stepWave(sim)
      const m = sim.monsters[0]
      if (m && Math.floor(before / CELL) <= 2 && Math.floor(m.dist / CELL) === 5) jumped = true
    }
    expect(jumped).toBe(true)
  })
  it('사이렌: 켜진 동안 4배로 이동', () => {
    const cfgM = makeConfig()
    const sim = createWave(cfgM, map, stageWith(['siren'], 1), [], {}, 20)
    stepWave(sim)
    const m = sim.monsters[0]!
    const a = m.dist
    stepWave(sim)
    const normal = m.dist - a
    m.sirenUntil = sim.tick + 5
    const b = m.dist
    stepWave(sim)
    expect(m.dist - b).toBe(normal * 4)
  })
})

describe('2026-11-30 안전공간 · 정화', () => {
  const st0 = stageDef(1)
  const map = maps[st0.mapId]!
  const monType = st0.groups[0]!.monster
  const stageWith = (abilities: MonsterAbilityKind[], count = 3) => ({ ...st0, monsters: { [monType]: { ...st0.monsters[monType]!, abilities, hp: 100_000 } }, groups: [{ monster: monType, count, delayMs: 0, intervalMs: 50 }] })
  it('안전공간 칸의 슬라임은 피해를 안 받음', () => {
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const near = slots.find((s) => map.path.slice(1, 4).some((c) => Math.abs(c.x - s.x) + Math.abs(c.y - s.y) <= 1))!
    const unit: UnitInstance = { id: 'u', image: 'img1', atk: 30, range: 2, attackSpeed: 5, agility: 10, ability: null }
    const sim = createWave(cfg, map, stageWith([], 1), [unit], { u: near }, 20)
    for (let i = 1; i < map.path.length - 1; i++) sim.safeZones.push(i)
    for (let t = 0; t < 300 && !sim.done; t++) {
      stepWave(sim)
      expect(sim.events.some((e) => e.type === 'hit' || e.type === 'miss')).toBe(false)
    }
  })
  it('정화: 걸린 효과가 있을 때 발동하면 모두 풀림 (걸린 게 없으면 안 씀)', () => {
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const near = slots.find((s) => map.path.slice(1, 4).some((c) => Math.abs(c.x - s.x) + Math.abs(c.y - s.y) <= 1))!
    const unit: UnitInstance = { id: 'u', image: 'img1', atk: 1, range: 2, attackSpeed: 5, agility: 10, ability: { kind: 'poison', chanceBp: 1000, pctBp: 2000 } }
    const def = MONSTER_ABILITIES.cleanse as { chanceBp: number }
    const saved = def.chanceBp
    def.chanceBp = 10_000
    try {
      const sim = createWave(makeConfig({ forceProc: true }), map, stageWith(['cleanse'], 2), [unit], { u: near }, 20)
      let fired = false
      for (let t = 0; t < 400 && !sim.done && !fired; t++) {
        stepWave(sim)
        if (sim.events.some((e) => e.type === 'mskill' && e.kind === 'cleanse')) {
          fired = true
          expect(sim.monsters.every((m) => m.poisonDmg === 0)).toBe(true)
        }
      }
      expect(fired).toBe(true)
    } finally {
      def.chanceBp = saved
    }
  })
})

describe('2026-11-30 주사위', () => {
  it('발동하면 쿨타임 없는 능력 중 하나가 가장 낮은 수치로 나옴', async () => {
    const { RANDOM_POOL } = await import('../src/index.ts')
    const st = stageDef(1)
    const map = maps[st.mapId]!
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const near = slots.find((s) => map.path.slice(1, 4).some((c) => Math.abs(c.x - s.x) + Math.abs(c.y - s.y) <= 1))!
    const unit: UnitInstance = { id: 'u', image: 'img1', atk: 20, range: 2, attackSpeed: 5, agility: 10, ability: { kind: 'random', chanceBp: 500 } }
    const sim = createWave(makeConfig({ forceProc: true }), map, st, [unit], { u: near }, 20)
    const kinds = new Set<string>()
    while (!sim.done) {
      stepWave(sim)
      for (const e of sim.events) if (e.type === 'proc') {
        expect(e.via).toBe('random')
        kinds.add(e.kind)
      }
    }
    expect(kinds.size).toBeGreaterThan(1)
    for (const k of kinds) expect((RANDOM_POOL as readonly string[]).includes(k)).toBe(true)
  })
})

describe('2026-12-08 특수능력·슬라임 기술 버그 회귀', () => {
  it('정화(selfCleanse/cleanse)가 스노우맨 감속(chill)도 해제한다', async () => {
    const { MONSTER_ABILITIES } = await import('../src/index.ts')
    const st = stageDef(1)
    const map = maps[st.mapId]!
    const slot = (() => {
      for (let y = 0; y < map.height; y++)
        for (let x = 0; x < map.width; x++)
          if (map.tiles[y]![x] === 'slot' && map.path.slice(0, 4).some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= 2)) return { x, y }
      return { x: 0, y: 0 }
    })()
    const def = MONSTER_ABILITIES.selfCleanse as { chanceBp: number }
    const saved = def.chanceBp
    def.chanceBp = 10_000
    try {
      const customSt = {
        ...st,
        groups: [{ monster: 'normal' as const, count: 1, delayMs: 0, intervalMs: 1000 }],
        monsters: { ...st.monsters, normal: { ...st.monsters.normal!, hp: 10_000, abilities: ['selfCleanse' as const] } },
      }
      const u: UnitInstance = { id: 'u', image: 'img1', atk: 5, range: 2, attackSpeed: 5, agility: 10, resist: 0, ability: { kind: 'chill', chanceBp: 10_000, slowBp: 5000 } }
      const sim = createWave(makeConfig({ forceProc: true }), map, customSt, [u], { u: slot }, 20, 1)
      let cleared = false
      for (let t = 0; t < 300 && !sim.done; t++) {
        stepWave(sim)
        if (sim.events.some((e) => e.type === 'mskill' && e.kind === 'selfCleanse')) {
          cleared = sim.monsters.every((m) => m.chillUntil === 0 && m.chillBp === 0)
          break
        }
      }
      expect(cleared).toBe(true)
    } finally {
      def.chanceBp = saved
    }
  })

  it('슬라임 분산(scatter)은 바나나가 가득 차도 발동하고, 바나나는 BANANA_MAX 상한을 지킨다', async () => {
    const { BANANA_MAX, MONSTER_ABILITIES } = await import('../src/index.ts')
    const st = stageDef(1)
    const map = maps[st.mapId]!
    const slot = (() => {
      for (let y = 0; y < map.height; y++)
        for (let x = 0; x < map.width; x++)
          if (map.tiles[y]![x] === 'slot' && map.path.slice(0, 4).some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= 2)) return { x, y }
      return { x: 0, y: 0 }
    })()
    const defS = MONSTER_ABILITIES.scatter as { chanceBp: number }
    const defB = MONSTER_ABILITIES.banana as { chanceBp: number }
    const savedS = defS.chanceBp
    const savedB = defB.chanceBp
    defS.chanceBp = 10_000
    defB.chanceBp = 10_000
    try {
      const customSt = {
        ...st,
        groups: [{ monster: 'normal' as const, count: 6, delayMs: 0, intervalMs: 300 }],
        monsters: { ...st.monsters, normal: { ...st.monsters.normal!, hp: 10_000, abilities: ['banana' as const, 'scatter' as const] } },
      }
      const u: UnitInstance = { id: 'u', image: 'img1', atk: 1, range: 2, attackSpeed: 5, agility: 10, resist: 0, ability: null }
      const sim = createWave(makeConfig(), map, customSt, [u], { u: slot }, 20, 1)
      // 바나나가 이미 상한까지 깔린 상태에서 분산(scatter)이 정상 발동해야 함
      sim.bananas.push(1, 2, 3)
      let scattered = false
      for (let t = 0; t < 200 && !sim.done; t++) {
        stepWave(sim)
        if (sim.events.some((e) => e.type === 'mskill' && e.kind === 'scatter')) scattered = true
      }
      expect(scattered).toBe(true)
      expect(sim.bananas.length).toBe(BANANA_MAX)
    } finally {
      defS.chanceBp = savedS
      defB.chanceBp = savedB
    }
  })

  it('슬라임 날려 보내기(scatter)는 알파벳이 놓인 칸으로 병사를 보내지 않는다 (2026-12-16 버그)', async () => {
    const { MONSTER_ABILITIES } = await import('../src/index.ts')
    const st = stageDef(1)
    const map = maps[st.mapId]!
    const slots: { x: number; y: number }[] = []
    map.tiles.forEach((row, y) => row.forEach((t, x) => t === 'slot' && slots.push({ x, y })))
    const near = slots.findIndex((c) => map.path.slice(0, 4).some((q) => Math.abs(q.x - c.x) + Math.abs(q.y - c.y) <= 2))
    const unitCell = slots[near]!
    const rest = slots.filter((_, i) => i !== near)
    const freeCell = rest[rest.length - 1]!
    // 병사 1칸 · 빈칸 1칸 · 나머지 전부 알파벳
    const structures = rest.slice(0, -1).map((_, i) => ({ id: `st${i}`, letter: 'B' }))
    const p: Record<string, { x: number; y: number }> = { u: unitCell }
    rest.slice(0, -1).forEach((c, i) => (p[`st${i}`] = c))
    const defS = MONSTER_ABILITIES.scatter as { chanceBp: number }
    const saved = defS.chanceBp
    defS.chanceBp = 10_000
    try {
      const customSt = {
        ...st,
        groups: [{ monster: 'normal' as const, count: 3, delayMs: 0, intervalMs: 300 }],
        monsters: { ...st.monsters, normal: { ...st.monsters.normal!, hp: 10_000, abilities: ['scatter' as const] } },
      }
      const u: UnitInstance = { id: 'u', image: 'img1', atk: 1, range: 2, attackSpeed: 5, agility: 10, resist: 0, ability: null }
      const sim = createWave(makeConfig(), map, customSt, [u], p, 20, 1, structures)
      let scattered = false
      for (let t = 0; t < 300 && !sim.done && !scattered; t++) {
        stepWave(sim)
        if (sim.events.some((e) => e.type === 'mskill' && e.kind === 'scatter')) scattered = true
      }
      expect(scattered).toBe(true)
      expect(sim.units[0]!.cell).toEqual(freeCell)
    } finally {
      defS.chanceBp = saved
    }
  })

  it('스턴은 평타로 이미 죽은 슬라임에 저항 굴림/버팀 이벤트를 만들지 않는다', () => {
    const st = stageDef(1)
    const map = maps[st.mapId]!
    const slot = (() => {
      for (let y = 0; y < map.height; y++)
        for (let x = 0; x < map.width; x++)
          if (map.tiles[y]![x] === 'slot' && map.path.slice(0, 4).some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= 2)) return { x, y }
      return { x: 0, y: 0 }
    })()
    const customSt = {
      ...st,
      groups: [{ monster: 'normal' as const, count: 5, delayMs: 0, intervalMs: 400 }],
      monsters: { ...st.monsters, normal: { ...st.monsters.normal!, hp: 1, agility: 10_000, armor: 0, abilities: [] } },
    }
    const u: UnitInstance = { id: 'u', image: 'img1', atk: 100, range: 2, attackSpeed: 5, agility: 10_000, resist: 10, ability: { kind: 'stun', chanceBp: 10_000, durationMs: 1000 } }
    const sim = createWave(makeConfig({ forceProc: true }), map, customSt, [u], { u: slot }, 20, 1)
    // 모든 길 칸을 위험지역으로 두어 평타가 100% 명중·즉시 처치되도록 보장
    for (let i = 0; i < map.path.length; i++) sim.dangers.push(i)
    let stunResists = 0
    for (let t = 0; t < 300 && !sim.done; t++) {
      stepWave(sim)
      for (const e of sim.events) if (e.type === 'resist' && e.kind === 'stun') stunResists++
    }
    expect(stunResists).toBe(0)
  })
})

