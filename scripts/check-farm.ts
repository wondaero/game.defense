/**
 * 골드 벌이 점검 (2026-12-03): "다음 탄을 1명만 놓고 일부러 지기" vs "깬 탄 다시 깨기" — 1분당 골드
 * 실행: npx vite-node scripts/check-farm.ts
 */
import { createRngState, createWave, makeConfig, MAP_DEFS, parseMap, rollRoster, runWave, smartPlace, stageDef, stageGold, statScore, type UnitInstance } from '../packages/defense/src/index.ts'

const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const rainbow: UnitInstance[] = []
for (let s = 1; rainbow.length < 10 && s < 4000; s++) for (const u of rollRoster(cfg, createRngState(`rb-${s}`)).units) if (statScore(cfg, { ...u, ability: null }) >= 88) rainbow.push({ ...u, id: `r${rainbow.length}` })
const tps = cfg.tickRate

function run(n: number, ros: UnitInstance[]) {
  const st = stageDef(n)
  const map = maps[st.mapId]!
  const p = smartPlace(cfg, map, ros)
  const sim = createWave(cfg, map, st, ros, p, cfg.startLives, 7919 + n)
  const r = runWave(sim)
  return { cleared: r.cleared, stars: r.stars, sec: sim.tick / tps }
}
console.log('탄  | 1명으로 지기: 걸린 초 · 골드 · 1분당 | 무지개 10명 다시 깨기: 초 · 별 · 골드 · 1분당')
for (const n of [10, 20, 30, 40, 50, 60]) {
  const f = run(n, rainbow.slice(0, 1))
  const fg = stageGold(n, 0, false)
  const c = run(n, rainbow)
  const cg = stageGold(n, c.stars, true)
  console.log(`${n}`.padStart(3) + ` | ${f.cleared ? '깸?!' : '짐'} ${f.sec.toFixed(0)}초 · ${fg} · ${Math.round((fg * 60) / f.sec)}` + `   | ${c.sec.toFixed(0)}초 · ★${c.stars} · ${cg} · ${Math.round((cg * 60) / c.sec)}`)
}
