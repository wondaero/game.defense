/**
 * 능력치 점수표 만들기 (2026-12-04 사용자: "실제 게임에서 강한 만큼 점수"). 실행: npm run stat-score
 *
 * 1) 실측 (scripts/measure-stat-score.ts → scripts/data/stat-score-measured.jsonl): 능력치 조합 900개(공격 10/15/20/25/30 × 공속 1~5 × 명중 5~10 × 사거리 1·2 × 저항 1/5/10)마다
 *    같은 병사 10명 덱(특수능력 없음)으로 1~100탄 × 판 3번 깬 수를 셈 → ln(깬 수 + 10) 에 맞춘 식 (오차 ±2.4탄 = 측정 흔들림 수준)
 *      강함 = 0.423 × ln((공격 − 7) × 공속) + 명중 몫 + 사거리 2칸 0.200 + 저항 몫
 *    - 공격과 공속은 **곱**으로 묶임 (따로 맞춰도 지수 0.421 · 0.427 로 같음) → 공격 30·공속 1 < 공격 20·공속 2
 *    - "− 7" = 슬라임 방어 몫: 곱이 같으면 공격이 높은 쪽이 조금 셈
 *    - 저항은 실측 영향이 거의 0 → 아주 작게(0.004 / 1) 넣어 같은 조합끼리 순서만 가름 (능력치 5개 모두 최고 = 100점이 하나뿐이게)
 * 2) 점수 = 강함 순서를 **예전 점수(5개 × 20점)의 분포에 그대로 맞춤** → 점수별 인원·색 비율·"무지개 n호" 이름 범위·무지개 88점 기준이 예전과 같음
 * 3) 엔진은 로그를 계산하지 않고 이 파일이 만든 정수 표만 씀 (결정성 — 기기마다 Math.log 끝자리가 다를 수 있음)
 */
import { writeFileSync } from 'node:fs'
import { DEFAULT_CONFIG } from '../packages/defense/src/config.ts'

const cfg = DEFAULT_CONFIG
const SCALE = 10_000
const FIRE_K = 7
const FIRE_W = 0.423
const AGI_W = [0, 0.046, 0.087, 0.113, 0.138, 0.157] // 명중 5~10
const RANGE2_W = 0.2
const RESIST_STEP_W = 0.004

const rng = (r: { min: number; max: number }) => Array.from({ length: r.max - r.min + 1 }, (_, i) => r.min + i)
const atks = rng(cfg.atk), spds = rng(cfg.attackSpeed), agis = rng(cfg.agility), ranges = rng(cfg.range), resists = rng(cfg.resist)
if (agis.length !== AGI_W.length || ranges.length !== 2) throw new Error('설정 범위가 바뀜 — 실측부터 다시')

const FIRE = atks.map((a) => spds.map((s) => Math.round(FIRE_W * Math.log((a - FIRE_K) * s) * SCALE)))
const AGI = AGI_W.map((w) => Math.round(w * SCALE))
const RANGE = [0, Math.round(RANGE2_W * SCALE)]
const RESIST = resists.map((_, i) => Math.round(RESIST_STEP_W * i * SCALE))

// 예전 점수 (5개 × 20점, 2026-12-01~12-04)
const part = (v: number, r: { min: number; max: number }) => ((v - r.min) / (r.max - r.min)) * 20
const oldScore = (a: number, r: number, s: number, g: number, x: number) => Math.round(part(a, cfg.atk) + part(r, cfg.range) + part(s, cfg.attackSpeed) + part(g, cfg.agility) + part(x, cfg.resist))

const combos: { strength: number; old: number }[] = []
for (const [ai, a] of atks.entries())
  for (const [ri, r] of ranges.entries())
    for (const [si, s] of spds.entries())
      for (const [gi, g] of agis.entries())
        for (const [xi, x] of resists.entries()) combos.push({ strength: FIRE[ai]![si]! + AGI[gi]! + RANGE[ri]! + RESIST[xi]!, old: oldScore(a, r, s, g, x) })

// 예전 점수별 인원 → 강한 순으로 같은 인원씩 점수를 매김
const oldCount = Array.from({ length: 101 }, () => 0)
for (const c of combos) oldCount[c.old]!++
const sorted = [...combos].sort((p, q) => q.strength - p.strength)
// THRESHOLD[s] = 점수 s 이상이 되는 최소 강함 (같은 강함이 경계에 걸치면 모두 위 점수로)
const THRESHOLD: number[] = Array.from({ length: 101 }, () => 0)
let taken = 0
for (let s = 100; s >= 1; s--) {
  taken += oldCount[s]!
  THRESHOLD[s] = sorted[Math.min(taken, sorted.length) - 1]!.strength
}
THRESHOLD[0] = -1
for (let s = 1; s <= 100; s++) if (THRESHOLD[s]! < THRESHOLD[s - 1]!) THRESHOLD[s] = THRESHOLD[s - 1]!
const top = sorted.filter((c) => c.strength >= THRESHOLD[100]!).length
if (top !== 1) throw new Error(`100점이 ${top}개 — 능력치 5개 모두 최고만 100점이어야 함`)

const out = `// npm run stat-score (scripts/gen-stat-score.ts) 가 만든 파일 — 직접 고치지 말 것 (2026-12-04)
// 능력치 점수 = 실측 강함(공격×공속 곱 · 명중 · 사거리 · 저항)의 순서를 예전 점수 분포에 맞춘 것
/** [공격 ${cfg.atk.min}~${cfg.atk.max}][공속 ${cfg.attackSpeed.min}~${cfg.attackSpeed.max}] 화력 몫 */
export const SCORE_FIRE: readonly (readonly number[])[] = ${JSON.stringify(FIRE)}
/** 명중 ${cfg.agility.min}~${cfg.agility.max} */
export const SCORE_AGI: readonly number[] = ${JSON.stringify(AGI)}
/** 사거리 ${cfg.range.min}~${cfg.range.max} */
export const SCORE_RANGE: readonly number[] = ${JSON.stringify(RANGE)}
/** 저항 ${cfg.resist.min}~${cfg.resist.max} */
export const SCORE_RESIST: readonly number[] = ${JSON.stringify(RESIST)}
/** 점수 s 가 되는 최소 강함 (0~100) */
export const SCORE_THRESHOLD: readonly number[] = ${JSON.stringify(THRESHOLD)}
`
writeFileSync(new URL('../packages/defense/src/statScoreTable.ts', import.meta.url), out)
console.log(`statScoreTable.ts 만듦 · 조합 ${combos.length}개 · 100점 ${top}개`)
