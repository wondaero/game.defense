import { rollAbility, type Ability } from './abilities.ts'
import { DEFAULT_CONFIG, type DefenseConfig } from './config.ts'
import { SCORE_AGI, SCORE_FIRE, SCORE_RANGE, SCORE_RESIST, SCORE_THRESHOLD } from './statScoreTable.ts'
import { inRange, type Cell } from './map.ts'
import { Rng, type RngState } from './rng.ts'

/** 기본 능력치 4개(공격력·사거리·공격 간격·민첩)는 각각 따로 뽑는다 (2026-11-26) */

/** 그림 8종 (성능 무관). 같은 그림·같은 특수능력이어도 여러 명 출전 가능 (2026-11-26) */
export const IMAGES = ['img1', 'img2', 'img3', 'img4', 'img5', 'img6', 'img7', 'img8'] as const

export interface UnitInstance {
  id: string
  image: string
  atk: number
  range: number
  /** 공속 1~5: 1초에 이만큼 공격 */
  attackSpeed: number
  /** 민첩 (명중) */
  agility: number
  /** 저항 (슬라임 기술 덜 터지게, 2026-12-01). 없으면 예전 병사 → LEGACY_RESIST */
  resist?: number
  /** 특수능력 0~1개 */
  ability: Ability | null
  /** 두 번째 특수능력 (총사령관 Lv.10 달성 시 최상급 1개 해금, 1번 능력과 중복 불가 — 2026-12-08 사용자) */
  ability2?: Ability | null
  /** 계급 (2026-12-01 사용자): 사령관 3명 합성 = 총사령관(supreme), 총사령관 5명 합성 = 전설(legend). 사령관은 점수 100 (따로 표시 안 함) */
  rank?: UnitRank
  commanderLevel?: number
  /** 사령관(supreme) 알파벳 1자 (2026-12-11 사용자, words.ts) — 출전한 사령관 글자로 단어를 만들면 버프 */
  letter?: string
  /** 총사령관 현재 레벨에서 연속 실패 횟수 (반값 할인 누적, 성공 시 초기화 — 2026-12-08 사용자) */
  commanderFails?: number
  /** 예전 전설 이름 (2026-12-01~12-04): 이름 짓기는 없앰 — 지은 이름은 저장만 남겨 두고 화면엔 안 씀 (되살릴 수 있게 저장값은 둠) */
  name?: string
}

/** 이 병사가 가진 특수능력 목록 (1번 + 총사령관 10렙 2번) */
export function unitAbilities(u: Pick<UnitInstance, 'ability' | 'ability2'>): Ability[] {
  const out: Ability[] = []
  if (u.ability) out.push(u.ability)
  if (u.ability2) out.push(u.ability2)
  return out
}

export const commanderLevelOf = (u: Pick<UnitInstance, 'rank' | 'commanderLevel'>) =>
  u.rank === 'legend' && Number.isSafeInteger(u.commanderLevel) && u.commanderLevel! > 1 ? u.commanderLevel! : 1

export const commanderFailsOf = (u: Pick<UnitInstance, 'rank' | 'commanderFails'>) =>
  u.rank === 'legend' && Number.isSafeInteger(u.commanderFails) && u.commanderFails! > 0 ? u.commanderFails! : 0

export const commanderDeployCount = (roster: readonly UnitInstance[], ids: readonly string[]) =>
  roster.filter((u) => u.rank === 'legend' && ids.includes(u.id)).length

export type UnitRank = 'supreme' | 'legend'
/** 계급 능력치 (2026-12-01 사용자 확정): 공격력·공속·명중률·저항 × 배율 반올림, 사거리 + 칸, 사기 충전 세기, 공속 최대 */
/** radius = 사기 충전 범위 (1 = 3×3, 2 = 5×5) */
export const RANK_STATS: Record<UnitRank, { mulBp: number; rangePlus: number; morale: number; radius: number }> = {
  supreme: { mulBp: 15_000, rangePlus: 1, morale: 1, radius: 1 },
  // 전설 사기 충전은 주변 5×5 (2026-12-01 사용자)
  legend: { mulBp: 20_000, rangePlus: 2, morale: 2, radius: 2 },
}
/* 출전 제한(전설·총사령관 1명)은 넣었다가 뺌 (2026-12-01 사용자: 이름을 지으니 제한 없음) */
/** 총사령관 · 전설만 공속 최대 10 (다른 병사는 config MAX_ATTACK_SPEED 8) */
export const RANK_MAX_ATTACK_SPEED = 10
export const RANK_NAMES: Readonly<Record<UnitRank, string>> = { supreme: '사령관', legend: '총사령관' }

export function rollUnit(cfg: DefenseConfig, rng: Rng, id: string, image: string): UnitInstance {
  const atk = rng.range(cfg.atk.min, cfg.atk.max)
  const range = rng.range(cfg.range.min, cfg.range.max)
  const attackSpeed = rng.range(cfg.attackSpeed.min, cfg.attackSpeed.max)
  const agility = rng.range(cfg.agility.min, cfg.agility.max)
  const resist = rng.range(cfg.resist.min, cfg.resist.max)
  const ability = rng.int(10_000) < cfg.abilityChanceBp ? rollAbility(rng) : null
  return { id, image, atk, range, attackSpeed, agility, resist, ability }
}

/** 시험판용 보관함: rosterSize 명. 그림은 8종을 한 바퀴씩 섞어 돌려 씀 (겹쳐도 됨) */
export function rollRoster(cfg: DefenseConfig, rngState: RngState): { units: UnitInstance[]; rng: RngState } {
  const rng = new Rng(rngState)
  let pool: string[] = []
  const units: UnitInstance[] = []
  for (let i = 0; i < cfg.rosterSize; i++) {
    if (!pool.length) pool = [...IMAGES]
    const image = pool.splice(rng.int(pool.length), 1)[0]!
    units.push(rollUnit(cfg, rng, `u${i + 1}`, image))
  }
  return { units, rng: rng.state() }
}

/**
 * 능력치 점수 0~100 (2026-11-27): 공격력·사거리·공속·민첩을 각각 범위 안에서 0~25점으로 바꿔 더함.
 * 캐릭 헬멧 색 = 이 점수의 등급. 특수능력은 점수에 안 들어감 (손에 든 도구로 따로 표시)
 */
/**
 * 실제로 쓰는 기본 능력치: 전체 강화 특수능력이 있으면 공격력·사거리·공속·명중률·저항 모두 × 1.1/1.2/1.3, **반올림** (최대를 넘을 수 있음).
 * 2026-12-01 사용자: 소수점은 반올림 + 사거리·저항도 → 사거리 2 × 1.3 = 2.6 → 3 (특별함). 예전: 공격력 내림 · 공속·민첩 소수 첫째 자리 · 사거리 제외.
 * sealed(몬스터 "봉인") 중엔 원래 뽑힌 값
 */
/** 저항이 없던 예전 병사 (2026-12-01 사용자: 무조건 10 — 새 점수 = 0.8 × 예전 점수 + 20 이라 등급이 안 내려감) */
export const LEGACY_RESIST = 10
export const unitResist = (u: { resist?: number }) => u.resist ?? LEGACY_RESIST

export function heavyStrikeOf(u: Pick<UnitInstance, 'ability' | 'ability2'>) {
  if (u.ability?.kind === 'heavyStrike') return u.ability
  if (u.ability2?.kind === 'heavyStrike') return u.ability2
  return undefined
}

export function baseStats(cfg: DefenseConfig, u: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist' | 'ability' | 'ability2' | 'rank' | 'commanderLevel'>, sealed = false) {
  let { atk, range, attackSpeed, agility } = u
  let resist = unitResist(u)
  // 계급 (사령관 ×1.5 · 사거리 +1, 총사령관 ×2 · 사거리 +2) — 봉인과 상관없이 늘 (특수능력이 아님)
  const rk = u.rank ? RANK_STATS[u.rank] : null
  if (rk) {
    const m = (v: number) => Math.floor((v * rk.mulBp + 5000) / 10_000)
    atk = m(atk)
    range += rk.rangePlus
    attackSpeed = Math.min(RANK_MAX_ATTACK_SPEED, m(attackSpeed))
    agility = m(agility)
    resist = m(resist)
  }
  if (!sealed) {
    const abs = unitAbilities(u)
    for (const a of abs) {
      if (a.kind === 'boostAll') {
        // 반올림 (정수 계산: .5 는 올림)
        const rnd = (v: number) => Math.floor((v * a.mulBp + 5000) / 10_000)
        atk = rnd(atk)
        range = rnd(range)
        attackSpeed = rnd(attackSpeed)
        agility = rnd(agility)
        resist = rnd(resist)
      }
    }
    if (heavyStrikeOf(u)) {
      range = 1
      attackSpeed = 1
    }
    // 호크아이: 원래 사거리 + 1/2/3 (2026-11-27) — 1·2번 슬롯 순서와 무관하게 전체 강화 배율 뒤에 더함
    for (const a of abs) {
      if (a.kind === 'hawkeye') range += a.plus
    }
    if (rk) attackSpeed = Math.min(RANK_MAX_ATTACK_SPEED, attackSpeed)
  }
  void cfg
  return { atk, range, attackSpeed, agility, resist }
}

/** 병사가 from 에서 to 칸을 칠 수 있나 (네모 사거리면 (2r+1)×(2r+1) — 레벨업·사기 충전으로 오른 사거리도 네모, 봉인 중이면 원래 모양) */
export function unitReaches(cfg: DefenseConfig, ability: UnitInstance['ability'] | undefined, from: Cell, to: Cell, range: number, sealed = false, ability2?: UnitInstance['ability2']): boolean {
  if (!sealed && (ability?.kind === 'squareRange' || ability2?.kind === 'squareRange') && inRange(from, to, range, 'square')) return true
  return inRange(from, to, range, cfg.rangeShape)
}

export function statScore(cfg: DefenseConfig, unit: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist'> & { ability?: UnitInstance['ability']; rank?: UnitRank }): number {
  if (unit.rank) return 100
  // 원래 뽑은 능력치로 계산 (2026-11-28 사용자 결정): 특수능력(전체 강화·호크아이)이 올린 값은 넣지 않음
  // → 헬멧 색 · 이름(○○ n호 · 모범병사)은 특수능력을 바꿔도 그대로
  const u = baseStats(cfg, { ...unit, ability: null, rank: undefined })
  // 2026-12-04 사용자: 실제 강함으로 — 실측 표(statScoreTable.ts, npm run stat-score). 공격×공속 곱이 대부분, 명중·사거리 조금, 저항 아주 조금.
  // 점수 분포(점수별 인원 · 색 비율 · 88점 무지개)는 예전(5개 × 20점)과 같게 맞춤. 정수 표만 씀(결정성)
  const at = (v: number, r: { min: number; max: number }) => Math.min(Math.max(Math.round(v), r.min), r.max) - r.min
  const d = DEFAULT_CONFIG
  const strength =
    SCORE_FIRE[at(u.atk, d.atk)]![at(u.attackSpeed, d.attackSpeed)]! + SCORE_AGI[at(u.agility, d.agility)]! + SCORE_RANGE[at(u.range, d.range)]! + SCORE_RESIST[at(u.resist, d.resist)]!
  let score = 0
  while (score < 100 && strength >= SCORE_THRESHOLD[score + 1]!) score++
  return score
}

/**
 * 능력치 등급 = 헬멧 색. 기본 범위에서 뽑으면 대략 흰색 22% · 노랑 27% · 초록 23% · 파랑 17% · 보라 8.5% · 무지개 2.4% (2026-11-27 색 바꿈, 기준 점수·확률은 그대로)
 */
export const STAT_TIERS = [
  { tier: 1, min: 0, name: '하양', color: '#eeeeee' },
  { tier: 2, min: 35, name: '노랑', color: '#fdd835' },
  { tier: 3, min: 50, name: '초록', color: '#43a047' },
  { tier: 4, min: 62, name: '파랑', color: '#1e88e5' },
  { tier: 5, min: 75, name: '보라', color: '#8e24aa' },
  { tier: 6, min: 88, name: '무지개', color: '#e040fb' },
] as const

export function statTier(cfg: DefenseConfig, u: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist'> & { ability?: UnitInstance['ability'] }) {
  const s = statScore(cfg, u)
  let t: (typeof STAT_TIERS)[number] = STAT_TIERS[0]
  for (const x of STAT_TIERS) if (s >= x.min) t = x
  return { ...t, score: s }
}
