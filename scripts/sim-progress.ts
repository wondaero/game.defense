/**
 * 무과금 플레이어 진행 시뮬레이션 (2026-11-30 사용자: "돈 나오는 밸런스랑 몬스터 밸런스가 맞아?")
 * 실행: npx vite-node scripts/sim-progress.ts  [플레이어 수=100] [다시 깨기 한도=300]
 *
 * 한 명 = 새 계정(빈 막사 + 처음 지급 티켓)으로 1탄부터 차례로:
 *   1) 탄 앞에서 자원 쓰기 — 뽑기 티켓 모두 뽑기 → 막사가 차면 약한 병사 5명 합성 = 뽑기 티켓 → 골드 500 마다 뽑기 티켓 사서 뽑기
 *      능력치 변경 티켓은 출전 10명 중 가장 약한 병사에(상급·최상급은 좋은 능력치 1·2개 유지), 특수능력 부여는 출전 병사 중 없는 병사에
 *      10탄 묶음 ★★★ 선물 상자는 열 수 있으면 엶
 *   2) 그 탄 도전 (자동 배치 = 점수 높은 10명) — 실패하면 가장 높이 깬 탄을 다시 깨서(보상 1/10) 자원을 모으고 다시 도전
 *   3) 다시 깨기가 한도(기본 300번)를 넘으면 그 탄에서 멈춤
 * 판정·보상·뽑기·합성은 모두 엔진(account.ts) 그대로 → 실제 게임과 같은 숫자
 * 결과: 플레이어마다 "처음 막힌 탄(다시 깨기 없이 간 끝)" · "다시 깨기로 간 끝" · 탄별로 필요했던 다시 깨기 횟수 → 10% · 50% · 90% 지점
 */
import {
  applyBarracks,
  createRngState,
  judgeStage,
  makeConfig,
  MAP_DEFS,
  MERGE_COST,
  newAccount,
  parseMap,
  perfectBlockDone,
  PERFECT_BLOCK,
  PROMOTE,
  promoteInput,
  Rng,
  SHOP_PRICES,
  smartPlace,
  stageDef,
  STAT_KEYS,
  statScore,
  type Account,
  type BarracksAction,
  type StatKey,
  type UnitInstance,
} from '../packages/defense/src/index.ts'

const PLAYERS = Number(process.argv[2] ?? 100)
const GRIND_MAX = Number(process.argv[3] ?? 300)
const LAST = 100
const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const score = (u: UnitInstance) => statScore(cfg, u)
const range = { atk: cfg.atk, range: cfg.range, attackSpeed: cfg.attackSpeed, agility: cfg.agility, resist: cfg.resist }
const norm = (u: UnitInstance, k: StatKey) => ((u[k] ?? 10) - range[k].min) / Math.max(1, range[k].max - range[k].min)

function play(seed: number) {
  const rng = new Rng(createRngState(`player-${seed}`))
  let acc: Account = newAccount([])
  const act = (a: BarracksAction) => {
    const r = applyBarracks(cfg, acc, a, rng)
    if (r.ok) acc = r.account
    return r.ok
  }
  const top10 = () => [...acc.units].sort((a, b) => score(b) - score(a)).slice(0, cfg.maxDeploy)
  // 특수조합 (2026-12-01): 재료가 모이면 바로 (무지개 10 → 사령관 · 사령관 3 → 총사령관 · 총사령관 5 → 전설). 몇 번 했는지 셈
  const made = { commander: 0, supreme: 0, legend: 0 }
  let firstCommanderAt = 0
  const promote = (n: number) => {
    for (const to of ['legend', 'supreme', 'commander'] as const) {
      for (let g = 0; g < 20; g++) {
        const need = PROMOTE[to].count
        // 사령관 재료(무지개)는 100점이 아닌 무지개만 (사령관은 총사령관 재료로 남김)
        const pool = acc.units.filter((u) => promoteInput(cfg, to, u) && (to !== 'commander' || score(u) < 100))
        if (pool.length < need) break
        if (!act({ type: 'promote', to, unitIds: pool.slice(0, need).map((u) => u.id), ...(to === 'legend' ? { name: '전설' } : {}) })) break
        made[to]++
        if (to === 'commander' && !firstCommanderAt) firstCommanderAt = n
      }
    }
  }
  const spend = () => {
    // 선물 상자
    for (let b = 0; b * PERFECT_BLOCK < acc.best; b++) if (perfectBlockDone(acc, b) && !(acc.perfectBlocks ?? []).includes(b)) act({ type: 'claimPerfect', block: b })
    for (let guard = 0; guard < 500; guard++) {
      if (acc.tickets.draw > 0 && acc.units.length < cfg.rosterSize) {
        act({ type: 'draw' })
        continue
      }
      // 막사가 꽉 차면(또는 약한 병사가 많으면) 약한 병사 5명 → 뽑기 티켓
      const sorted = [...acc.units].sort((a, b) => score(a) - score(b))
      if (acc.units.length > cfg.maxDeploy + 5 && sorted.length >= MERGE_COST.draw && (acc.tickets.draw === 0 || acc.units.length >= cfg.rosterSize)) {
        if (act({ type: 'merge', unitIds: sorted.slice(0, MERGE_COST.draw).map((u) => u.id), target: 'draw' })) continue
      }
      if ((acc.gold ?? 0) >= SHOP_PRICES.draw && acc.units.length < cfg.rosterSize) {
        if (act({ type: 'buy', kind: 'draw' })) continue
      }
      break
    }
    // 능력치 변경: 출전 10명 중 가장 약한 병사
    for (const grade of ['statTop', 'statHigh', 'statNormal'] as const) {
      while (acc.tickets[grade] > 0) {
        const t = top10()
        if (!t.length) break
        const weak = t[t.length - 1]!
        const keepN = grade === 'statTop' ? 2 : grade === 'statHigh' ? 1 : 0
        const keep = [...STAT_KEYS].sort((a, b) => norm(weak, b) - norm(weak, a)).slice(0, keepN)
        if (!act({ type: 'rerollStats', unitId: weak.id, grade, keep })) break
      }
    }
    // 특수능력 부여
    while (acc.tickets.abilityGrant > 0) {
      const u = top10().find((x) => !x.ability)
      if (!u || !act({ type: 'grantAbility', unitId: u.id })) break
    }
  }
  let playCount = 0
  const attempt = (n: number) => {
    playCount++
    const st = stageDef(n)
    const map = maps[st.mapId]!
    const placements = smartPlace(cfg, map, acc.units)
    if (!Object.keys(placements).length) return false
    const r = judgeStage(cfg, acc, { stageNo: n, placements, seed: rng.int(2 ** 31) + 1 }, rng)
    if (!r.ok) return false
    acc = r.account
    return r.value.cleared
  }
  let firstStuck = 0
  const grindAt: Record<number, number> = {}
  let grindTotal = 0
  let reached = 0
  for (let n = 1; n <= LAST; n++) {
    spend()
    promote(n)
    let ok = attempt(n)
    let grind = 0
    while (!ok && grindTotal < GRIND_MAX) {
      if (!firstStuck) firstStuck = n
      // 가장 높이 깬 탄 다시 깨기 (보상 1/10) → 자원 쓰고 다시 도전
      if (acc.best > 0) attempt(acc.best)
      grind++
      grindTotal++
      spend()
      promote(n)
      ok = attempt(n)
    }
    if (!ok) break
    if (grind) grindAt[n] = grind
    reached = n
  }
  return { firstStuck: firstStuck || LAST + 1, reached, grindTotal, grindAt, gold: acc.gold, units: acc.units.length, best10: top10().map(score), made, firstCommanderAt, plays: playCount }
}

const t0 = Date.now()
const results = []
for (let i = 1; i <= PLAYERS; i++) {
  results.push(play(i))
  if (i % 10 === 0) process.stderr.write(`  ${i}/${PLAYERS}명 (${((Date.now() - t0) / 1000).toFixed(0)}초)\n`)
}
const pct = (xs: number[], p: number) => [...xs].sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor((xs.length - 1) * p))]!
const line = (name: string, xs: number[]) => console.log(`${name.padEnd(26)} 운 나쁜 10%: ${String(pct(xs, 0.1)).padStart(4)} · 보통: ${String(pct(xs, 0.5)).padStart(4)} · 운 좋은 10%: ${String(pct(xs, 0.9)).padStart(4)}`)
console.log(`\n무과금 진행 시뮬레이션 — ${PLAYERS}명 · 다시 깨기 한도 ${GRIND_MAX}번 (${((Date.now() - t0) / 1000).toFixed(0)}초)\n`)
line('처음 막힌 탄 (다시 깨기 없이)', results.map((r) => r.firstStuck))
line(`간 끝 (다시 깨기 ${GRIND_MAX}번까지)`, results.map((r) => r.reached))
line('출전 10명 평균 점수 (끝)', results.map((r) => Math.round(r.best10.reduce((a, b) => a + b, 0) / Math.max(1, r.best10.length))))
line('판 수 (도전 + 다시 깨기)', results.map((r) => r.plays))
line('특수조합: 사령관 만든 수', results.map((r) => r.made.commander))
line('특수조합: 총사령관 만든 수', results.map((r) => r.made.supreme))
line('특수조합: 전설 만든 수', results.map((r) => r.made.legend))
console.log(`첫 사령관(무지개 10 합성)을 만든 사람 ${results.filter((r) => r.firstCommanderAt).length}% · 만든 탄(보통) ${pct(results.filter((r) => r.firstCommanderAt).map((r) => r.firstCommanderAt), 0.5) ?? '-'}`)
// 구간별: 그 탄까지 가는 데 필요했던 다시 깨기 누적 (못 간 사람은 표시)
for (const goal of [40, 50, 60, 70, 80]) {
  const need = results.map((r) => (r.reached >= goal ? Object.entries(r.grindAt).filter(([k]) => Number(k) <= goal).reduce((s, [, v]) => s + v, 0) : Infinity))
  const got = need.filter((x) => Number.isFinite(x)).length
  const fmt = (v: number) => (Number.isFinite(v) ? String(v) : '못 감')
  // 다시 깨기는 적을수록 운이 좋은 것 → 10% 지점이 운 좋은 쪽
  console.log(`${String(goal).padStart(3)}탄까지 다시 깨기 누적   간 사람 ${String(Math.round((got / PLAYERS) * 100)).padStart(3)}% · 운 좋은 10%: ${fmt(pct(need, 0.1)).padStart(4)} · 보통: ${fmt(pct(need, 0.5)).padStart(4)} · 운 나쁜 10%: ${fmt(pct(need, 0.9)).padStart(4)}`)
}
