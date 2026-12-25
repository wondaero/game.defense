import type { AbilityKind, MonsterAbilityKind } from '@def/defense'

/** 도감 NEW 배지 유지 기간 (일) — 추가일 포함 7일 동안 표시, 일주일 지나면 자동 소멸 */
export const CODEX_NEW_DAYS = 7

/**
 * 병사 특수능력 추가일 (YYYY-MM-DD, 새 능력 추가 시 여기에 한 줄 추가).
 * 등록되지 않은 예전 능력은 7일 지난 것으로 간주해 NEW가 안 붙음.
 */
export const ABILITY_ADDED_AT: Readonly<Partial<Record<AbilityKind, string>>> = {
  multishot: '2026-11-29',
  mark: '2026-11-29',
  random: '2026-11-30',
  squareRange: '2026-11-30',
  goldSpoon: '2026-11-30',
  danger: '2026-12-01',
  ghost: '2026-12-01',
  checkpoint: '2026-12-02',
  chill: '2026-12-05',
  scatter: '2026-12-07',
  construction: '2026-12-08',
  shock: '2026-12-11',
  armorBreak: '2026-12-15',
  curse: '2026-12-15',
  heavyStrike: '2026-12-16',
  mine: '2026-12-19',
  blast: '2026-12-23',
  knockback: '2026-12-24',
}

/** 슬라임 능력 추가일 (YYYY-MM-DD, 새 능력 추가 시 여기에 한 줄 추가) */
export const MONSTER_ABILITY_ADDED_AT: Readonly<Partial<Record<MonsterAbilityKind, string>>> = {
  siren: '2026-11-29',
  portal: '2026-11-29',
  headset: '2026-11-29',
  safeZone: '2026-11-30',
  cleanse: '2026-11-30',
  selfCleanse: '2026-11-30',
  banana: '2026-11-30',
  giant: '2026-12-04',
  decoy: '2026-12-11',
  revive: '2026-12-15',
  bigRevive: '2026-12-15',
  reflect: '2026-12-15',
  rescue: '2026-12-16',
  bigScatter: '2026-12-20',
  letterOff: '2026-12-20',
  whiten: '2026-12-23',
  campZone: '2026-12-23',
  groupBlink: '2026-12-23',
}

export type CodexSort = 'newest' | 'oldest' | 'name'

const MS_PER_DAY = 86_400_000

/** 추가일(YYYY-MM-DD) 기준 7일 이내면 true (시간대 차이 1일 허용, 7일 지나면 false) */
export function isCodexNew(addedAt: string | undefined, now: Date = new Date()): boolean {
  if (!addedAt) return false
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(addedAt)
  if (!m) return false
  const addedDay = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  const todayDay = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  const diffDays = Math.floor((todayDay - addedDay) / MS_PER_DAY)
  return diffDays >= -1 && diffDays < CODEX_NEW_DAYS
}

/** 도감 목록 정렬 — 기본(newest)은 등록 배열의 내림차순(최신 추가 항목이 맨 위) */
export function sortCodexKinds<K extends string>(
  kinds: readonly K[],
  names: Readonly<Record<K, string>>,
  sort: CodexSort,
): K[] {
  if (sort === 'newest') return [...kinds].reverse()
  if (sort === 'name') return [...kinds].sort((a, b) => names[a].localeCompare(names[b], 'ko'))
  return [...kinds]
}

/** 병사·슬라임 도감 중 현재 NEW 배지가 붙는 항목이 하나라도 있는지 */
export function hasNewCodexEntry(now: Date = new Date()): boolean {
  for (const d of Object.values(ABILITY_ADDED_AT)) {
    if (isCodexNew(d, now)) return true
  }
  for (const d of Object.values(MONSTER_ABILITY_ADDED_AT)) {
    if (isCodexNew(d, now)) return true
  }
  return false
}

/** 병사 특수능력 도감에 NEW 가 있나 (설정 › 특수능력 도감 메뉴 배지) */
export const hasNewUnitCodex = (now: Date = new Date()) => Object.values(ABILITY_ADDED_AT).some((d) => isCodexNew(d, now))
/** 슬라임 기술 도감에 NEW 가 있나 (설정 › 슬라임 안내 메뉴 배지) */
export const hasNewMonsterCodex = (now: Date = new Date()) => Object.values(MONSTER_ABILITY_ADDED_AT).some((d) => isCodexNew(d, now))
