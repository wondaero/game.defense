/**
 * 탄별 몬스터 체력 보정 → packages/defense/src/stageHp.ts
 * 실행: npm run calibrate  (규칙·몬스터·맵·기준 덱을 바꾸면 다시 실행)
 *
 * n탄 체력 배율 = n탄 기준 덱(reference.ts)이 자동 배치(autoplace.ts)로
 *   겨우 깨는(2마리까지 통과) 최대 배율.
 *   0.5% 정밀도 이진 탐색.
 * 51~100탄 (2026-11-28): 덱 여러 개 × 판 씨앗 여러 개로, 깨는 비율이 절반이 되는 배율.
 *   덱 = 무작위 무지개 r명 + 보라 (10 − r)명, 그중 k = (n − 50) × 10 / 50 명(반올림)이 특수능력 상급 → 100탄 = 무지개 10명 모두 상급.
 *   r (2026-12-02 사용자: 50탄 = 무지개 5 · 보라 5): 50탄 5명 → RAINBOW_FULL_STAGE 탄 10명 고르게 (*임시* 70탄). 특수능력은 무지개부터
 * 보스 탄 (2026-11-30 사용자): **보스를 뺀 잔몹만으로** 맞춤 → 보스 탄 = 평소 탄 + 보스 (보스는 같은 배율의 보스 체력, 따로 안 맞춤 → 옆 탄보다 어려움).
 * 엔진이 결정적이라 같은 규칙이면 항상 같은 표가 나온다.
 */
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import {
  autoPlace,
  createWave,
  DEFAULT_CONFIG,
  MAP_DEFS,
  parseMap,
  REFERENCE_MAX_STAGE,
  WHITE_UNTIL,
  createRngState,
  rollRoster,
  smartPlace,
  TOP_TARGET_STAGE,
  topAbility,
  type UnitInstance,
  referenceDeck,
  referencePasses,
  referenceSummary,
  runWave,
  stageDefWithHp,
  type GameMap,
} from '../packages/defense/src/index.ts'

const cfg = { ...DEFAULT_CONFIG }
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)])) as Record<string, GameMap>
/** 보정용 탄 구성: 보스 탄이면 보스를 뺀 잔몹만 */
const stageForCal = (n: number, hpBp: number) => {
  const st = stageDefWithHp(n, hpBp)
  return { ...st, groups: st.groups.filter((g) => g.monster !== 'boss') }
}

function passes(n: number, hpBp: number): boolean {
  const st = stageForCal(n, hpBp)
  const map = maps[st.mapId]!
  const deck = referenceDeck(n)
  const r = runWave(createWave(cfg, map, st, deck, autoPlace(cfg, map, deck), cfg.startLives))
  return referencePasses(r)
}

function calibrate(n: number): number {
  if (!passes(n, 1)) return 1 // 체력 1이어도 못 깨면 (마릿수·속도 문제) 최소값
  let lo = 1
  let hi = 10_000
  while (passes(n, hi)) {
    lo = hi
    hi *= 2
    if (hi > 1e12) throw new Error(`${n}탄: 체력을 아무리 올려도 통과 — 통과 조건 확인 필요`)
  }
  // lo 는 통과, hi 는 실패
  while (hi - lo > Math.max(1, Math.floor(lo / 200))) {
    const mid = Math.floor((lo + hi) / 2)
    if (passes(n, mid)) lo = mid
    else hi = mid
  }
  return lo
}

const table: number[] = []
const t0 = Date.now()
for (let n = 1; n <= REFERENCE_MAX_STAGE; n++) {
  const bp = calibrate(n)
  table.push(bp)
  console.log(`${String(n).padStart(3)}탄  체력 ${(bp / 100).toFixed(1).padStart(8)}%   기준 덱: ${referenceSummary(n)}`)
}

// ── 71~100탄: 무지개 + 특수능력 상급 k명 ──
/**
 * 2026-12-04: 능력치 점수가 "실제 강함" 기준으로 바뀜(statScoreTable.ts). 새 무지개는 예전 무지개보다 실제로 세서(공격 26.9→28.8 · 공속 4.7→5.0),
 * 그대로 뽑으면 51~100탄 체력이 10~35% 오름 = 병사의 실제 힘은 그대로인데 난이도만 오름 → 보정 덱은 **예전 점수(5개 × 20점)** 로 골라 난이도를 그대로 둠
 */
const legacyScore = (u: UnitInstance) => {
  const part = (v: number, r: { min: number; max: number }) => ((v - r.min) / (r.max - r.min)) * 20
  return Math.round(part(u.atk, cfg.atk) + part(u.range, cfg.range) + part(u.attackSpeed, cfg.attackSpeed) + part(u.agility, cfg.agility) + part(u.resist ?? 10, cfg.resist))
}
const rainbow: UnitInstance[] = []
for (let sd = 1; rainbow.length < 60 && sd < 4000; sd++) for (const u of rollRoster(cfg, createRngState(`cal-rb-${sd}`)).units) if (legacyScore(u) >= 88) rainbow.push({ ...u, ability: null, id: `c${rainbow.length}` })
/** 보라 (점수 75~87) — 51~69탄 덱의 나머지 자리 */
const purple: UnitInstance[] = []
for (let sd = 1; purple.length < 60 && sd < 4000; sd++)
  for (const u of rollRoster(cfg, createRngState(`cal-pp-${sd}`)).units) {
    const sc = legacyScore(u)
    if (sc >= 75 && sc < 88 && purple.length < 60) purple.push({ ...u, ability: null, id: `p${purple.length}` })
  }
/** 무지개가 10명이 되는 탄 (*임시*, 2026-12-02) */
const RAINBOW_FULL_STAGE = 70
/** n탄 덱의 무지개 인원: 50탄 5명 → RAINBOW_FULL_STAGE 탄 10명 */
const rainbowCount = (n: number) => Math.min(10, 5 + Math.round(((n - REFERENCE_MAX_STAGE) * 5) / (RAINBOW_FULL_STAGE - REFERENCE_MAX_STAGE)))
/** 51~100탄 덱의 상급 특수능력 인원: 51탄 0명 → 100탄 10명 고르게 (2026-11-30 사용자: 100탄 = 무지개 10명 모두 능력) */
const topK = (n: number) => Math.min(10, Math.round(((n - REFERENCE_MAX_STAGE) * 10) / (TOP_TARGET_STAGE - REFERENCE_MAX_STAGE)))
const DECKS = 5
const SEEDS = 3
function topDecks(n: number): UnitInstance[][] {
  n = Math.min(n, TOP_TARGET_STAGE)
  const k = topK(n)
  const r = rainbowCount(n)
  return Array.from({ length: DECKS }, (_, d) => [...rainbow.slice(d * 10, d * 10 + r), ...purple.slice(d * 10, d * 10 + 10 - r)].map((u, i) => (i < k ? { ...u, ability: topAbility(d * 7 + i * 3) } : u)))
}
function passRate(n: number, hpBp: number): number {
  const st = stageForCal(n, hpBp)
  const map = maps[st.mapId]!
  let ok = 0
  for (const deck of topDecks(n)) {
    const p = smartPlace(cfg, map, deck)
    for (let s = 1; s <= SEEDS; s++) if (runWave(createWave(cfg, map, st, deck, p, cfg.startLives, s * 7919 + n)).cleared) ok++
  }
  return ok / (DECKS * SEEDS)
}
function calibrateTop(n: number): number {
  let lo = 1
  let hi = 4000
  while (passRate(n, hi) >= 0.5) {
    lo = hi
    hi *= 2
  }
  while (hi - lo > Math.max(1, Math.floor(lo / 50))) {
    const mid = Math.floor((lo + hi) / 2)
    if (passRate(n, mid) >= 0.5) lo = mid
    else hi = mid
  }
  return lo
}
for (let n = REFERENCE_MAX_STAGE + 1; n <= TOP_TARGET_STAGE; n++) {
  const bp = calibrateTop(n)
  table.push(bp)
  console.log(`${String(n).padStart(3)}탄  체력 ${(bp / 100).toFixed(1).padStart(8)}%   무지개 ${rainbowCount(Math.min(n, TOP_TARGET_STAGE))} · 보라 ${10 - rainbowCount(Math.min(n, TOP_TARGET_STAGE))} + 상급 ${topK(n)}명 (절반이 깸)`)
}

// ── 보스 탄의 보스 체력 (2026-11-30 사용자: 보스 탄 = 평소 탄 + 보스) ──
// 잔몹은 위 표 그대로 두고 보스 배율만 찾음. "조금 더 센 덱"이 깨게: 1~49탄 = BOSS_AHEAD 탄 뒤(1~20탄은 2탄 뒤) 기준 덱이 겨우 깸,
// 50~100탄 = BOSS_AHEAD 탄 뒤 무지개 덱의 BOSS_PASS 가 깸 → 옆 탄보다 한 단계 어려움
const BOSS_AHEAD = 5
/** 1~20탄 보스는 2탄 뒤 덱이면 깸 (2026-11-30 사용자: 처음엔 흰색으로도 가능성 있게) */
const bossAhead = (n: number) => (n <= WHITE_UNTIL ? 2 : BOSS_AHEAD)
const BOSS_PASS = 0.35
const BOSS_REF_SEEDS = 6
function bossPasses(n: number, bossBp: number): boolean {
  const st = stageDefWithHp(n, table[n - 1]!, bossBp)
  const map = maps[st.mapId]!
  // 50탄 보스도 기준 덱으로 (2026-12-02 사용자: 무과금 보통 사람이 50탄 보스에서 막힘 — 예전엔 51탄 이후처럼 무지개 덱 35% 기준). 기준 덱은 50탄에서 멈춤
  if (n <= REFERENCE_MAX_STAGE) {
    // 보스는 판마다 운(능력 발동)이 커서 판 하나로 맞추면 운 좋은 판에 맞춰짐 → 판 BOSS_REF_SEEDS 개 중 절반 이상
    const deck = referenceDeck(n + bossAhead(n))
    const p = autoPlace(cfg, map, deck)
    let ok = 0
    for (let s = 1; s <= BOSS_REF_SEEDS; s++) if (referencePasses(runWave(createWave(cfg, map, st, deck, p, cfg.startLives, s * 7919 + n)))) ok++
    return ok * 2 >= BOSS_REF_SEEDS
  }
  let ok = 0
  for (const deck of topDecks(n + BOSS_AHEAD)) {
    const p = smartPlace(cfg, map, deck)
    for (let s = 1; s <= SEEDS; s++) if (runWave(createWave(cfg, map, st, deck, p, cfg.startLives, s * 7919 + n)).cleared) ok++
  }
  return ok / (DECKS * SEEDS) >= BOSS_PASS
}
/**
 * 보스가 한 대에 죽는 것 막기 (2026-12-23 사용자): 잔몹만으로 빠듯한 탄은 보스 체력이 바닥(1)까지 내려감(50탄 · 예전 70탄)
 * → 보스 배율이 BOSS_FLOOR_BP 보다 작으면 보스를 BOSS_FIX_BP 로 두고, 같은 덱이 깰 수 있을 때까지 그 탄 잔몹 체력을 낮춤 (*임시* 수치)
 */
const BOSS_FLOOR_BP = 800
const BOSS_FIX_BP = 2500
const bossTable: number[] = []
for (let n = 10; n <= TOP_TARGET_STAGE; n += 10) {
  let bp = 1
  if (bossPasses(n, 1)) {
    let lo = 1
    let hi = 1000
    while (bossPasses(n, hi) && hi < 1e9) {
      lo = hi
      hi *= 2
    }
    while (hi - lo > Math.max(1, Math.floor(lo / 50))) {
      const mid = Math.floor((lo + hi) / 2)
      if (bossPasses(n, mid)) lo = mid
      else hi = mid
    }
    bp = lo
  }
  if (bp < BOSS_FLOOR_BP) {
    const before = table[n - 1]!
    let lo = 1
    let hi = before
    const ok = (mobBp: number) => {
      table[n - 1] = mobBp
      return bossPasses(n, BOSS_FIX_BP)
    }
    if (ok(1)) {
      while (hi - lo > Math.max(1, Math.floor(lo / 50))) {
        const mid = Math.floor((lo + hi) / 2)
        if (ok(mid)) lo = mid
        else hi = mid
      }
      table[n - 1] = lo
      bp = BOSS_FIX_BP
      console.log(`${String(n).padStart(3)}탄  보스가 너무 약해 잔몹 ${(before / 100).toFixed(1)}% → ${(lo / 100).toFixed(1)}%`)
    } else table[n - 1] = before
  }
  bossTable.push(bp)
  console.log(`${String(n).padStart(3)}탄  보스 체력 ${(bp / 100).toFixed(1).padStart(8)}%  (잔몹 ${(table[n - 1]! / 100).toFixed(1)}%)`)
}

const out = fileURLToPath(new URL('../packages/defense/src/stageHp.ts', import.meta.url))
const rows: string[] = []
for (let i = 0; i < table.length; i += 10) rows.push('  ' + table.slice(i, i + 10).join(', ') + ',')
writeFileSync(
  out,
  `// npm run calibrate 가 만든 파일 (직접 고치지 말 것). ${new Date().toISOString().slice(0, 10)}
// n탄 몬스터 체력 배율 (basis point, 10000 = 기본 체력). 1~50탄: 기준 덱이 겨우 깸 / 51~100탄: 무지개 + 상급 k명 덱의 절반이 깸 / 보스 탄은 보스 뺀 잔몹 기준 (보스 체력이 바닥이면 잔몹을 낮춤)
export const STAGE_HP_BP: readonly number[] = [
${rows.join('\n')}
]
// 보스 탄(10·20·…·100탄)의 보스만 쓰는 체력 배율. 잔몹은 위 표. 1~49탄: ${BOSS_AHEAD}탄 뒤(1~20탄은 2탄 뒤) 기준 덱이 겨우 깸 / 50~100탄: ${BOSS_AHEAD}탄 뒤 무지개 덱의 ${BOSS_PASS * 100}% 가 깸
export const BOSS_HP_BP: readonly number[] = [${bossTable.join(', ')}]
`,
)
console.log(`\n${out} 저장 (${((Date.now() - t0) / 1000).toFixed(1)}초)`)
