import type { DefenseConfig } from './config.ts'
import { Rng, seedFromString } from './rng.ts'
import { statTier, type UnitInstance } from './roster.ts'

/**
 * 사령관 알파벳 · 단어 버프 (2026-12-10~11 사용자 확정, docs/design.md "사령관 알파벳 · 단어 버프").
 * - 사령관(rank 'supreme')마다 영어 대문자 1개. 총사령관·다른 병사는 글자 없음
 * - 출전한 사령관 글자로 단어 철자가 모두 있으면 그 단어가 켜짐 (순서·자리 상관없음, 단어 안에서 같은 글자가 두 번이면 사령관 2명)
 *   단어끼리는 같은 사령관 글자를 같이 씀
 * - 켜진 단어마다: 출전 병사 전원의 평타가 명중할 때 WORD_CHANCE_BP 로 따로 발동 (빗나가면 없음)
 * - 소소한 덤 (메인이 되면 안 됨)
 */
export const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'

export type WordKind = 'CRITICAL' | 'SPLASH' | 'CLEAN' | 'SLOW' | 'SEAL' | 'COPY' | 'CANCEL' | 'MONEY' | 'THRU' | 'COOLTIME' | 'BUFF' | 'EXPLODE' | 'KNOCKBACK'
/** 판정 순서도 이 순서 (같은 평타에서 여러 단어가 같이 터질 수 있음). 새 단어는 맨 뒤에 (2026-12-11 COPY · CANCEL, 2026-12-14 MONEY, 2026-12-15 THRU, 2026-12-20 COOLTIME · BUFF) */
export const WORDS: readonly WordKind[] = ['CRITICAL', 'SPLASH', 'CLEAN', 'SLOW', 'SEAL', 'COPY', 'CANCEL', 'MONEY', 'THRU', 'COOLTIME', 'BUFF', 'EXPLODE', 'KNOCKBACK']
/** 보상 단어 (2026-12-14 MONEY): 전투 중엔 안 굴리고 탄 보상 때 한 번 */
export const REWARD_WORDS: readonly WordKind[] = ['MONEY']
/** 처치 단어 (2026-12-23 EXPLODE): 명중 때가 아니라 병사가 막타를 쳤을 때 늘 터짐 */
export const KILL_WORDS: readonly WordKind[] = ['EXPLODE']
/** EXPLODE (2026-12-23 사용자): 막타를 칠 때마다(100%) 죽은 자리 3×3 의 다른 슬라임 모두 최대 체력의 3% (확인사살과 따로 터짐) — 원안 10%·5% 는 시뮬에서 효과 없음 */
export const WORD_EXPLODE_BP = 300
export const WORD_EXPLODE_RADIUS = 1
/** KNOCKBACK (2026-12-24 사용자): 넉백 특수능력과 같은 효과 — 맞힌 슬라임을 이만큼 뒤로 (왕은 KNOCK_BOSS_CELLS 칸 · 저항 받음). 글자 9개(K 3개)로 가장 어려운 단어 */
export const WORD_KNOCK_CELLS = 1
/** MONEY: 탄 보상 때 이 확률로 탄 골드 2배 (행운 2배 · 금수저와 곱함, 보스 +100 제외) */
export const WORD_MONEY_BP = 1000

/** 평타 명중마다 단어별 발동 확률 (10%) */
export const WORD_CHANCE_BP = 1000
/** CRITICAL: 그 평타 ×1.5 (특수능력 2배 데미지와 같이 터지면 ×3) */
export const WORD_CRIT_BP = 15_000
/** SPLASH: 맞힌 슬라임 둘레 3×3(반지름 1)의 다른 슬라임에 공격력 × 50% − 방어력 */
export const WORD_SPLASH_BP = 5000
export const WORD_SPLASH_RADIUS = 1
/** CLEAN: 때린 병사 둘레 3×3(반지름 1, 자기 포함) 아군의 해로운 효과 해제 */
export const WORD_CLEAN_RADIUS = 1
/** SLOW: 맞힌 슬라임 이동 속도 −20%, 1초 (쿨 없음, 맞을 때마다 시간 새로) */
export const WORD_SLOW_BP = 2000
export const WORD_SLOW_MS = 1000
/** COPY (2026-12-11 사용자): 특수능력 회피 복사와 같은 효과 — 맞힌 슬라임 회피를 이 시간 동안 그 병사 명중률에 더함 */
export const WORD_COPY_MS = 3000
/** THRU (2026-12-15 사용자): 관통 특수능력과 같은 레이저 — 지나가는 칸의 다른 슬라임에 공격력 × 50% − 방어력 (슬라임마다 명중 판정, 관통 면역은 안 맞음) */
export const WORD_THRU_BP = 5000
/** COOLTIME (2026-12-20 사용자): 때린 병사 둘레 3×3(반지름 1, 자기 포함) 아군의 남은 특수능력 쿨타임을 반으로 — 사령관 능력 2개 모두 · 봉인·빙결 중에도 */
export const WORD_COOLTIME_RADIUS = 1
/** BUFF (2026-12-20 사용자): 때린 병사만 1초 동안 공격력·사거리·공속·명중률·저항 × 1.1 (반올림, 다시 걸리면 시간만 새로 · 전체 강화와 곱함 · 봉인 중에도) */
export const WORD_BUFF_BP = 11_000
export const WORD_BUFF_MS = 1000
/** CANCEL (2026-12-11 사용자): 맞힌 슬라임 자기 몸에 걸린 기술 버프를 모두 끝냄 (왕 포함) — 무적·흡수·거대화·질주·사이렌·단단해지기·민첩 빼앗기·바나나·미끼 */

/** 단어 설명 (화면용) */
export const WORD_INFO: Readonly<Record<WordKind, { name: string; desc: string }>> = {
  CRITICAL: { name: '치명타', desc: '그 공격 피해 ×1.5 (2배 데미지와 같이 터지면 ×3)' },
  SPLASH: { name: '튀기기', desc: '맞은 슬라임 둘레 3×3 의 다른 슬라임에 공격력 50% 피해' },
  CLEAN: { name: '정화', desc: '때린 병사 둘레 3×3 아군의 빙결·봉인·약화·민첩 뺏김 해제' },
  SLOW: { name: '느리게', desc: '맞은 슬라임 이동 속도 −20%, 1초 (맞을 때마다 새로 · 슬라임이 버틸 수 있음)' },
  SEAL: { name: '봉인', desc: '그 공격에는 슬라임 기술이 발동하지 않음' },
  COPY: { name: '회피 복사', desc: '맞힌 슬라임의 회피를 3초 동안 그 병사 명중률에 더함' },
  MONEY: { name: '돈 2배', desc: '탄이 끝나면 10% 확률로 탄 골드 2배 (보상 단어 · 골드 2배 행운 · 금수저와 곱해짐 · 보스 +100 제외)' },
  THRU: { name: '관통', desc: '맞힌 슬라임 쪽으로 레이저 — 지나가는 칸의 다른 슬라임에 공격력 50% 피해 (슬라임마다 명중 판정)' },
  COOLTIME: { name: '쿨타임 절반', desc: '때린 병사 둘레 3×3 아군(자기 포함)의 남은 특수능력 쿨타임을 반으로 (쿨타임 있는 능력만 · 사령관 능력 2개 모두 · 봉인·빙결 중에도)' },
  BUFF: { name: '강화', desc: '때린 병사의 공격력·사거리·공속·명중률·저항 ×1.1, 1초 (다시 걸리면 시간만 새로 · 전체 강화와 곱해짐 · 봉인 중에도)' },
  EXPLODE: { name: '폭발', desc: '막타를 치면 그 자리 3×3 의 다른 슬라임 모두 최대 체력의 3% 피해 (늘 터짐 · 방어 무시 · 왕도 · 확인사살과 따로)' },
  KNOCKBACK: { name: '넉백', desc: '맞은 슬라임을 1칸 뒤로 밀어냄 (슬라임이 버틸 수 있음)' },
  CANCEL: { name: '버프 지우기', desc: '맞은 슬라임의 버프(무적·흡수·거대화·질주·사이렌·단단해지기·민첩 빼앗기·바나나·미끼)를 모두 지움 · 왕도' },
}

/** 발동 표시 색 (기존 특수능력 노랑과 다르게 — 청록) */
export const WORD_COLOR = '#4dd0e1'

/** 사령관 글자 (없으면 null). 사령관(supreme)만 */
export const unitLetter = (u: Pick<UnitInstance, 'rank' | 'letter'>): string | null =>
  u.rank === 'supreme' && typeof u.letter === 'string' && u.letter.length === 1 && LETTERS.includes(u.letter) ? u.letter : null

/** 새 사령관 글자: A~Z 무작위 */
export const rollLetter = (rng: Rng) => LETTERS[rng.int(LETTERS.length)]!

/** 예전 사령관 글자 정하기 (1회성 옮기기 — 계정 난수 없이 병사 id 로 정함. 같은 계정이면 늘 같은 글자) */
export const legacyLetter = (id: string) => rollLetter(new Rng({ s: seedFromString(`letter:${id}`) }))

/** 글자 묶음(중복 포함) → 켜지는 단어 */
export function activeWords(letters: readonly string[]): WordKind[] {
  const have = new Map<string, number>()
  for (const l of letters) have.set(l, (have.get(l) ?? 0) + 1)
  return WORDS.filter((w) => {
    const need = new Map<string, number>()
    for (const c of w) need.set(c, (need.get(c) ?? 0) + 1)
    for (const [c, n] of need) if ((have.get(c) ?? 0) < n) return false
    return true
  })
}

/** 출전 병사들 → 켜지는 단어 */
/** extraLetters = 판에 놓인 구조물 글자 (structures.ts, 2026-12-15) */
export const deployedWords = (units: readonly Pick<UnitInstance, 'rank' | 'letter'>[], extraLetters: readonly string[] = []) =>
  activeWords([...units.map(unitLetter).filter((l): l is string => !!l), ...extraLetters])

/** 단어에 글자 몇 개가 모자란지 (0 = 켜짐). 화면 안내용 */
export function missingLetters(word: WordKind, letters: readonly string[]): string[] {
  const have = new Map<string, number>()
  for (const l of letters) have.set(l, (have.get(l) ?? 0) + 1)
  const out: string[] = []
  for (const c of word) {
    const n = have.get(c) ?? 0
    if (n > 0) have.set(c, n - 1)
    else out.push(c)
  }
  return out
}

/** 글자마다 한 단어가 쓰는 가장 많은 개수 (O 는 COOLTIME 에서 2개). 단어끼리는 같은 글자를 함께 쓰므로 더하지 않음 */
const LETTER_MAX_USE = new Map<string, number>()
for (const w of WORDS) for (const c of w) LETTER_MAX_USE.set(c, Math.max(LETTER_MAX_USE.get(c) ?? 0, w.split(c).length - 1))

/**
 * 안 쓰는 글자 · 넘치는 글자 (2026-12-25 사용자, 화면 안내용). 알파벳순.
 * - unused: 어떤 단어에도 없는 글자와 가진 개수
 * - extra: 한 단어가 쓰는 가장 많은 개수보다 더 가진 만큼 (X 2개 → 1개, O 2개 → 안 넘침)
 */
export function spareLetters(letters: readonly string[]): { unused: [string, number][]; extra: [string, number][] } {
  const have = new Map<string, number>()
  for (const l of letters) have.set(l, (have.get(l) ?? 0) + 1)
  const all = [...have].sort(([a], [b]) => (a < b ? -1 : 1))
  return {
    unused: all.filter(([l]) => !LETTER_MAX_USE.has(l)),
    extra: all.flatMap(([l, n]): [string, number][] => {
      const over = n - (LETTER_MAX_USE.get(l) ?? n)
      return over > 0 ? [[l, over]] : []
    }),
  }
}

/** 글자 바꾸기 (2026-12-11 사용자): 같은 색 병사 LETTER_SWAP_COST 명 → 그 색 구간 안 무작위 글자 · 색이 섞인 LETTER_SWAP_COST 명 → A~Z 전체 (2026-12-16 사용자). 무지개·계급 병사는 재료 아님 */
export const LETTER_SWAP_COST = 20
/** 헬멧 색(tier 1~5) → 글자 구간 */
export const LETTER_RANGES: Readonly<Record<1 | 2 | 3 | 4 | 5, string>> = {
  1: 'ABCDE',
  2: 'FGHIJ',
  3: 'KLMNO',
  4: 'PQRST',
  5: 'UVWXYZ',
}

/** 이 병사가 글자 바꾸기 재료가 되면 그 색(1~5), 아니면 null */
export function letterMaterialTier(cfg: DefenseConfig, u: UnitInstance): 1 | 2 | 3 | 4 | 5 | null {
  if (u.rank) return null
  const t = statTier(cfg, { ...u, ability: null }).tier
  return t >= 1 && t <= 5 ? (t as 1 | 2 | 3 | 4 | 5) : null
}

/**
 * 그 색 구간에서 새 글자 (지금 글자가 그 구간에 있으면 그 글자는 빼고 — 바꾸면 늘 바뀜).
 * tier = null: 색이 섞인 재료 (2026-12-16 사용자) → A~Z 전체에서 (지금 글자 빼고)
 */
export function rollSwapLetter(rng: Rng, tier: 1 | 2 | 3 | 4 | 5 | null, current: string | null): string {
  const pool = [...(tier === null ? LETTERS : LETTER_RANGES[tier])].filter((c) => c !== current)
  return pool[rng.int(pool.length)]!
}
