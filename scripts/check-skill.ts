/**
 * 기술 하나 밸런스 보기 — 명령 한 줄 (2026-12-21 사용자: "시뮬레이션 간소화, 명령 치고 도는 단계도 줄이기")
 *
 *   npm run skill -- <기술> [키=값,값 …]
 *
 * <기술> = 슬라임 기술(portal · 차원이동 …) / 병사 특수능력(stun · 스턴 …) / 사령관 단어(CRITICAL …)
 *          영어 이름·한글 이름 모두 됨. 슬라임·병사에 같은 이름이 있으면(scatter) 둘 다 봄. m:scatter / s:scatter 로 하나만
 * 키=값 (임시 수치 — 코드 안 고치고 돌려 봄, 쉼표로 여러 개 = 칸마다 비교)
 *   슬라임: chance=1000 (확률 bp) · cd=5000 (쿨 ms) · dur=2000 (지속 ms) · uses=1 (마리당 횟수)
 *   병사:   그 능력의 값 이름 그대로 (chanceBp=1000 · durationMs=1500 · count=2 …), 몇 명이 가질지는 n=2,10
 *   공통:   seeds=4 (판 수) · decks=6 (덱 수) · stages=40,55,70 (탄 직접 고르기)
 *
 * 하는 일 (사람이 할 일 없음 — 탄 고르기 · 비교할 다른 기술 · 병렬 실행 모두 자동)
 *  1. 덱별로 "기술 없이 40% 근처를 깨는 탄" 8개를 골라 둠 (엔진이 바뀌면 다시, 아니면 scripts/data/skill-rank.json 재사용)
 *  2. 그 탄들에서 기술 없음 / 지금 수치 / 임시 수치 를 덱 종류별로 비교
 *     슬라임 = 모든 슬라임에 붙임(가장 센 경우) + 실제로 그 기술이 붙은 탄에서 뺐을 때와 비교
 *     병사   = n명이 그 능력을 가짐 / 단어 = 그 단어가 늘 켜진 덱
 *  3. 같은 방법으로 잰 다른 기술 전부와 순위 비교 (처음 한 번만 다 돌리고 저장해 둠)
 *  CPU 코어 수만큼 나눠 돌림 (일꾼 = 같은 파일을 SKILL_WORKER 로 다시 띄움)
 *
 * 그 밖: npm run skill -- --rank   (모든 기술 순위표만, --fresh 를 붙이면 저장값 무시하고 다시)
 */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { cpus, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  ABILITY_KINDS, ABILITY_NAMES, createRngState, createWave, makeConfig, MAP_DEFS, MONSTER_ABILITIES, MONSTER_ABILITY_KINDS, NOT_FOR_BOSS, parseMap, placeLetters,
  promoteUnit, Rng, rollAbility, rollRoster, runWave, smartPlace, stageDef, stageDefWithHp, stageHpBpBig, statScore, WORDS, REWARD_WORDS,
  type Ability, type AbilityKind, type MonsterAbilityKind, type StageDef, type UnitInstance, type WordKind,
} from '../packages/defense/src/index.ts'

const HERE = dirname(fileURLToPath(import.meta.url))
const ROOT = join(HERE, '..')
const RANK_FILE = join(HERE, 'data', 'skill-rank.json')
const cfg = makeConfig()
const maps = Object.fromEntries(MAP_DEFS.map((d) => [d.id, parseMap(d)]))

// ───────────────────────── 덱 ─────────────────────────
type SetId = 'plain' | 'ability' | 'word'
const SET_NAME: Record<SetId, string> = { plain: '무지개 (능력 없음)', ability: '무지개 (능력 무작위)', word: '사령관 단어 덱 (CRITICAL+BUFF)' }
const LETTERS = 'CRITICALBU'
const WORD_STRUCTURES = [{ id: 'st1', letter: 'F' }, { id: 'st2', letter: 'F' }]

function makeDecks(set: SetId, decks: number): UnitInstance[][] {
  if (set === 'word') {
    return Array.from({ length: decks }, (_, d) => [...LETTERS].map((l, i) => ({ ...promoteUnit(cfg, new Rng(createRngState(`sk-cmd-${d}-${i}`)), 'supreme', `c${d}-${i}`), ability: null, letter: l })))
  }
  const rb: UnitInstance[] = []
  for (let s = 1; rb.length < decks * 10 && s < 20000; s++) {
    for (const u of rollRoster(cfg, createRngState(`sk-rb-${s}`)).units) {
      if (rb.length < decks * 10 && statScore(cfg, { ...u, ability: null }) >= 88) rb.push({ ...u, ability: null, letter: undefined, id: `r${rb.length}` })
    }
  }
  const rng = new Rng(createRngState('sk-ab'))
  return Array.from({ length: decks }, (_, d) => rb.slice(d * 10, d * 10 + 10).map((u) => (set === 'ability' ? { ...u, ability: rollAbility(rng) } : u)))
}

/** 그 종류의 "보통 값" 능력 (탄마다 같은 값이 나오게 유닛 id 로 굴림) + 임시 수치 */
function abilityOf(kind: AbilityKind, id: string, over: Record<string, number>): Ability {
  const rng = new Rng(createRngState(`sk-abil-${kind}-${id}`))
  let a = rollAbility(rng)
  for (let i = 0; a.kind !== kind && i < 100_000; i++) a = rollAbility(rng)
  return { ...a, ...over } as Ability
}

// ───────────────────────── 일 (한 탄 × 한 덱 묶음) ─────────────────────────
type Target =
  | { type: 'none' }
  | { type: 'monster'; kind: MonsterAbilityKind; over: Record<string, number>; mode: 'force' | 'natural-on' | 'natural-off' }
  | { type: 'soldier'; kind: AbilityKind; over: Record<string, number>; n: number }
  | { type: 'word'; word: WordKind }
/** hpMul = 탄 체력 배율 bp (10000 = 그대로) — 덱이 너무 세서 40% 근처 탄이 없을 때 체력을 올려 맞춤 */
interface Job { set: SetId; stage: number; target: Target; decks: number; seeds: number; hpMul?: number }

const MON_KEY: Record<string, keyof (typeof MONSTER_ABILITIES)[MonsterAbilityKind]> = { chance: 'chanceBp', cd: 'cooldownMs', dur: 'durationMs', uses: 'uses' }
function withMonsterOver<T>(kind: MonsterAbilityKind, over: Record<string, number>, f: () => T): T {
  const def = MONSTER_ABILITIES[kind] as unknown as Record<string, number>
  const saved = { ...def }
  for (const [k, v] of Object.entries(over)) def[MON_KEY[k] ?? k] = v
  try { return f() } finally { Object.assign(def, saved) }
}

const sortAbilities = (xs: MonsterAbilityKind[]) => MONSTER_ABILITY_KINDS.filter((a) => xs.includes(a))
function stageFor(n: number, t: Target, hpMul = 10_000): StageDef {
  const natural = t.type === 'monster' && t.mode !== 'force'
  const st = hpMul !== 10_000 && !natural ? stageDefWithHp(n, (stageHpBpBig(n) * BigInt(hpMul)) / 10_000n) : stageDef(n)
  if (t.type !== 'monster' || t.mode === 'natural-on') return st
  const monsters = Object.fromEntries(Object.entries(st.monsters).map(([id, m]) => {
    if (t.mode === 'natural-off') return [id, { ...m, abilities: m.abilities.filter((a) => a !== t.kind) }]
    if (id === 'boss' && NOT_FOR_BOSS.includes(t.kind)) return [id, m]
    return [id, { ...m, abilities: sortAbilities([...m.abilities, t.kind]) }]
  }))
  return { ...st, monsters } as StageDef
}

const deckCache = new Map<string, UnitInstance[][]>()
/** 한 일의 결과: [깬 판 수, 진행도 합(판마다 깨면 1000, 못 깨면 나온 슬라임 중 처리한 ‰)] — 진행도는 깸/못 깸보다 흔들림이 적어 순위에 씀 */
type Res = [number, number]
function runJob(j: Job): Res {
  const key = `${j.set}-${j.decks}`
  if (!deckCache.has(key)) deckCache.set(key, makeDecks(j.set, j.decks))
  let decks = deckCache.get(key)!
  const t = j.target
  if (t.type === 'soldier') decks = decks.map((dk) => dk.map((u, i) => (i < t.n ? { ...u, ability: abilityOf(t.kind, u.id, t.over) } : u)))
  const st = stageFor(j.stage, t, j.hpMul)
  const map = maps[st.mapId]!
  const go = () => {
    let c = 0
    let pr = 0
    for (const dk of decks) {
      let p = smartPlace(cfg, map, dk)
      const structures = j.set === 'word' ? WORD_STRUCTURES : []
      if (j.set === 'word') p = placeLetters(map, p, dk.map((u) => u.letter!), structures)
      for (let s = 1; s <= j.seeds; s++) {
        const w = createWave(cfg, map, st, dk, p, cfg.startLives, s * 7919 + j.stage, structures)
        if (t.type === 'word') w.words = [t.word]
        const r = runWave(w)
        if (r.cleared) c++
        // 못 깼으면 "나온 슬라임 중 처리한 비율" (분열 새끼를 세지 않게 잡은 수 대신 나온 순서로)
        pr += r.cleared ? 1000 : Math.max(0, Math.min(999, Math.floor(((w.spawnIdx - w.monsters.length) * 1000) / Math.max(1, w.spawns.length))))
      }
    }
    return [c, pr] as Res
  }
  return t.type === 'monster' ? withMonsterOver(t.kind, t.over, go) : go()
}

// ───────────────────────── 일꾼으로 나눠 돌리기 ─────────────────────────
if (process.env.SKILL_WORKER) {
  const [i, n] = process.env.SKILL_WORKER.split('/').map(Number) as [number, number]
  const jobs = JSON.parse(readFileSync(process.env.SKILL_JOBS!, 'utf8')) as Job[]
  const out: [number, Res][] = []
  jobs.forEach((j, k) => { if (k % n === i) out.push([k, runJob(j)]) })
  process.stdout.write('@@' + JSON.stringify(out) + '\n')
  process.exit(0)
}

async function runJobs(jobs: Job[], label: string): Promise<Res[]> {
  if (!jobs.length) return []
  const waves = jobs.reduce((s, j) => s + j.decks * j.seeds, 0)
  const workers = Math.max(1, Math.min(cpus().length, Math.ceil(waves / 300)))
  const t0 = Date.now()
  process.stderr.write(`  · ${label}: 판 ${waves}개를 ${workers}곳에서 …`)
  const res: Res[] = new Array(jobs.length).fill([0, 0])
  if (workers === 1) {
    jobs.forEach((j, k) => { res[k] = runJob(j) })
  } else {
    const file = join(tmpdir(), `skill-jobs-${process.pid}-${Date.now()}.json`)
    writeFileSync(file, JSON.stringify(jobs))
    const bin = join(ROOT, 'node_modules', 'vite-node', 'vite-node.mjs')
    await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<void>((ok, bad) => {
      const p = spawn(process.execPath, [bin, fileURLToPath(import.meta.url)], { cwd: ROOT, env: { ...process.env, SKILL_WORKER: `${i}/${workers}`, SKILL_JOBS: file }, stdio: ['ignore', 'pipe', 'inherit'] })
      let buf = ''
      p.stdout.on('data', (d) => (buf += d))
      p.on('exit', (code) => {
        const line = buf.split('\n').find((l) => l.startsWith('@@'))
        if (code !== 0 || !line) return bad(new Error(`일꾼 ${i} 실패 (코드 ${code})`))
        for (const [k, c] of JSON.parse(line.slice(2)) as [number, Res][]) res[k] = c
        ok()
      })
    })))
  }
  process.stderr.write(` ${((Date.now() - t0) / 1000).toFixed(1)}초\n`)
  return res
}

// ───────────────────────── 탄 고르기 · 순위 저장 ─────────────────────────
const DEF = { decks: 8, seeds: 5 }
const SETS: SetId[] = ['plain', 'ability', 'word']
const CANDIDATES = [...Array.from({ length: 31 }, (_, i) => 10 + i * 5), ...Array.from({ length: 14 }, (_, i) => 170 + i * 10)] // 10 ~ 160 (5탄마다) · 170 ~ 300 (10탄마다, 사령관 덱용)
const TARGET_PCT = 40
const PICK = 8

/** 엔진·탄 표가 바뀌었는지 (packages/defense/src 전체) */
function engineHash(): string {
  const dir = join(ROOT, 'packages', 'defense', 'src')
  const h = createHash('sha1')
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts')).sort()) h.update(f).update(readFileSync(join(dir, f)))
  return h.digest('hex').slice(0, 12)
}
/** [깨는 비율 %, 진행도 %] */
type Score = [number, number]
interface Rank {
  hash: string
  date: string
  stages: Record<SetId, number[]>
  hpMul: Record<SetId, number>
  base: Record<SetId, Score>
  monster: Record<string, Record<SetId, Score>>
  soldier: Record<string, Record<'2' | '10', Score>>
  word: Record<string, Score>
}
const today = () => new Date().toISOString().slice(0, 10)
/** 일 결과를 이름표별로 모아 [깸 %, 진행도 %] */
function collect(tags: string[], res: Res[], per: number): Map<string, Score> {
  const acc = new Map<string, [number, number, number]>()
  tags.forEach((t, k) => { const a = acc.get(t) ?? [0, 0, 0]; a[0] += res[k]![0]; a[1] += res[k]![1]; a[2] += per; acc.set(t, a) })
  return new Map([...acc].map(([t, [c, p, n]]) => [t, [(c / n) * 100, p / n / 10] as Score]))
}
const sub = (a: Score, b: Score): Score => [a[0] - b[0], a[1] - b[1]]
const avgScore = (xs: Score[]): Score => [xs.reduce((s, x) => s + x[0], 0) / xs.length, xs.reduce((s, x) => s + x[1], 0) / xs.length]

async function loadRank(fresh: boolean, want: { monster: string[]; soldier: string[]; word: string[] }): Promise<Rank> {
  const hash = engineHash()
  let r: Rank | null = !fresh && existsSync(RANK_FILE) ? (JSON.parse(readFileSync(RANK_FILE, 'utf8')) as Rank) : null
  if (r && (r.hash !== hash || !r.hpMul)) {
    process.stderr.write(`엔진이 바뀌어서 탄 고르기·순위를 다시 잽니다 (처음 한 번 1~3분, 그다음부턴 저장값 사용)\n`)
    r = null
  }
  const per = DEF.decks * DEF.seeds
  if (!r) {
    const scan = async (want: Record<SetId, number[]>, label: string) => {
      const jobs = SETS.flatMap((set) => want[set].map((stage) => ({ set, stage, target: { type: 'none' } as Target, ...DEF })))
      const res = await runJobs(jobs, label)
      return Object.fromEntries(SETS.map((set) => [set, want[set].map((stage) => { const k = jobs.findIndex((j) => j.set === set && j.stage === stage); return { stage, s: [(res[k]![0] / per) * 100, res[k]![1] / per / 10] as Score } })])) as Record<SetId, { stage: number; s: Score }[]>
    }
    const coarse = await scan({ plain: CANDIDATES, ability: CANDIDATES, word: CANDIDATES }, '덱마다 알맞은 탄 고르기')
    // 깨는 비율이 40% 를 건너뛰는 곳(예: 150탄 100% → 155탄 0%)은 그 사이를 1탄씩 더 봄
    const fine = {} as Record<SetId, number[]>
    for (const set of SETS) {
      const r = coarse[set]
      fine[set] = []
      for (let i = 0; i + 1 < r.length; i++) if (r[i]!.s[0] >= TARGET_PCT && r[i + 1]!.s[0] < TARGET_PCT) for (let n = r[i]!.stage + 1; n < r[i + 1]!.stage; n++) fine[set].push(n)
    }
    const more = await scan(fine, '경계 사이 1탄씩')
    const stages = {} as Rank['stages']
    const base = {} as Rank['base']
    const hpMul = {} as Rank['hpMul']
    for (const set of SETS) {
      const rows = [...coarse[set], ...more[set]]
      const near = (a: { s: Score }, b: { s: Score }) => Math.abs(a.s[0] - TARGET_PCT) - Math.abs(b.s[0] - TARGET_PCT)
      const pick = rows.filter((x) => x.s[0] >= 10 && x.s[0] <= 85).sort(near).slice(0, PICK)
      if (pick.length >= 4) {
        stages[set] = pick.map((x) => x.stage).sort((a, b) => a - b)
        base[set] = avgScore(pick.map((x) => x.s))
        hpMul[set] = 10_000
        continue
      }
      // 40% 근처 탄이 없음 (덱이 어느 탄에서 100% → 0% 로 뚝 떨어짐) → 아직 깨는 가장 높은 탄들(보스 탄 빼고)의 체력을 올려 40% 에 맞춤
      const top = rows.filter((x) => x.s[0] >= TARGET_PCT && x.stage % 10 !== 0).sort((a, b) => b.stage - a.stage).slice(0, PICK).map((x) => x.stage).sort((a, b) => a - b)
      const at = async (mul: number) => {
        const jobs = top.map((stage) => ({ set, stage, target: { type: 'none' } as Target, ...DEF, hpMul: mul }))
        const res = await runJobs(jobs, `${SET_NAME[set]} 체력 ×${(mul / 10_000).toFixed(2)}`)
        return avgScore(res.map((x) => [(x[0] / per) * 100, x[1] / per / 10] as Score))
      }
      let lo = 10_000
      let hi = 20_000
      let hiScore = await at(hi)
      while (hiScore[0] >= TARGET_PCT && hi < 10_000 * 256) { lo = hi; hi *= 2; hiScore = await at(hi) }
      let best = { mul: hi, s: hiScore }
      for (let k = 0; k < 5; k++) {
        const mid = Math.round(Math.sqrt(lo * hi))
        const m = await at(mid)
        if (Math.abs(m[0] - TARGET_PCT) < Math.abs(best.s[0] - TARGET_PCT)) best = { mul: mid, s: m }
        if (m[0] >= TARGET_PCT) lo = mid
        else hi = mid
      }
      stages[set] = top
      base[set] = best.s
      hpMul[set] = best.mul
    }
    r = { hash, date: today(), stages, hpMul, base, monster: {}, soldier: {}, word: {} }
  }
  const rank = r
  // 모자란 기술만 잼
  const jobs: Job[] = []
  const tags: string[] = []
  for (const kind of want.monster) if (!rank.monster[kind]) for (const set of SETS) for (const stage of rank.stages[set]) { jobs.push({ set, stage, target: { type: 'monster', kind: kind as MonsterAbilityKind, over: {}, mode: 'force' }, ...DEF, hpMul: rank.hpMul[set] }); tags.push(`m|${kind}|${set}`) }
  for (const kind of want.soldier) if (!rank.soldier[kind]) for (const n of [2, 10]) for (const stage of rank.stages.plain) { jobs.push({ set: 'plain', stage, target: { type: 'soldier', kind: kind as AbilityKind, over: {}, n }, ...DEF }); tags.push(`s|${kind}|${n}`) }
  for (const w of want.word) if (!rank.word[w]) for (const stage of rank.stages.plain) { jobs.push({ set: 'plain', stage, target: { type: 'word', word: w as WordKind }, ...DEF }); tags.push(`w|${w}`) }
  if (jobs.length) {
    const res = await runJobs(jobs, `다른 기술 ${new Set(tags.map((t) => t.split('|').slice(0, 2).join('|'))).size}가지 순위 재기 (엔진이 바뀐 뒤 처음 한 번만)`)
    for (const [t, sc] of collect(tags, res, per)) {
      const [type, kind, s] = t.split('|') as [string, string, string]
      if (type === 'm') (rank.monster[kind] ??= {} as Record<SetId, Score>)[s as SetId] = sc
      else if (type === 's') (rank.soldier[kind] ??= {} as Record<'2' | '10', Score>)[s as '2' | '10'] = sc
      else rank.word[kind] = sc
    }
    rank.date = today()
    mkdirSync(dirname(RANK_FILE), { recursive: true })
    writeFileSync(RANK_FILE, JSON.stringify(rank) + '\n')
  }
  return rank
}

// ───────────────────────── 이름 해석 · 임시 수치 ─────────────────────────
type Found = { type: 'monster'; kind: MonsterAbilityKind } | { type: 'soldier'; kind: AbilityKind } | { type: 'word'; word: WordKind }
function resolve(arg: string): Found[] {
  const [pre, name] = arg.includes(':') ? (arg.split(':') as [string, string]) : ['', arg]
  const low = name.toLowerCase()
  const out: Found[] = []
  if (pre !== 's') for (const k of MONSTER_ABILITY_KINDS) if (k.toLowerCase() === low || MONSTER_ABILITIES[k].name === name) out.push({ type: 'monster', kind: k })
  if (pre !== 'm') for (const k of ABILITY_KINDS) if (k.toLowerCase() === low || ABILITY_NAMES[k] === name) out.push({ type: 'soldier', kind: k })
  for (const w of WORDS) if (w.toLowerCase() === low && !REWARD_WORDS.includes(w)) out.push({ type: 'word', word: w })
  return out
}
function variants(over: Record<string, number[]>): Record<string, number>[] {
  let out: Record<string, number>[] = [{}]
  for (const [k, vs] of Object.entries(over)) out = out.flatMap((o) => vs.map((v) => ({ ...o, [k]: v })))
  return out.slice(0, 8)
}
const label = (o: Record<string, number>) => Object.entries(o).map(([k, v]) => `${k}=${v}`).join(' ') || '지금 수치'

// ───────────────────────── 출력 도우미 ─────────────────────────
const f1 = (x: number) => x.toFixed(1).padStart(5)
const diff = (x: number) => (x >= 0 ? '+' : '') + x.toFixed(1)
/** "깸 41.0 · 진행 78.3" */
const sc = (s: Score) => `${f1(s[0])} · ${f1(s[1])}`
/** "+3.1 · +1.2" */
const scd = (s: Score) => `${diff(s[0]).padStart(5)} · ${diff(s[1]).padStart(5)}`
const wcount = (s: string) => [...s].reduce((n, ch) => n + (/[\u1100-\u11ff\u3130-\u318f\uac00-\ud7a3]/.test(ch) ? 2 : 1), 0)
const pad = (s: string, w: number) => s + ' '.repeat(Math.max(0, w - wcount(s)))
function table(head: string[], rows: string[][]) {
  const w = head.map((h, i) => Math.max(wcount(h), ...rows.map((r) => wcount(r[i] ?? ''))))
  console.log('  ' + head.map((h, i) => pad(h, w[i]!)).join('  '))
  for (const r of rows) console.log('  ' + r.map((c, i) => pad(c, w[i]!)).join('  '))
}
function ranking(title: string, rows: { name: string; d: Score; me?: boolean }[], strongFirst: 'low' | 'high') {
  rows.sort((a, b) => (strongFirst === 'low' ? a.d[1] - b.d[1] : b.d[1] - a.d[1]))
  console.log(`\n${title}`)
  rows.forEach((x, i) => console.log(`  ${String(i + 1).padStart(2)}. ${pad(x.name + (x.me ? ' ◀' : ''), 42)} ${scd(x.d)}`))
}
/** 깨는 비율 두 값의 차이 95% 오차 (p≈0.4, 판 n개씩) */
const err = (n: number) => Math.round(196 * Math.sqrt((2 * 0.24) / n))
const NOTE = '(숫자 = 깨는 비율 %p · 진행도 %p. 진행도 = 깨면 100, 못 깨면 그때까지 처리한 슬라임 비율 — 흔들림이 적어서 순위는 진행도로)'

// ───────────────────────── 본 실행 ─────────────────────────
async function main() {
  const args = process.argv.slice(2)
  const fresh = args.includes('--fresh')
  const onlyRank = args.includes('--rank')
  const names = args.filter((a) => !a.includes('=') && !a.startsWith('--'))
  const kv = Object.fromEntries(args.filter((a) => a.includes('=')).map((a) => { const [k, v] = a.split('=') as [string, string]; return [k, v.split(',').map(Number)] })) as Record<string, number[]>
  const seeds = kv.seeds?.[0] ?? DEF.seeds
  const decks = kv.decks?.[0] ?? DEF.decks
  const nList = kv.n ?? [2, 10]
  const forceStages = kv.stages
  delete kv.seeds; delete kv.decks; delete kv.n; delete kv.stages

  if (!onlyRank && !names.length) {
    console.log('쓰는 법: npm run skill -- <기술> [키=값,값 …]   (자세한 건 scripts/check-skill.ts 맨 위)')
    console.log(`슬라임: ${MONSTER_ABILITY_KINDS.join(' ')}\n병사: ${ABILITY_KINDS.join(' ')}\n단어: ${WORDS.filter((w) => !REWARD_WORDS.includes(w)).join(' ')}`)
    return
  }
  const found = names.flatMap((n) => { const r = resolve(n); if (!r.length) { console.error(`모르는 기술: ${n}`); process.exit(1) } return r })
  const all = { monster: MONSTER_ABILITY_KINDS.filter((k) => k !== 'headset' && k !== 'rescue') as string[], soldier: [...ABILITY_KINDS] as string[], word: WORDS.filter((w) => !REWARD_WORDS.includes(w)) as string[] }
  const rank = await loadRank(fresh, all)
  const stagesOf = (set: SetId) => forceStages ?? rank.stages[set]
  const stageLabel = (set: SetId) => stagesOf(set).join(',') + (!forceStages && rank.hpMul[set] !== 10_000 ? ` (체력 ×${(rank.hpMul[set] / 10_000).toFixed(2)})` : '')
  const per = decks * seeds

  for (const f of found) {
    const vs = variants(kv)
    const jobs: Job[] = []
    const tag: string[] = []
    const add = (set: SetId, stage: number, target: Target, t: string) => { jobs.push({ set, stage, target, decks, seeds, hpMul: forceStages ? 10_000 : rank.hpMul[set] }); tag.push(t) }
    if (f.type === 'monster') {
      const d = MONSTER_ABILITIES[f.kind]
      console.log(`\n■ 슬라임 기술 ${f.kind} (${d.name}) — 지금: 확률 ${d.chanceBp / 100}% · 쿨 ${d.cooldownMs / 1000}초 · 지속 ${d.durationMs / 1000}초 · 마리당 ${d.uses ? d.uses + '회' : '무제한'}`)
      for (const set of SETS) for (const stage of stagesOf(set)) {
        add(set, stage, { type: 'none' }, `${set}|off`)
        vs.forEach((o, vi) => add(set, stage, { type: 'monster', kind: f.kind, over: o, mode: 'force' }, `${set}|${vi}`))
      }
      const natural = Array.from({ length: 151 }, (_, i) => i + 10).filter((n) => Object.values(stageDef(n).monsters).some((m) => m.abilities.includes(f.kind)))
      for (const n of natural) for (const set of ['plain', 'ability'] as SetId[]) {
        add(set, n, { type: 'monster', kind: f.kind, over: {}, mode: 'natural-off' }, `nat|${set}|${n}|off`)
        vs.forEach((o, vi) => add(set, n, { type: 'monster', kind: f.kind, over: o, mode: 'natural-on' }, `nat|${set}|${n}|${vi}`))
      }
      const S = collect(tag, await runJobs(jobs, '비교'), per)
      console.log(`\n[모든 슬라임에 붙였을 때 — 덱마다 기술 없이 ${TARGET_PCT}% 근처를 깨는 탄 ${stagesOf('plain').length}개 · 덱 ${decks} × 판 ${seeds}] 깸 % · 진행도 %`)
      const delta = vs.map((_, vi) => avgScore(SETS.map((set) => sub(S.get(`${set}|${vi}`)!, S.get(`${set}|off`)!))))
      const rows = SETS.map((set) => [SET_NAME[set], sc(S.get(`${set}|off`)!), ...vs.map((_, vi) => `${sc(S.get(`${set}|${vi}`)!)}  (${scd(sub(S.get(`${set}|${vi}`)!, S.get(`${set}|off`)!))})`), stageLabel(set)])
      rows.push(['평균 변화', '', ...delta.map((x) => `                (${scd(x)})`), ''])
      table(['덱', '기술 없음', ...vs.map(label), '탄'], rows)
      console.log(`  오차(95%) 대략: 덱 하나 깸 ±${err(stagesOf('plain').length * per)}%p · 평균 ±${err(stagesOf('plain').length * per * SETS.length)}%p — 이보다 작은 차이는 우연일 수 있음 (진행도는 이보다 덜 흔들림). 판을 늘리려면 seeds=10`)

      const natRows: string[][] = []
      const tot: Score[][] = vs.map(() => [])
      const totOff: Score[] = []
      for (const n of natural) {
        const cols = (['plain', 'ability'] as SetId[]).map((set) => ({ off: S.get(`nat|${set}|${n}|off`)!, on: vs.map((_, vi) => S.get(`nat|${set}|${n}|${vi}`)!) }))
        if (!cols.some((c) => c.off[1] < 100 || c.on.some((x) => x[1] < 100)) || cols.every((c) => c.off[0] === 0 && c.on.every((x) => x[0] === 0))) continue
        for (const c of cols) { totOff.push(c.off); c.on.forEach((x, vi) => tot[vi]!.push(x)) }
        natRows.push([`${n}탄`, ...cols.map((c) => `${f1(c.off[0])} → ${c.on.map((x) => f1(x[0])).join(' / ')}`)])
      }
      console.log(`\n[실제로 이 기술이 붙은 탄 ${natural.length}개 중 차이가 보일 수 있는 ${natRows.length}개 — 기술 뺌 → ${vs.map(label).join(' / ')}] 깸 %`)
      if (natRows.length) {
        table(['탄', SET_NAME.plain, SET_NAME.ability], natRows.slice(0, 25))
        if (natRows.length > 25) console.log(`  … 외 ${natRows.length - 25}개`)
        console.log(`  평균 (깸 · 진행도): 뺌 ${sc(avgScore(totOff))} → ${tot.map((t) => sc(avgScore(t))).join(' / ')}`)
      } else console.log('  (없음 — 아직 기술 뽑기에 안 들어갔거나, 덱이 다 깨거나 다 못 깸)')

      const rows2 = Object.entries(rank.monster).filter(([k]) => k !== f.kind).map(([k, v]) => ({ name: `${k} ${MONSTER_ABILITIES[k as MonsterAbilityKind].name}`, d: avgScore(SETS.map((set) => sub(v[set], rank.base[set]))) }))
      vs.forEach((o, vi) => rows2.push({ name: `${f.kind} ${d.name} (${label(o)})`, d: delta[vi]!, me: true } as never))
      ranking(`[슬라임 기술 순위 — 모든 슬라임에 붙였을 때, 셀수록 위 · 저장 ${rank.date}] ${NOTE}`, rows2, 'low')
    } else if (f.type === 'soldier') {
      const stages = stagesOf('plain')
      console.log(`\n■ 병사 특수능력 ${f.kind} (${ABILITY_NAMES[f.kind]}) — 값은 그 능력의 보통 값(무작위)${vs.some((o) => Object.keys(o).length) ? ' + 임시 수치' : ''}`)
      for (const stage of stages) {
        add('plain', stage, { type: 'none' }, 'off')
        for (const n of nList) vs.forEach((o, vi) => add('plain', stage, { type: 'soldier', kind: f.kind, over: o, n }, `${n}|${vi}`))
      }
      const S = collect(tag, await runJobs(jobs, '비교'), per)
      const off = S.get('off')!
      console.log(`\n[무지개 덱(능력 없음)에서 n명에게 이 능력 — 탄 ${stages.join(',')} · 덱 ${decks} × 판 ${seeds}] 깸 % · 진행도 %`)
      table(['가진 병사', '능력 없음', ...vs.map(label)], nList.map((n) => [`${n}명`, sc(off), ...vs.map((_, vi) => `${sc(S.get(`${n}|${vi}`)!)}  (${scd(sub(S.get(`${n}|${vi}`)!, off))})`)]))
      for (const n of [2, 10] as const) {
        const rows2 = Object.entries(rank.soldier).filter(([k]) => k !== f.kind).map(([k, v]) => ({ name: `${k} ${ABILITY_NAMES[k as AbilityKind]}`, d: sub(v[String(n) as '2' | '10'], rank.base.plain) }))
        if (nList.includes(n)) vs.forEach((o, vi) => rows2.push({ name: `${f.kind} ${ABILITY_NAMES[f.kind]} (${label(o)})`, d: sub(S.get(`${n}|${vi}`)!, off), me: true } as never))
        ranking(`[병사 특수능력 순위 — ${n}명이 가졌을 때, 셀수록 위 · 저장 ${rank.date}] ${NOTE}`, rows2, 'high')
      }
    } else {
      const stages = stagesOf('plain')
      console.log(`\n■ 사령관 단어 ${f.word} — 무지개 덱(능력 없음)에 이 단어가 늘 켜졌을 때 (탄 ${stages.join(',')})`)
      for (const stage of stages) { add('plain', stage, { type: 'none' }, 'off'); add('plain', stage, { type: 'word', word: f.word }, 'on') }
      const S = collect(tag, await runJobs(jobs, '비교'), per)
      console.log(`  단어 없음 ${sc(S.get('off')!)} → ${sc(S.get('on')!)}  (${scd(sub(S.get('on')!, S.get('off')!))})`)
      ranking(`[단어 순위 · 저장 ${rank.date}] ${NOTE}`, Object.entries(rank.word).map(([k, v]) => ({ name: k, d: sub(v, rank.base.plain), me: k === f.word })), 'high')
    }
  }
  if (onlyRank) {
    console.log(`\n[덱마다 고른 탄 · 기술 없을 때 깸 % · 진행도 %]`)
    for (const set of SETS) console.log(`  ${pad(SET_NAME[set], 32)} ${pad(rank.stages[set].join(',') + (rank.hpMul[set] !== 10_000 ? ` (체력 ×${(rank.hpMul[set] / 10_000).toFixed(2)})` : ''), 48)} ${sc(rank.base[set])}`)
    ranking(`[슬라임 기술 — 모든 슬라임에 붙였을 때 평균, 셀수록 위] ${NOTE}`, Object.entries(rank.monster).map(([k, v]) => ({ name: `${k} ${MONSTER_ABILITIES[k as MonsterAbilityKind].name}`, d: avgScore(SETS.map((set) => sub(v[set], rank.base[set]))) })), 'low')
    for (const n of ['2', '10'] as const) ranking(`[병사 특수능력 — ${n}명이 가졌을 때]`, Object.entries(rank.soldier).map(([k, v]) => ({ name: `${k} ${ABILITY_NAMES[k as AbilityKind]}`, d: sub(v[n], rank.base.plain) })), 'high')
    ranking(`[단어 — 늘 켜졌을 때]`, Object.entries(rank.word).map(([k, v]) => ({ name: k, d: sub(v, rank.base.plain) })), 'high')
  }
  console.log('\n다음: 수치를 정해 코드에 넣은 뒤 → npm run balance (탄 체력 다시 맞추기 + 덱별 어디까지 가나 전/후 비교)')
}
main().catch((e) => { console.error(e); process.exit(1) })
