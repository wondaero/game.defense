/**
 * 엔진 성능 시험 (2026-11-29). 실행: npm run perf
 *
 * 탄마다 판 하나를 끝까지 돌려서 잰다:
 * - 한 틱 계산 시간 (평균 · 가장 오래 걸린 틱)  → ×4 배속이면 1초에 80틱
 * - 판 위에 한꺼번에 있던 슬라임 최대 수 · 1초(게임 시간)에 일어난 사건(맞음·처치 등) 최대 수 → 화면이 그려야 할 효과 양
 * - "명장면 다시 보기" 되감기 = 판을 처음부터 끝 1초 전까지 다시 계산하는 시간 (그 순간 한 번)
 *
 * 화면(그리기) 쪽은 브라우저가 필요해서 여기서 안 잼 → 개발자 탭 "그리기 성능 시험" · scripts/perf-browser.mjs
 */
import {
  autoPlace,
  createRngState,
  createWave,
  DEFAULT_CONFIG,
  MAP_DEFS,
  parseMap,
  REFERENCE_MAX_STAGE,
  referenceDeck,
  rollRoster,
  smartPlace,
  stageDef,
  statScore,
  stepWave,
  topAbility,
  type GameMap,
  type UnitInstance,
} from '../packages/defense/src/index.ts'

const cfg = { ...DEFAULT_CONFIG }
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)])) as Record<string, GameMap>

/** 무지개 10명 (보정 스크립트와 같은 뽑기) + 모두 특수능력 상급 */
function rainbowDeck(abilityOffset: number): UnitInstance[] {
  const rainbow: UnitInstance[] = []
  for (let sd = 1; rainbow.length < 10 && sd < 4000; sd++) for (const u of rollRoster(cfg, createRngState(`cal-rb-${sd}`)).units) if (rainbow.length < 10 && statScore(cfg, { ...u, ability: null }) >= 88) rainbow.push({ ...u, ability: null, id: `c${rainbow.length}` })
  return rainbow.map((u, i) => ({ ...u, ability: topAbility(abilityOffset + i * 3) }))
}

interface Row {
  label: string
  ticks: number
  totalMs: number
  avgUs: number
  maxUs: number
  maxMonsters: number
  maxEventsPerSec: number
  rewindMs: number
  cleared: boolean
}

function bench(label: string, n: number, deck: UnitInstance[], seed: number): Row {
  const stage = stageDef(n)
  const map = maps[stage.mapId]!
  const placements = n <= REFERENCE_MAX_STAGE ? autoPlace(cfg, map, deck) : smartPlace(cfg, map, deck)
  const make = () => createWave(cfg, map, stage, deck, placements, cfg.startLives, seed)
  // 몸풀기 (JIT)
  for (let w = 0; w < 3; w++) {
    const s = make()
    while (!s.done && s.tick < 200_000) stepWave(s)
  }
  const sim = make()
  let maxUs = 0
  let maxMonsters = 0
  let maxEventsPerSec = 0
  let windowEvents = 0
  const t0 = performance.now()
  while (!sim.done && sim.tick < 200_000) {
    const a = performance.now()
    stepWave(sim)
    const us = (performance.now() - a) * 1000
    if (us > maxUs) maxUs = us
    if (sim.monsters.length > maxMonsters) maxMonsters = sim.monsters.length
    windowEvents += sim.events.length
    if (sim.tick % cfg.tickRate === 0) {
      if (windowEvents > maxEventsPerSec) maxEventsPerSec = windowEvents
      windowEvents = 0
    }
  }
  const totalMs = performance.now() - t0
  // 명장면 다시 보기의 되감기: 처음부터 끝 1초 전까지 다시 계산
  const from = Math.max(0, sim.tick - cfg.tickRate)
  const r0 = performance.now()
  const fresh = make()
  while (fresh.tick < from && !fresh.done) stepWave(fresh)
  const rewindMs = performance.now() - r0
  return { label, ticks: sim.tick, totalMs, avgUs: (totalMs * 1000) / sim.tick, maxUs, maxMonsters, maxEventsPerSec, rewindMs, cleared: sim.lives > 0 }
}

const rows: Row[] = []
for (const n of [1, 10, 30, 50, 70]) rows.push(bench(`${n}탄 · 기준 덱`, n, referenceDeck(n), 1234 + n))
for (const n of [80, 100, 120, 150]) rows.push(bench(`${n}탄 · 무지개 상급 10명`, n, rainbowDeck(0), 1234 + n))
// 가장 무거운 경우: 전체 공격·광역·관통만 든 덱 (한 번 발동에 판 위 슬라임 전부가 맞음 → 사건 폭발)
const heavy = rainbowDeck(0).map((u, i) => ({ ...u, ability: topAbility([1, 6, 16][i % 3]!) }))
for (const n of [100, 150]) rows.push(bench(`${n}탄 · 광역 위주 덱`, n, heavy, 99 + n))

const pad = (s: string | number, w: number) => String(s).padStart(w)
console.log('\n엔진 성능 (탄 하나를 끝까지)\n')
console.log(`${'탄 · 덱'.padEnd(22)} ${pad('틱', 6)} ${pad('판 전체', 9)} ${pad('틱 평균', 9)} ${pad('틱 최대', 9)} ${pad('슬라임', 6)} ${pad('사건/초', 7)} ${pad('되감기', 8)}  결과`)
for (const r of rows) {
  console.log(
    `${r.label.padEnd(22)} ${pad(r.ticks, 6)} ${pad(r.totalMs.toFixed(1) + 'ms', 9)} ${pad(r.avgUs.toFixed(1) + 'µs', 9)} ${pad(r.maxUs.toFixed(0) + 'µs', 9)} ${pad(r.maxMonsters, 6)} ${pad(r.maxEventsPerSec, 7)} ${pad(r.rewindMs.toFixed(1) + 'ms', 8)}  ${r.cleared ? '클리어' : '실패'}`,
  )
}
const worst = rows.reduce((a, b) => (b.avgUs > a.avgUs ? b : a))
console.log(`\n×4 배속(1초에 ${cfg.tickRate * 4}틱)에서 가장 무거운 판의 엔진 몫: 1초에 ${((worst.avgUs * cfg.tickRate * 4) / 1000).toFixed(2)}ms (${worst.label})`)
console.log('휴대폰은 이 컴퓨터보다 보통 4~6배 느림 → 그래도 한 프레임(16ms)의 몇 % 수준이면 엔진은 문제 아님\n')
