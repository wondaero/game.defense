/**
 * 슬라임 기술 하나가 얼마나 센지 (2026-12-02, 차원이동 조정 때 만듦).
 * 그 기술이 붙은 탄마다 "기술 있음 / 기술 뺌" 으로 깨는 비율을 비교하고, 옆 탄(기술 없는 탄)과도 견줌.
 * 덱 = 특수능력 없는 무지개(점수 88~100) · 보라(78~87) 각 8개 × 판 4번.
 *
 * 실행: npx vite-node scripts/check-mskill.ts [기술=portal] [처음 탄=10] [끝 탄=100]
 *   예) npx vite-node scripts/check-mskill.ts portal 50 90
 * 기술 이름은 stages.ts 의 MonsterAbilityKind (portal · siren · banana · safeZone · freeze …)
 * 숫자를 바꿔 보려면 그 기술의 상수(PORTAL_MAX 등)를 잠깐 고쳐서 돌리고 → 정해지면 npm run calibrate
 */
import { createRngState, createWave, makeConfig, MAP_DEFS, MONSTER_ABILITY_KINDS, parseMap, rollRoster, runWave, smartPlace, stageDef, stageDefWithHp, stageHpBp, statScore, type MonsterAbilityKind, type StageDef, type UnitInstance } from '../packages/defense/src/index.ts'

const [kindArg = 'portal', fromArg = '10', toArg = '100'] = process.argv.slice(2)
const KIND = kindArg as MonsterAbilityKind
if (!MONSTER_ABILITY_KINDS.includes(KIND)) {
  console.error(`모르는 기술: ${kindArg} (있는 것: ${MONSTER_ABILITY_KINDS.join(' · ')})`)
  process.exit(1)
}
const FROM = Number(fromArg)
const TO = Number(toArg)

const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const pick = (lo: number, hi: number, want: number) => {
  const out: UnitInstance[] = []
  for (let s = 1; out.length < want && s < 20000; s++) {
    for (const u of rollRoster(cfg, createRngState('mskill-' + s)).units) {
      const v = { ...u, ability: null }
      const sc = statScore(cfg, v)
      if (sc >= lo && sc < hi && out.length < want) out.push({ ...v, id: 'p' + lo + '-' + out.length })
    }
  }
  return out
}
const DECKS = 8
const SEEDS = 4
const decksOf = (src: UnitInstance[]) => Array.from({ length: DECKS }, (_, d) => src.slice(d * 10, d * 10 + 10))
const sets = { 무지개: decksOf(pick(88, 101, DECKS * 10)), 보라: decksOf(pick(78, 88, DECKS * 10)) }

const has = (st: StageDef) => Object.values(st.monsters).some((m) => m.abilities.includes(KIND))
const without = (st: StageDef): StageDef => ({ ...st, monsters: Object.fromEntries(Object.entries(st.monsters).map(([k, m]) => [k, { ...m, abilities: m.abilities.filter((a) => a !== KIND) }])) as StageDef['monsters'] })

function rate(st: StageDef, decks: UnitInstance[][]) {
  const map = maps[st.mapId]!
  let c = 0
  let t = 0
  for (const dk of decks) {
    const p = smartPlace(cfg, map, dk)
    for (let s = 1; s <= SEEDS; s++) {
      t++
      if (runWave(createWave(cfg, map, st, dk, p, cfg.startLives, s * 7919 + st.stage)).cleared) c++
    }
  }
  return String(Math.round((c / t) * 100)).padStart(3) + '%'
}

console.log(`슬라임 기술 ${KIND} · ${FROM}~${TO}탄 · 특수능력 없는 덱 ${DECKS}개 × 판 ${SEEDS}번 (◉ = 이 기술이 붙은 탄: 있음 → 뺐을 때)`)
for (let n = FROM; n <= TO; n++) {
  const st = stageDefWithHp(n, stageHpBp(n))
  const on = has(stageDef(n))
  const cols = Object.entries(sets).map(([name, d]) => `${name} ${rate(st, d)}${on ? ` → ${rate(without(st), d)}` : ''}`)
  console.log(`${String(n).padStart(3)}탄 ${on ? '◉' : ' '} ${cols.join('  ·  ')}`)
}
