/**
 * 능력치 점수 실측 (2026-12-04): 조합 900개마다 같은 병사 10명 덱(특수능력 없음)으로 1~100탄 × 판 3번 깬 수 → JSON 한 줄씩.
 * 실행(4개로 나눠 동시에): for i in 0 1 2 3; do npx vite-node scripts/measure-stat-score.ts $i 4 > m$i.jsonl & done; wait; cat m*.jsonl | sort > scripts/data/stat-score-measured.jsonl
 * 결과로 gen-stat-score.ts 의 계수를 맞춤 (ln(깬 수 + 10) 최소제곱, 2026-12-04 값은 그 파일 위쪽). 탄 체력 표(stageHp.ts)가 크게 바뀌면 다시 재 볼 것
 */
import { createWave, makeConfig, MAP_DEFS, parseMap, runWave, smartPlace, stageDefWithHp, stageHpBp, type UnitInstance } from '../packages/defense/src/index.ts'
const [shard = 0, shards = 1] = process.argv.slice(2).map(Number)
const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const stages = Array.from({ length: 100 }, (_, i) => stageDefWithHp(i + 1, stageHpBp(i + 1)))
const combos: number[][] = []
for (const atk of [10, 15, 20, 25, 30]) for (const attackSpeed of [1, 2, 3, 4, 5]) for (const agility of [5, 6, 7, 8, 9, 10]) for (const range of [1, 2]) for (const resist of [1, 5, 10]) combos.push([atk, attackSpeed, agility, range, resist])
combos.forEach(([atk, attackSpeed, agility, range, resist], idx) => {
  if (idx % shards !== shard) return
  const dk = Array.from({ length: 10 }, (_, i) => ({ id: 'u' + i, image: 'a', atk, range, attackSpeed, agility, resist, ability: null }) as UnitInstance)
  let c = 0
  for (const s of stages) {
    const map = maps[s.mapId]!
    const p = smartPlace(cfg, map, dk)
    for (let k = 1; k <= 3; k++) if (runWave(createWave(cfg, map, s, dk, p, cfg.startLives, k * 7919 + s.stage)).cleared) c++
  }
  console.log(JSON.stringify({ atk, attackSpeed, agility, range, resist, cleared: c / 3 }))
})
