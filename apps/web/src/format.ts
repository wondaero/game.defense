import { usesRainbowReference } from '../../../scripts/sprites/sheet.mjs'
import type { MonsterAbilityKind } from '@def/defense'
import { ABILITY_NAMES, abilityDesc, LAST_NORMAL_STAGE, MONSTER_ABILITIES, RANK_NAMES, heavyStrikeOf, STAGES_PER_MAP, statTier, type DefenseConfig, type UnitInstance } from '@def/defense'

/** 탄 이름 (2026-11-28): 1~100탄은 "N탄", 101탄부터는 "무한 N탄" (101 = 무한 1) */
export const stageName = (n: number) => (n > LAST_NORMAL_STAGE ? `무한 ${n - LAST_NORMAL_STAGE}탄` : `${n}탄`)
/** 탄 묶음 이름: "1~10탄" · 무한이면 "무한 1~10탄" (2026-12-04) */
export const stageRangeName = (a: number, b: number) => (a > LAST_NORMAL_STAGE ? `무한 ${a - LAST_NORMAL_STAGE}~${b - LAST_NORMAL_STAGE}탄` : `${a}~${b}탄`)
/** 지도 동그라미 안 글자: 100까지는 숫자, 그 뒤는 ∞1, ∞2 … */
export const stageShort = (n: number) => (n > LAST_NORMAL_STAGE ? `∞${n - LAST_NORMAL_STAGE}` : `${n}`)
/** 큰 수 단위 (4자리마다). 무량대수(10^68)까지 — 그 위(10^72~)는 "알 수 없음" (2026-12-18 사용자) */
const BIG_UNITS = ['', '만', '억', '조', '경', '해', '자', '양', '구', '간', '정', '재', '극', '항하사', '아승기', '나유타', '불가사의', '무량대수']
/** 자릿수 문자열 → 한국식 단위 (앞 두 자리면 소수 한 자리, 세 자리 이상이면 반올림 정수) */
function koreanDigits(d: string): string {
  if (d.length <= 5 && Number(d) <= 10_000) return String(Number(d))
  let k = Math.min(BIG_UNITS.length - 1, Math.floor((d.length - 1) / 4))
  const h = d.length - 4 * k
  // 앞자리 + 두 자리 더 → 소수 둘째 자리까지
  let v = Number(d.slice(0, h + 2).padEnd(h + 2, '0')) / 100
  let r = v >= 100 ? Math.round(v) : Number(v.toFixed(1))
  // 반올림해서 9999.95무량대수 → 1만무량대수가 되면 알 수 없음 (빈 글자)
  if (r >= 10_000 && k + 1 >= BIG_UNITS.length) return ''
  if (r >= 10_000) {
    k++
    v = r / 10_000
    r = Number(v.toFixed(1))
  }
  return `${r}${BIG_UNITS[k]}`
}
/** 무량대수(1000무량대수)를 넘는 숫자 — 정보 창 글자. 판 위 피해 숫자는 UNKNOWN_SHORT */
export const UNKNOWN = '알 수 없음'
export const UNKNOWN_SHORT = '???'
/** 이 자릿수를 넘으면(10^72 이상) 알 수 없음 */
const KNOWN_DIGITS = 72
/**
 * 큰 능력치·체력·피해 숫자 (2026-12-18 사용자): 10000까지는 숫자 그대로, 그 위는 `1.2만` · `16만` · `100만` · `1.2억` · `3조` … `1000무량대수`,
 * 그보다 크면 unknown("알 수 없음", 판 위는 "???").
 * gravity: 중력으로 나눠진 값이면 그 지수 — 실제 값(× 10^gravity)으로 보여 줌
 */
export function fmtCompact(n: number, gravity = 0, unknown = UNKNOWN): string {
  if (Number.isNaN(n)) return '0'
  const sign = n < 0 ? '-' : ''
  const a = Math.abs(n)
  if (!Number.isFinite(a)) return unknown
  const r = Math.round(a)
  if (r === 0) return '0'
  if (!gravity && r <= 10_000) return `${sign}${r}`
  const d = BigInt(r).toString() + '0'.repeat(gravity)
  if (d.length > KNOWN_DIGITS) return unknown
  const t = koreanDigits(d)
  return t ? sign + t : unknown
}
/** 중력으로 나눠진 값을 실제 값(근삿값)으로 */
export const realValue = (v: number, gravity = 0) => (gravity ? Number(BigInt(Math.round(v)) * 10n ** BigInt(gravity)) : v)
/** 복리 배율(basis point, 10000 = ×1.00) 보기 좋은 문자열로 */
export function fmtMul(mulBp: number): string {
  const m = mulBp / 10_000
  if (m < 10) return `×${m.toFixed(2)}`
  if (m < 100) return `×${m.toFixed(1)}`
  const t = fmtCompact(Math.round(m))
  return t === UNKNOWN ? t : `×${t}`
}

/** 판과 지도가 공유하는 테마 경계. 무한 탄 번호는 LAST_NORMAL_STAGE를 따른다. */
export const THEME_START = { cherry: 1, grass: 41, sand: 61, sea: 81, ice: 101, space: 161 } as const
export type StageTheme = keyof typeof THEME_START

const THEME_BANDS = Object.entries(THEME_START).reverse() as [StageTheme, number][]
export const stageTheme = (n: number): StageTheme => THEME_BANDS.find(([, first]) => n >= first)?.[0] ?? 'cherry'
/** 맵 구간(4탄) 테마 = 그 구간 첫 탄 기준 */
export const chapterTheme = (chapter: number): StageTheme => stageTheme(chapter * STAGES_PER_MAP + 1)

/** 그림 8종 (성능 무관, 임시 그림 = 예전 프로젝트와 같은 이모지) */
export const IMAGE_INFO: Record<string, { emoji: string; name: string; color: string }> = {
  img1: { emoji: '🐺', name: '늑대', color: '#90a4ae' },
  img2: { emoji: '🦊', name: '여우', color: '#ff8a65' },
  img3: { emoji: '🐻', name: '곰', color: '#a1887f' },
  img4: { emoji: '🦅', name: '매', color: '#ffd54f' },
  img5: { emoji: '🐍', name: '뱀', color: '#81c784' },
  img6: { emoji: '🦁', name: '사자', color: '#ffb74d' },
  img7: { emoji: '🐢', name: '거북', color: '#4db6ac' },
  img8: { emoji: '🐰', name: '토끼', color: '#f48fb1' },
}
export const imageOf = (image: string) => IMAGE_INFO[image] ?? { emoji: '❔', name: image, color: '#888' }

export function abilityText(u: UnitInstance): { name: string; desc: string } | null {
  if (!u.ability) return null
  return { name: ABILITY_NAMES[u.ability.kind], desc: abilityDesc(u.ability) }
}

/**
 * 캐릭 모습 (2026-11-27): 헬멧 쓴 사람. 헬멧 색 = 능력치 점수 등급(statTier), 손 도구 = 특수능력.
 * body / tool = 스프라이트 이름 (scripts/sprites/art.mjs)
 */
export function unitLook(cfg: DefenseConfig, u: UnitInstance) {
  const t = statTier(cfg, u)
  // 계급 (2026-12-01): 100점 = 사령관(예전 이름 총사령관), 사령관 3 합성 = 총사령관, 총사령관 5 합성 = 전설
  const special: 'legend' | 'supreme' | 'commander' | 'trainee' | null = u.rank ?? (t.score >= 100 ? 'commander' : t.score <= 0 ? 'trainee' : null)
  const body = special === 'legend' ? 'unit_leg' : special === 'supreme' ? 'unit_sup' : special === 'commander' ? 'unit_cmd' : `unit_t${t.tier}`
  const held = heavyStrikeOf(u) ?? u.ability
  const balloonBody = special === 'commander' || special === 'supreme' ? 'unit_t6' : body
  return {
    // 사령관 = 선글라스 (2026-11-29) · 총사령관 = 금테 선글라스 + 망토 + 견장 · 전설 = + 빛 날개
    body,
    frozenBody: held && !usesRainbowReference(body) ? `${body}_equipped_ice` : body,
    tool: held ? `tool_${held.kind}` : `tool_water_${balloonBody}`,
    color: t.color,
    tier: t.tier,
    tierName: t.name,
    score: t.score,
    /**
     * 캐릭 이름 (2026-11-27): 색 + (100 − 점수) + "호" — 번호가 작을수록 좋음. 99점 = 무지개 1호(총사령관 바로 아래), 1점 = 하양 99호.
     * 100점은 "사령관"(2026-12-01, 예전 총사령관), 0점은 "훈련병", 계급은 그 이름
     */
    // 사령관은 알파벳을 이름 뒤에 (2026-12-11: "사령관 S")
    title: u.rank ? RANK_NAMES[u.rank] + (u.rank === 'supreme' && u.letter ? ` ${u.letter}` : '') : t.score >= 100 ? '모범병사' : t.score <= 0 ? '훈련병' : `${t.name} ${100 - t.score}호`,
    /** 특별한 칭호 캐릭 (목록 배경 · 이름표가 다름) */
    special,
  }
}

/**
 * 슬라임 능력 색 (2026-11-28): 도감·배치 화면·자세히 창·게임 판의 능력 표시가 같은 색 동그라미 + 흰 기호.
 * 능력 기호는 엔진 MONSTER_ABILITIES[k].icon (이모지 아닌 글자 기호)
 */
export const monsterAbilityIcon = (kind: MonsterAbilityKind) => kind === 'giant' ? '⇧' : MONSTER_ABILITIES[kind].icon

export const MON_AB_COLOR: Readonly<Record<MonsterAbilityKind, string>> = {
  freeze: '#29b6f6',
  fullHeal: '#43a047',
  groupHeal: '#ec407a',
  haste: '#fb8c00',
  blink: '#8e24aa',
  invincible: '#f9a825',
  scatter: '#8d6e63',
  weaken: '#5e35b1',
  armorUp: '#546e7a',
  seal: '#37474f',
  agiSteal: '#00897b',
  absorb: '#c62828',
  split: '#7cb342',
  headset: '#3949ab',
  siren: '#e53935',
  portal: '#6a1b9a',
  safeZone: '#2e7d32',
  cleanse: '#00acc1',
  selfCleanse: '#26c6da',
  banana: '#f9a825',
  giant: '#d84315',
  decoy: '#ef6c00',
  revive: '#f9a825',
  bigRevive: '#f57f17',
  reflect: '#78909c',
  rescue: '#218657',
  bigScatter: '#6d4c41',
  letterOff: '#00838f',
  whiten: '#8d99a6',
  campZone: '#558b2f',
  groupBlink: '#ab47bc',
}

/** 판(canvas) 위 글자 글꼴 (2026-11-28 Pretendard) — HTML 은 body 글꼴을 따름 */
export const FONT = "'Pretendard Variable', Pretendard, system-ui, sans-serif"
