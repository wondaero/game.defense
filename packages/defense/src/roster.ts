import { rollAbility, type Ability } from './abilities.ts'
import type { DefenseConfig } from './config.ts'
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
}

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

export function baseStats(cfg: DefenseConfig, u: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist' | 'ability'>, sealed = false) {
  let { atk, range, attackSpeed, agility } = u
  let resist = unitResist(u)
  const a = sealed ? null : u.ability
  if (a && a.kind === 'boostAll') {
    // 반올림 (정수 계산: .5 는 올림)
    const rnd = (v: number) => Math.floor((v * a.mulBp + 5000) / 10_000)
    atk = rnd(atk)
    range = rnd(range)
    attackSpeed = rnd(attackSpeed)
    agility = rnd(agility)
    resist = rnd(resist)
  }
  // 호크아이: 원래 사거리 + 1/2/3 (2026-11-27)
  if (a && a.kind === 'hawkeye') range += a.plus
  void cfg
  return { atk, range, attackSpeed, agility, resist }
}

/** 병사가 from 에서 to 칸을 칠 수 있나 (사거리 오류면 네모 (2r+1)×(2r+1) — 레벨업·사기 충전으로 오른 사거리도 네모, 봉인 중이면 원래 모양) */
export function unitReaches(cfg: DefenseConfig, ability: UnitInstance['ability'] | undefined, from: Cell, to: Cell, range: number, sealed = false): boolean {
  if (!sealed && ability?.kind === 'squareRange' && inRange(from, to, range, 'square')) return true
  return inRange(from, to, range, cfg.rangeShape)
}

export function statScore(cfg: DefenseConfig, unit: Pick<UnitInstance, 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist'> & { ability?: UnitInstance['ability'] }): number {
  // 원래 뽑은 능력치로 계산 (2026-11-28 사용자 결정): 특수능력(전체 강화·호크아이)이 올린 값은 넣지 않음
  // → 헬멧 색 · 이름(○○ n호 · 총사령관)은 특수능력을 바꿔도 그대로
  const u = baseStats(cfg, { ...unit, ability: null })
  // 2026-12-01: 저항이 생겨 5개 × 20점 (예전 4개 × 25점)
  const part = (v: number, r: { min: number; max: number }) => (r.max > r.min ? (Math.min(Math.max(v, r.min), r.max) - r.min) / (r.max - r.min) : 1) * 20
  return Math.round(part(u.atk, cfg.atk) + part(u.range, cfg.range) + part(u.attackSpeed, cfg.attackSpeed) + part(u.agility, cfg.agility) + part(u.resist, cfg.resist))
}

/**
 * 능력치 등급 = 헬멧 색. 기본 범위에서 뽑으면 대략 흰색 22% · 노랑 27% · 초록 23% · 파랑 17% · 보라 8.5% · 무지개 2.4% (2026-11-27 색 바꿈, 기준 점수·확률은 그대로)
 */
export const STAT_TIERS = [
  { tier: 1, min: 0, name: '흰색', color: '#eeeeee' },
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
