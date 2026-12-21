/**
 * 기술·규칙을 바꾼 뒤 한 번에 (2026-12-21 사용자: 단계 줄이기)
 *
 *   npm run balance            탄 체력 다시 맞추기(calibrate) → 덱별 어디까지 가나(SIM=1) → 마지막 커밋과 전/후 비교
 *   npm run balance -- --skip  calibrate 없이 비교만
 *
 * "전" = 마지막 커밋의 scripts/data/curve.txt · stageHp.ts (예전처럼 따로 작업 폴더를 만들어 돌릴 필요 없음)
 * 결과는 scripts/data/curve.txt 에 저장 → 같이 커밋하면 다음 비교의 기준이 됨
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const CURVE = join(ROOT, 'scripts', 'data', 'curve.txt')
const HP = 'packages/defense/src/stageHp.ts'
const t0 = Date.now()
const git = (args: string[]) => { const r = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' }); return r.status === 0 ? r.stdout : null }
const step = (s: string) => process.stderr.write(`· ${s} …\n`)

// 1. 탄 체력 다시 맞추기
if (!process.argv.includes('--skip')) {
  step('탄 체력 다시 맞추기 (npm run calibrate, 1분 안팎)')
  const r = spawnSync(process.execPath, [join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs'), 'scripts/calibrate.ts'], { cwd: ROOT, encoding: 'utf8' })
  if (r.status !== 0) { console.error(r.stdout, r.stderr); process.exit(1) }
}

// 2. 탄 체력 표 바뀐 곳
const nums = (src: string | null, name: string) => {
  const m = src?.match(new RegExp(`export const ${name}[^=]*=\\s*\\[([^\\]]*)\\]`))
  return m ? m[1]!.split(',').map((x) => Number(x.trim())).filter((x) => Number.isFinite(x)) : []
}
const before = git(['show', `HEAD:${HP}`])
const now = readFileSync(join(ROOT, HP), 'utf8')
for (const name of ['STAGE_HP_BP', 'BOSS_HP_BP']) {
  const a = nums(before, name)
  const b = nums(now, name)
  const ch = b.map((v, i) => ({ n: name === 'BOSS_HP_BP' ? (i + 1) * 10 : i + 1, a: a[i] ?? 0, b: v })).filter((x) => x.a !== x.b)
  const pct = (x: { a: number; b: number }) => (x.a ? ((x.b - x.a) / x.a) * 100 : 0)
  const big = [...ch].sort((x, y) => Math.abs(pct(y)) - Math.abs(pct(x))).slice(0, 6)
  console.log(`[${name === 'STAGE_HP_BP' ? '탄 체력' : '보스 체력'}] 마지막 커밋 대비 바뀐 탄 ${ch.length}개${big.length ? ' · 크게 바뀐 탄: ' + big.map((x) => `${x.n}탄 ${pct(x) >= 0 ? '+' : ''}${pct(x).toFixed(0)}%`).join(' · ') : ''}`)
}

// 3. 덱별 어디까지 가나
step('덱별 어디까지 가나 (SIM=1, 10초 안팎)')
const v = spawnSync(process.execPath, [join(ROOT, 'node_modules', 'vitest', 'vitest.mjs'), 'run', 'packages/defense/test/sim.test.ts', '-t', '난이도 곡선'], { cwd: ROOT, encoding: 'utf8', env: { ...process.env, SIM: '1' } })
const lines = (v.stdout + v.stderr).split('\n').filter((l) => /탄까지 연속/.test(l)).map((l) => l.trim())
if (!lines.length) { console.error('SIM 결과를 못 읽음\n', v.stdout, v.stderr); process.exit(1) }
const old = (git(['show', 'HEAD:scripts/data/curve.txt']) ?? (existsSync(CURVE) ? readFileSync(CURVE, 'utf8') : '')).split('\n').filter(Boolean)
const parse = (l: string) => { const m = l.match(/^(.*?): (\d+)탄까지 연속 \(1~100탄 중 (\d+)개 깸\)/); return m ? { name: m[1]!, run: Number(m[2]), won: Number(m[3]) } : null }
const prev = new Map(old.map(parse).filter((x) => x).map((x) => [x!.name, x!]))
const w = Math.max(...lines.map((l) => parse(l)?.name.length ?? 0))
console.log(`\n[덱별 몇 탄까지 연속 (1~100탄 중 깬 수)]  마지막 커밋 → 지금${prev.size ? '' : '   (기준 없음 — 이번 결과를 커밋하면 다음부터 비교)'}`)
let sumA = 0, sumB = 0
for (const l of lines) {
  const p = parse(l)
  if (!p) continue
  const a = prev.get(p.name)
  const d = a ? p.run - a.run : 0
  if (a) { sumA += a.run; sumB += p.run }
  console.log(`  ${p.name.padEnd(w)}  ${a ? `${String(a.run).padStart(3)} (${String(a.won).padStart(3)}) → ` : ''}${String(p.run).padStart(3)} (${String(p.won).padStart(3)})${a && d ? `  ${d > 0 ? '+' : ''}${d}` : ''}`)
}
if (prev.size) console.log(`  연속 합계 ${sumA} → ${sumB} (${sumB - sumA >= 0 ? '+' : ''}${sumB - sumA})`)
mkdirSync(dirname(CURVE), { recursive: true })
writeFileSync(CURVE, lines.join('\n') + '\n')
console.log(`\n${((Date.now() - t0) / 1000).toFixed(0)}초 · 결과 저장 scripts/data/curve.txt (커밋하면 다음 비교 기준)`)
