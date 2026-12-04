/**
 * 전설 1명이 덱을 얼마나 세게 하나 (2026-12-03): 무지개 10명(특수능력 최상급) 중 1명을 전설로 바꿈 → 탄별 깨는 비율
 * 비교: 전설 없음 / 전설(지금) / 전설 + 발동 확률 1.5배
 * 실행: npx vite-node scripts/check-legend.ts   (STAGES, DECKS, SEEDS)
 */
import { ABILITY_KINDS, createRngState, createWave, makeConfig, MAP_DEFS, parseMap, promoteUnit, Rng, rollRoster, runWave, smartPlace, stageDef, statScore, type Ability, type UnitInstance } from '../packages/defense/src/index.ts'
import { topAbilityOf } from '../packages/defense/src/reference.ts'

const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))
const rainbow: UnitInstance[] = []
for (let s = 1; rainbow.length < 200 && s < 4000; s++) for (const u of rollRoster(cfg, createRngState(`rb-${s}`)).units) if (statScore(cfg, { ...u, ability: null }) >= 88) rainbow.push({ ...u, id: `r${rainbow.length}` })
const STAGES = (process.env.STAGES ?? '80,90,100,110,120,130').split(',').map(Number)
const DECKS = Number(process.env.DECKS ?? 12)
const SEEDS = Number(process.env.SEEDS ?? 3)
const rng = new Rng(createRngState('legend-check'))
const kindAt = (i: number) => ABILITY_KINDS[i % ABILITY_KINDS.length]!
const boost = (a: Ability): Ability => (a.chanceBp > 0 ? ({ ...a, chanceBp: Math.min(10_000, Math.round(a.chanceBp * 1.5)) } as Ability) : a)

const decks = Array.from({ length: DECKS }, (_, d) => rainbow.slice(d * 10, d * 10 + 10).map((u, i) => ({ ...u, ability: topAbilityOf(kindAt(d * 7 + i * 3)) })))
const legendFor = (d: number, x15: boolean) => {
  const L = promoteUnit(cfg, rng, 'legend', `L${d}`)
  return x15 ? { ...L, ability: boost(L.ability!) } : L
}
const sets: Record<string, UnitInstance[][]> = {
  '무지개 10': decks,
  '전설 1 + 무지개 9': decks.map((dk, d) => [legendFor(d, false), ...dk.slice(1)]),
  '전설(확률1.5배)': decks.map((dk, d) => [{ ...legendFor(d, false), ability: boost(legendFor(d, false).ability!) }, ...dk.slice(1)]),
  '무지개 전원 확률1.5배': decks.map((dk) => dk.map((u) => ({ ...u, ability: boost(u.ability!) }))),
}
// 같은 덱 d 의 전설 두 줄이 같은 능력이 되도록 rng 를 쓰지 않는 쪽으로 다시 맞춤
const legends = decks.map((_, d) => promoteUnit(cfg, new Rng(createRngState(`L-${d}`)), 'legend', `L${d}`))
sets['전설 1 + 무지개 9'] = decks.map((dk, d) => [legends[d]!, ...dk.slice(1)])
sets['전설(확률1.5배)'] = decks.map((dk, d) => [{ ...legends[d]!, ability: boost(legends[d]!.ability!) }, ...dk.slice(1)])

console.log(`덱 ${DECKS}개 × 판 ${SEEDS}번 (무지개 특수능력 최상급, 종류 섞음)`)
console.log('덱'.padEnd(18) + STAGES.map((n) => `${n}탄`.padStart(6)).join(''))
for (const [name, ds] of Object.entries(sets)) {
  const cells = STAGES.map((n) => {
    const st = stageDef(n)
    const map = maps[st.mapId]!
    let c = 0
    let t = 0
    for (const ros of ds) {
      const p = smartPlace(cfg, map, ros)
      for (let s = 1; s <= SEEDS; s++) {
        t++
        if (runWave(createWave(cfg, map, st, ros, p, cfg.startLives, s * 7919 + n)).cleared) c++
      }
    }
    return `${Math.round((c / t) * 100)}%`.padStart(6)
  })
  console.log(name.padEnd(18 - [...name].length + name.length - name.length) + cells.join(''))
}
