import { rankBalloonFrames } from './rank-balloon-throw.mjs'
/**
 * 스프라이트 그림 (SVG 코드로 직접 그림).
 * 프레임 한 장 = 96×96, 발밑 기준선 y=88. 몬스터는 오른쪽을 보고 그림 (왼쪽으로 갈 땐 게임에서 뒤집음).
 *
 * 개체 = { id, name, motions: { 모션: { fps, loop, frames: [포즈...] } }, draw(포즈) → SVG 조각 }
 * 포즈를 바꿔 가며 같은 그림 함수를 다시 부르는 방식 → 모션을 늘리기 쉬움.
 */

import { rainbowBalloonFrames, rainbowVerticalBalloonFrames } from './rainbow-balloon-throw.mjs'
import { rainbowReference } from './rainbow-reference.mjs'

export const SIZE = 96
const OUT = '#2a2230'
const SW = 2.5

// ── 색 도우미 ──
const hex = (c) => {
  const n = parseInt(c.slice(1), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}
const toHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
export const mix = (a, b, t) => {
  const x = hex(a)
  const y = hex(b)
  return toHex(x.map((v, i) => v + (y[i] - v) * t))
}

// ── SVG 도우미 ──
const attrs = (o) =>
  Object.entries(o)
    .filter(([, v]) => v !== undefined && v !== null)
    .map(([k, v]) => `${k}="${v}"`)
    .join(' ')
const ell = (cx, cy, rx, ry, fill, extra = {}) => `<ellipse ${attrs({ cx, cy, rx, ry, fill, stroke: OUT, 'stroke-width': SW, ...extra })}/>`
const circ = (cx, cy, r, fill, extra = {}) => `<circle ${attrs({ cx, cy, r, fill, stroke: OUT, 'stroke-width': SW, ...extra })}/>`
const path = (d, fill, extra = {}) => `<path ${attrs({ d, fill, stroke: OUT, 'stroke-width': SW, 'stroke-linejoin': 'round', 'stroke-linecap': 'round', ...extra })}/>`
const g = (transform, inner, extra = {}) => `<g ${attrs({ transform, ...extra })}>${inner}</g>`
const star = (cx, cy, r, fill) => {
  const pts = []
  for (let i = 0; i < 10; i++) {
    const a = (Math.PI / 5) * i - Math.PI / 2
    const rr = i % 2 ? r * 0.45 : r
    pts.push(`${(cx + Math.cos(a) * rr).toFixed(1)},${(cy + Math.sin(a) * rr).toFixed(1)}`)
  }
  return `<polygon points="${pts.join(' ')}" fill="${fill}" stroke="${OUT}" stroke-width="1.5" stroke-linejoin="round"/>`
}

/** 네 갈래 반짝이 (✦ 모양) */
const twinkle = (cx, cy, r) =>
  `<path d="M${cx},${cy - r} Q${cx},${cy} ${cx + r},${cy} Q${cx},${cy} ${cx},${cy + r} Q${cx},${cy} ${cx - r},${cy} Q${cx},${cy} ${cx},${cy - r} Z" fill="#fffde7" stroke="#fbc02d" stroke-width="0.8"/>`

/** 포즈 공통: 발밑 기준으로 들썩·찌그러짐·기울임 */
const posed = (p, inner) =>
  g(`translate(48 ${88 + (p.dy ?? 0)}) rotate(${p.lean ?? 0}) scale(${p.sx ?? 1} ${p.sy ?? 1}) translate(-48 -88)`, inner, { opacity: p.opacity })

// ── 얼굴 ──
function eyes(p, lx, rx, y, size = 1) {
  const e = p.eyes ?? 'open'
  const s = size
  if (e === 'closed') return path(`M${lx - 4 * s},${y} Q${lx},${y + 3 * s} ${lx + 4 * s},${y}`, 'none') + path(`M${rx - 4 * s},${y} Q${rx},${y + 3 * s} ${rx + 4 * s},${y}`, 'none')
  if (e === 'squint') return path(`M${lx - 4 * s},${y - 3 * s} L${lx + 3 * s},${y} L${lx - 4 * s},${y + 3 * s}`, 'none') + path(`M${rx + 4 * s},${y - 3 * s} L${rx - 3 * s},${y} L${rx + 4 * s},${y + 3 * s}`, 'none')
  if (e === 'x') {
    const x = (cx) => path(`M${cx - 3 * s},${y - 3 * s} L${cx + 3 * s},${y + 3 * s} M${cx + 3 * s},${y - 3 * s} L${cx - 3 * s},${y + 3 * s}`, 'none')
    return x(lx) + x(rx)
  }
  if (e === 'spiral') {
    const sp = (cx) => path(`M${cx},${y} m-1,0 a1,1 0 1,1 2,0 a2,2 0 1,1 -4,0 a3,3 0 1,1 6,0 a4,4 0 1,1 -8,0`, 'none', { 'stroke-width': 1.6 })
    return sp(lx) + sp(rx)
  }
  if (e === 'angry') {
    return (
      ell(lx, y, 3 * s, 4 * s, OUT, { 'stroke-width': 0 }) +
      ell(rx, y, 3 * s, 4 * s, OUT, { 'stroke-width': 0 }) +
      path(`M${lx - 5 * s},${y - 7 * s} L${lx + 4 * s},${y - 4 * s}`, 'none') +
      path(`M${rx + 5 * s},${y - 7 * s} L${rx - 4 * s},${y - 4 * s}`, 'none')
    )
  }
  const one = (cx) => ell(cx, y, 3.2 * s, 4.2 * s, OUT, { 'stroke-width': 0 }) + circ(cx + 1.2 * s, y - 1.6 * s, 1.3 * s, '#fff', { 'stroke-width': 0 })
  return one(lx) + one(rx)
}
function mouth(p, x, y, w = 4) {
  const m = p.mouth ?? 'smile'
  if (m === 'open') return ell(x, y + 1, w * 0.8, w * 0.9, '#c2185b', { 'stroke-width': 2 })
  if (m === 'flat') return path(`M${x - w},${y} L${x + w},${y}`, 'none', { 'stroke-width': 2 })
  return path(`M${x - w},${y} Q${x},${y + w * 0.9} ${x + w},${y}`, 'none', { 'stroke-width': 2 })
}

// ── 캐릭터: 헬멧 쓴 사람 (정면) — 2026-11-27 ──
// 헬멧 색 = 능력치 점수 등급 6가지 (packages/defense/src/roster.ts STAT_TIERS 와 같은 색)
// 특수능력 = 손에 든 도구 (따로 그린 겹 그림 tool_*, 게임에서 몸 위에 겹쳐 그림)
/** 색은 모두 T()를 거침 → 맞음(하양)·얼음(하늘색) 물들이기 */
const tinter = (p) => (c) => (p.tint ? mix(c, p.tint[0], p.tint[1]) : c)

const SKIN = '#ffe0bd'
// 화면 오른쪽 손은 소품을 들고, 반대쪽 손은 공격한다.
const HOLD = { elbow: [65, 68], hand: [70, 73], angle: 15 }
function drawArm(arm, T) {
  const { elbow: [ex, ey], hand: [hx, hy], open } = arm
  const forearm = `M61,61 L${ex},${ey} L${hx},${hy}`
  const sleeve = `M61,61 L${ex},${ey}`
  return path(forearm, 'none', { 'stroke-width': 9 }) +
    path(forearm, 'none', { stroke: T(SKIN), 'stroke-width': 5.2 }) +
    path(sleeve, 'none', { stroke: T('#f4eee9'), 'stroke-width': 5.2 }) +
    (open
      ? path(`M${hx - 4},${hy + 3} q-2,-4 1,-6 l2,1 l2,-4 q2,-2 3,0 l-1,3 l3,-1 q3,1 1,3 l-3,2 q1,4 -5,4 Z`, T(SKIN), { 'stroke-width': 1.7 })
      : circ(hx, hy, 4.2, T(SKIN), { 'stroke-width': 1.9 }))
}

/**
 * 선글라스 (2026-11-29, 사용자 참고 그림): 큼직한 둥근 검은 렌즈 두 알 — 위는 검정, 아래로 갈수록 짙은 갈색 그라데이션,
 * 굵은 테 · 가는 코다리 · 작은 흰 반사광. 총사령관만 씀
 */
function shades(T, frame = '#e53935') {
  const FRAME = T(frame)
  const lens = (cx) =>
    path(`M${cx - 7.6},46.3 H${cx + 7.6} C${cx + 7.7},53 ${cx + 5.1},56 ${cx},56 C${cx - 5.1},56 ${cx - 7.7},53 ${cx - 7.6},46.3 Z`, 'url(#shadeLens)', {
      stroke: FRAME, 'stroke-width': 2,
    }) +
    path(`M${cx - 4.6},50.1 Q${cx - 3.8},48.7 ${cx - 2.2},48.4`, 'none', {
      stroke: '#ffffff', 'stroke-width': 1.3, opacity: 0.8,
    })
  return (
    `<defs><linearGradient id="shadeLens" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${T('#111111')}"/><stop offset="0.6" stop-color="${T('#2b211c')}"/><stop offset="1" stop-color="${T('#6d4c41')}"/></linearGradient></defs>` +
    // 얼굴 가운데(x 48) 기준 좌우 대칭 (2026-11-29 사용자: 정가운데가 아님) — 다리도 양쪽
    // 테는 빨강 (2026-11-29 사용자: 흰색 → 파랑 → 빨강) — 다리는 가는 검은 바깥선 위에
    path('M35,47.2 L27,46 M61,47.2 L69,46', 'none', { 'stroke-width': 3.6 }) +
    path('M35,47.2 L27,46 M61,47.2 L69,46', 'none', { stroke: FRAME, 'stroke-width': 2 }) +
    path('M46.8,47.6 H49.2', 'none', { stroke: FRAME, 'stroke-width': 2.2 }) +
    lens(39.4) +
    lens(56.6)
  )
}

function human(h, p) {
  const T = tinter(p)
  const helmet = T(h.helmet)
  const dark = T(mix(h.helmet, '#000000', 0.3))
  let s = ''
  // 전설 (2026-12-01 사용자): 하얀 병사 + 몸 둘레 은은한 진주빛 (맨 뒤에 그림)
  if (h.pearl) {
    s += '<defs><radialGradient id="pearlGlow" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#ffffff" stop-opacity="0.85"/><stop offset="0.55" stop-color="#fff8e1" stop-opacity="0.45"/><stop offset="1" stop-color="#ffe082" stop-opacity="0"/></radialGradient></defs>'
    s += '<ellipse cx="48" cy="54" rx="48" ry="46" fill="url(#pearlGlow)" stroke="none"/>'
  }
  // (예전 시안) 등 뒤 빛 날개 — 지금은 안 씀
  if (h.wings) {
    s += '<defs><radialGradient id="legGlow" cx="0.5" cy="0.55" r="0.5"><stop offset="0" stop-color="#fff59d" stop-opacity="0.75"/><stop offset="0.6" stop-color="#ffd54f" stop-opacity="0.35"/><stop offset="1" stop-color="#ffb300" stop-opacity="0"/></radialGradient></defs>'
    s += '<ellipse cx="48" cy="56" rx="50" ry="46" fill="url(#legGlow)" stroke="none"/>'
    const wing = (m) => {
      const X = (x) => (m ? 96 - x : x)
      const d = `M${X(34)},60 Q${X(14)},54 ${X(2)},30 Q${X(12)},34 ${X(16)},32 Q${X(8)},22 ${X(10)},12 Q${X(22)},26 ${X(26)},28 Q${X(24)},18 ${X(30)},10 Q${X(36)},30 ${X(38)},52 Z`
      return path(d, T('#fffdf2'), { 'stroke-linejoin': 'round' }) +
        path(`M${X(33)},56 Q${X(20)},46 ${X(12)},32 M${X(35)},52 Q${X(27)},38 ${X(24)},26 M${X(37)},48 Q${X(34)},32 ${X(31)},16`, 'none', { stroke: T('#ffc107'), 'stroke-width': 1.6 })
    }
    s += wing(false) + wing(true)
  }
  // 총사령관 · 전설 (2026-12-01): 등 뒤 빨간 망토 (몸 뒤로 양옆·아래가 보임)
  if (h.cape) {
    const white = h.cape === 'white'
    s += path('M33,58 Q19,72 19,88 Q48,94 77,88 Q77,72 63,58 Z', T(white ? '#fafafa' : '#c62828'), { 'stroke-linejoin': 'round' })
    s += path('M25,86 Q31,74 34,62 M71,86 Q65,74 62,62', 'none', { stroke: T(white ? '#cfd8dc' : '#8e0000'), 'stroke-width': 1.8, opacity: 0.8 })
    // 흰 망토는 금색 가장자리 (2026-12-01 전설)
    if (white) s += path('M19,88 Q48,94 77,88', 'none', { stroke: T('#ffc107'), 'stroke-width': 2.2 })
  }
  // 초록 시안의 길쭉한 흰 군복과 단순한 허리띠. 오른손 끝은 도구 좌표와 맞춘다.
  const [leftFoot, rightFoot] = p.feet ?? [40, 56]
  for (const x of [leftFoot, rightFoot]) {
    s += path(`M${x - 5},78 H${x + 5} L${x + 7},84 Q${x + 8},89 ${x},89 Q${x - 8},89 ${x - 7},84 Z`, T('#694536'))
  }
  s += g('translate(96 0) scale(-1 1)', drawArm(p.arm ?? HOLD, T))
  s += drawArm(p.rightArm ?? HOLD, T)
  s += path('M37,57 Q48,54 59,57 L64,78 Q48,84 32,78 Z', T('#f4eee9'))
  // 작은 전투 화면에서도 헬멧과 같은 등급색을 군복에서 읽을 수 있게 한다.
  if (h.rainbow) {
    for (const [seam, color] of [
      ['M39,61 L43.5,64.5', '#ff3551'],
      ['M43.5,64.5 L48,68', '#ffca28'],
      ['M48,68 L52.5,64.5', '#29c66f'],
      ['M52.5,64.5 L57,61', '#7c4dff'],
    ]) s += path(seam, 'none', { stroke: T(color), 'stroke-width': 4 })
  } else {
    const collar = h.pearl ? '#daa52f' : mix(h.helmet, '#2a2230', 0.22)
    s += path('M39,61 L48,68 L57,61', 'none', { stroke: T(collar), 'stroke-width': 4 })
  }
  s += path('M35,71 Q48,76 61,71 L62,75 Q48,80 34,75 Z', T('#795341'), { 'stroke-width': 1.5 })
  // 총사령관 · 전설: 어깨 금색 견장 + 술 (2026-12-01)
  if (h.epaulettes) {
    const ep = (x, flip) =>
      `<rect x="${x - 7}" y="57" width="14" height="5.5" rx="2.6" fill="${T('#ffca28')}" stroke="${OUT}" stroke-width="1.6" transform="rotate(${flip ? 12 : -12} ${x} 60)"/>` +
      path(`M${x - 5},63 L${x - 5.5},66.5 M${x - 2},63.5 L${x - 2},67 M${x + 1.5},63.5 L${x + 1.5},67 M${x + 5},63 L${x + 5.5},66.5`, 'none', { stroke: T('#f9a825'), 'stroke-width': 1.5 })
    s += ep(34, false) + ep(62, true)
  }
  // 큰 헬멧과 둥근 얼굴을 한 덩어리로 키우고 손 좌표는 그대로 둔다.
  const body = s
  s = ''
  s += ell(25, 47, 5.4, 5.8, T(SKIN)) + ell(71, 47, 5.4, 5.8, T(SKIN))
  s += path('M26,39 Q48,29 70,39 L70,46 Q70,57 58,61 Q48,66 38,61 Q26,57 26,46 Z', T(SKIN))
  if (h.rainbow) {
    // 무지개 헬멧: 빨주노초파남보 줄무늬 (맞음·얼음 물들이기는 위에 반투명으로 덮음)
    s += '<defs><linearGradient id="rainbow" x1="0" y1="0" x2="1" y2="0.35">' +
      ['#ff1744', '#ff9100', '#ffea00', '#00e676', '#2979ff', '#3d5afe', '#d500f9'].map((c, i) => `<stop offset="${i / 6}" stop-color="${c}"/>`).join('') +
      '</linearGradient></defs>'
    s += path('M24,42 C24,24 34,12 48,12 C62,12 72,24 72,42 Z', 'url(#rainbow)')
    if (p.tint) s += path('M24,42 C24,24 34,12 48,12 C62,12 72,24 72,42 Z', p.tint[0], { opacity: p.tint[1], 'stroke-width': 0 })
  } else if (h.pearl) {
    // 전설: 하얀 진주 헬멧 (흰색 등급과 다르게 은은한 무지갯빛 광택)
    s += '<defs><linearGradient id="pearl" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="0.35" stop-color="#f3eeff"/><stop offset="0.6" stop-color="#fffbea"/><stop offset="0.85" stop-color="#e8f4ff"/><stop offset="1" stop-color="#ffffff"/></linearGradient></defs>'
    s += path('M24,42 C24,24 34,12 48,12 C62,12 72,24 72,42 Z', 'url(#pearl)')
    if (p.tint) s += path('M24,42 C24,24 34,12 48,12 C62,12 72,24 72,42 Z', p.tint[0], { opacity: p.tint[1], 'stroke-width': 0 })
  } else s += path('M24,42 C24,24 34,12 48,12 C62,12 72,24 72,42 Z', helmet)
  s += path('M26,33 Q48,37 70,33 L71,36 H25 Z', T('#2a2230'), { 'stroke-width': 0, opacity: 0.12 })
  s += path('M30,28 Q34,20 42,18', 'none', { stroke: T('#ffffff'), 'stroke-width': 2.5, opacity: 0.64 })
  // 헬멧 앞 일자 띠는 쉘 안쪽에 맞춰 챙처럼 돌출되지 않게 그린다.
  if (h.rainbow) {
    const colors = ['#ff3535', '#ff981f', '#ffdf24', '#35db54', '#28a9ff', '#9c42ff']
    const stops = colors.map((color, i) =>
      `<stop offset="${i / colors.length}" stop-color="${T(color)}"/><stop offset="${(i + 1) / colors.length}" stop-color="${T(color)}"/>`,
    ).join('')
    s += `<defs><linearGradient id="rainbowBand">${stops}</linearGradient></defs>`
  }
  s += path('M24.4,36 H71.6 L72,42 H24 Z', h.rainbow ? 'url(#rainbowBand)' : dark)
  s += circ(48, 25, 5.5, 'none', { 'stroke-width': 2.8 })
  // 무지개 헬멧 반짝임: 네 갈래 반짝이 (별 대신)
  if (h.sparkle && !h.glitter) s += twinkle(70, 14, 5) + twinkle(24, 20, 3.5)
  if (h.glitter) {
    const i = p.i ?? 0
    const spots = [[72, 12, 6], [22, 18, 4.5], [82, 44, 4], [12, 52, 4], [60, 4, 3.5], [36, 6, 3], [86, 70, 3.5], [8, 30, 3]]
    spots.forEach(([x, y, r], k) => {
      const ph = (i + k * 2) % 6
      const sc = [1, 0.75, 0.4, 0, 0.4, 0.75][ph]
      if (sc > 0) s += twinkle(x, y, r * sc)
    })
  }
  // 얼굴
  if (p.eyes === 'closed' || p.eyes === 'squint') s += eyes(p, 40, 56, 49, 0.8)
  else s += circ(40, 49, 2.4, OUT, { 'stroke-width': 0 }) + circ(56, 49, 2.4, OUT, { 'stroke-width': 0 })
  // 총사령관: 선글라스 (2026-11-29 사용자)
  if (h.shades) s += g('translate(0 -2)', shades(T, h.shades === 'gold' ? '#ffb300' : '#2a2230'))
  s += ell(35, 54, 3.2, 1.45, T('#f5a194'), { 'stroke-width': 0, opacity: 0.55 }) + ell(61, 54, 3.2, 1.45, T('#f5a194'), { 'stroke-width': 0, opacity: 0.55 })
  s += mouth({ ...p, mouth: p.mouth ?? 'open' }, 48, 55, 3.3)
  let out = posed(p, body + g('translate(48 55) scale(1.16 1.09) translate(-48 -55)', s))
  if (p.fx) out += p.fx
  return out
}

/** 헬멧 색 6등급 (roster.ts STAT_TIERS) */
const TIERS = [
  { id: 'unit_t1', name: '흰색 헬멧 (능력치 하)', helmet: '#f5f5f5' },
  { id: 'unit_t2', name: '노랑 헬멧', helmet: '#fdd835' },
  { id: 'unit_t3', name: '초록 헬멧', helmet: '#43a047' },
  { id: 'unit_t4', name: '파랑 헬멧', helmet: '#1e88e5' },
  { id: 'unit_t5', name: '보라 헬멧', helmet: '#8e24aa' },
  { id: 'unit_t6', name: '무지개 헬멧 (능력치 최상)', helmet: '#7c4dff', rainbow: true, sparkle: true },
  /** 총사령관 (점수 100, 2026-11-29): 무지개 헬멧 + 선글라스 */
  { id: 'unit_cmd', name: '모범병사 (무지개 헬멧 + 선글라스)', helmet: '#7c4dff', rainbow: true, sparkle: true, shades: true, epaulettes: true },
  /** 총사령관 (사령관 3 합성, 2026-12-01): 금테 선글라스 + 빨간 망토 + 금색 견장 */
  { id: 'unit_sup', name: '사령관 (금테 선글라스 + 망토 + 견장)', helmet: '#7c4dff', rainbow: true, sparkle: true, shades: 'gold', cape: true, epaulettes: true },
  /** 전설 (총사령관 5 합성, 2026-12-01 사용자): 하얀 진주 헬멧 + 금테 선글라스 + 반짝반짝(프레임마다) + 진주빛. 판 위에선 1.2배 (draw.ts) */
  { id: 'unit_leg', name: '총사령관 (하얀 진주 헬멧 + 선글라스 + 반짝이 + 흰 망토)', helmet: '#ffffff', pearl: true, glitter: true, sparkle: true, shades: 'gold', cape: 'white', epaulettes: true },
]

/** 특수능력 도구 (손 기준 좌표: 손 = 0,0 / 위쪽 = 음수). 오른팔과 같이 돌아감 */
const handle = (color, d) => path(d, 'none', { 'stroke-width': 6 }) +
  path(d, 'none', { stroke: color, 'stroke-width': 3.4 })
const waterBalloon = (tier, T) => {
  const colors = ['#ff6a75', '#ffd65a', '#58c789', '#62b6ff', '#a37bf1']
  const latex = tier.rainbow ? '#8a73ee' : tier.pearl ? '#eef6ff' : mix(tier.helmet, '#ffffff', 0.28)
  const shape = 'M-1,-4 Q-8,-7 -6,-14 Q-4,-23 4,-23 Q13,-23 15,-15 Q17,-7 8,-5 Q4,-4 -1,-4Z'
  const stripes = tier.rainbow
    ? '<clipPath id="waterBalloonClip">' + path(shape, '#fff', { 'stroke-width': 0 }) + '</clipPath>' +
      '<g clip-path="url(#waterBalloonClip)">' + colors.map((color, i) => `<rect x="${-10 + i * 5.5}" y="-25" width="5.6" height="24" fill="${T(color)}"/>`).join('') + '</g>'
    : ''
  return g('translate(-3 3)',
    path('M2,-22 Q3,-25 1,-28 Q4,-30 8,-28 Q6,-25 7,-22Z', T(latex), { 'stroke-width': 1.8 }) +
      (stripes || path(shape, T(latex), { 'stroke-width': 0 })) + path(shape, 'none', { 'stroke-width': 1.8 }) +
      path('M-1,-17 Q1,-20 5,-20', 'none', { stroke: T('#ffffff'), 'stroke-width': 1.7, opacity: 0.92 }) +
      (tier.pearl ? path('M8,-8 Q12,-11 12,-15', 'none', { stroke: T('#d5bfea'), 'stroke-width': 2 }) : ''),
  )
}
const toolRect = (x, y, width, height, radius, fill) =>
  `<rect ${attrs({ x, y, width, height, rx: radius, fill, stroke: OUT, 'stroke-width': SW })}/>`

// 공사중 라바콘 (구 검문 고깔 이식). 원점은 병사가 잡는 검은 받침의 중앙이다.
const constructionCone = (T) =>
  path('M-12,-3 H12 L15,3 Q15,5 12,5 H-12 Q-15,5 -15,3 Z', T('#302b34')) +
  path('M-10,-2 L-3,-29 Q-2,-32 0,-32 Q2,-32 3,-29 L10,-2 Q0,2 -10,-2 Z', T('#f04b29')) +
  path('M-4.7,-22 Q0,-20.5 4.7,-22 L5.9,-17.5 Q0,-15.7 -5.9,-17.5 Z', T('#fff7eb'), { 'stroke-width': 0 }) +
  path('M-7.1,-13 Q0,-11 7.1,-13 L8.4,-8 Q0,-5.5 -8.4,-8 Z', T('#fff7eb'), { 'stroke-width': 0 })

// 공사중 가로대와 라바콘 (노랑·검정 사선 가로대로 검문 차단기와 색 분리)
const constructionBarrier = () =>
  ell(0, 3, 37, 4.5, '#513c14', { 'stroke-width': 0, opacity: 0.18 }) +
  path('M-25,-24 H25 V-14 H-25 Z', '#ffcf33') +
  path('M-23,-24 H-15 L-21,-14 H-25 V-20 Z M-7,-24 H1 L-5,-14 H-13 Z M9,-24 H17 L11,-14 H3 Z M25,-24 V-14 H19 Z', '#2e2a33', { 'stroke-width': 0 }) +
  path('M-25,-24 H25 V-14 H-25 Z', 'none') +
  g('translate(-24 0)', constructionCone((color) => color)) +
  g('translate(24 0)', constructionCone((color) => color))

// 지뢰 (2026-12-19): 납작한 국방색 원반 + 쇠 테두리 + 위 단추 + 빨간 불. 원점은 원반 바닥 가운데, r = 반지름
const mineDisc = (T, r = 11) =>
  ell(0, -r * 0.35, r, r * 0.42, T('#4b5a38')) +
  path(`M${-r},${-r * 0.35} V${-r * 0.6} Q0,${-r * 1.25} ${r},${-r * 0.6} V${-r * 0.35}`, T('#6b7d4c')) +
  ell(0, -r * 0.6, r, r * 0.42, T('#8a9b62')) +
  ell(0, -r * 0.6, r * 0.62, r * 0.25, 'none', { stroke: T('#b9c48f'), 'stroke-width': 1.3 }) +
  path(`M${-r * 0.22},${-r * 0.62} V${-r * 0.92} H${r * 0.22} V${-r * 0.62}`, T('#9aa3a8'), { 'stroke-width': 1.4 }) +
  circ(0, -r * 0.98, r * 0.17, T('#ff4b3a'), { 'stroke-width': 1.2 }) +
  circ(-r * 0.05, -r * 1.03, r * 0.06, T('#ffd9d2'), { 'stroke-width': 0 })

// 검문 경광봉 (손 도구 및 투척). 원점은 손이 잡는 손잡이 부근.
const checkpointBaton = (T) =>
  g('rotate(10)',
    ell(0, -18, 7.5, 14, T('#ff3b30'), { 'stroke-width': 0, opacity: 0.22 }) +
    path('M-2,9 Q-5,13 0,14 Q4,14 3,9', 'none', { stroke: OUT, 'stroke-width': 1.7 }) +
    toolRect(-3.6, -2, 7.2, 11.5, 2.2, T('#323542')) +
    path('M-2.2,2 H2.2 M-2.2,5.5 H2.2', 'none', { stroke: T('#686e82'), 'stroke-width': 1.2 }) +
    toolRect(-4.8, -5.2, 9.6, 3.8, 1.6, T('#52576a')) +
    toolRect(-4.3, -33.5, 8.6, 29, 4.3, T('#ff3b30')) +
    `<rect ${attrs({ x: -1.9, y: -30.5, width: 2.7, height: 22, rx: 1.35, fill: T('#ff9a8b'), 'stroke-width': 0 })}/>` +
    path('M-0.8,-28.5 V-13', 'none', { stroke: '#ffffff', 'stroke-width': 1.4, opacity: 0.88 }) +
    path('M-4,-24 H4 M-4,-16 H4 M-4,-9 H4', 'none', { stroke: T('#b71c1c'), 'stroke-width': 1.1, opacity: 0.4 }),
  )

// 검문 차단기 (남색 경찰 기둥 + 빨강/파랑 미니 경광등 + 빨강/흰색 사선 톨게이트 차단바)
const checkpointGate = () =>
  ell(0, 3, 37, 4.5, '#513c14', { 'stroke-width': 0, opacity: 0.2 }) +
  toolRect(23, -22, 8, 25, 2, '#5e6b7d') +
  toolRect(20, 0, 14, 5, 2, '#323846') +
  toolRect(-24, -25, 57, 11, 3.4, '#fffaf4') +
  path('M-16,-25 H-7 L-13,-14 H-22 Z M2,-25 H11 L5,-14 H-4 Z M20,-25 H29 L23,-14 H14 Z', '#e53935', { 'stroke-width': 0 }) +
  toolRect(-24, -25, 57, 11, 3.4, 'none') +
  toolRect(-34, -36, 19, 39, 3.4, '#2f446b') +
  `<rect ${attrs({ x: -32, y: -12, width: 15, height: 5, fill: '#ffcf33', 'stroke-width': 0 })}/>` +
  toolRect(-37, 0, 25, 5.5, 2.2, '#282d3a') +
  circ(-24.5, -19.5, 4.6, '#dbe3ec') +
  circ(-24.5, -19.5, 1.6, OUT, { 'stroke-width': 0 }) +
  path('M-31,-36 V-41 Q-31,-45 -24.5,-45 V-36 Z', '#ff3b30', { 'stroke-width': 0 }) +
  path('M-24.5,-45 Q-18,-45 -18,-41 V-36 H-24.5 Z', '#2979ff', { 'stroke-width': 0 }) +
  path('M-31,-36 V-41 Q-31,-45 -24.5,-45 Q-18,-45 -18,-41 V-36 Z', 'none')

// 철조망 공통 도우미 (굵은 은빛 철사 + X자 가시 매듭)
const wireStrand = (d, col, w = 2.4, ow = 5.4) =>
  path(d, 'none', { stroke: OUT, 'stroke-width': ow }) +
  path(d, 'none', { stroke: col, 'stroke-width': w })
const wireBarb = (x, y, ang = 0, s = 1, col = '#eef6fc') =>
  g(`translate(${x} ${y}) rotate(${ang}) scale(${s})`,
    path('M-4.8,-3.5 L4.8,3.5 M-4.8,3.5 L4.8,-3.5', 'none', { stroke: OUT, 'stroke-width': 3.9 }) +
    path('M-4.3,-3.1 L4.3,3.1 M-4.3,3.1 L4.3,-3.1', 'none', { stroke: col, 'stroke-width': 1.7 }),
  )

// 철조망 손 소품 (윤형 철조망 롤 — 40px 아이콘에서도 뚫린 은빛 고리 + 굵은 가시가 읽히게)
const barbedWireRoll = (T) =>
  g('translate(8 -3) rotate(2)',
    circ(-1.5, -16, 11.5, 'none', { stroke: OUT, 'stroke-width': 5.6 }) +
    circ(-1.5, -16, 11.5, 'none', { stroke: T('#7f92a6'), 'stroke-width': 2.5 }) +
    circ(2, -17.5, 11.5, 'none', { stroke: OUT, 'stroke-width': 6.0 }) +
    circ(2, -17.5, 11.5, 'none', { stroke: T('#dce8f4'), 'stroke-width': 2.9 }) +
    path('M-3,-27.5 Q3,-29.5 9,-25 M12,-14 Q11,-9 7,-7', 'none', { stroke: '#ffffff', 'stroke-width': 1.5, opacity: 0.95 }) +
    wireBarb(2, -29, 8, 1.08, T('#eef6fc')) +
    wireBarb(13.5, -17, 25, 1.05, T('#eef6fc')) +
    wireBarb(-11, -18, -18, 1.02, T('#eef6fc')) +
    wireBarb(4, -6, -12, 1.0, T('#eef6fc')),
  )

// 길 위 윤형 철조망 구조물 (양쪽 X자 나무 말뚝 + 4바퀴 은빛 콘서티나 코일 + 굵은 가시 매듭)
const barbedWireBarrier = () =>
  g('scale(1.06)',
    ell(0, 3, 35, 5.2, '#3b2d18', { 'stroke-width': 0, opacity: 0.22 }) +
    handle('#7c502e', 'M-29,2 L-21,-29') +
    handle('#7c502e', 'M29,2 L21,-29') +
    wireStrand('M-24,-25 C-16,-32 -6,-30 -4,-17 C-2,-4 -14,-1 -18,-10', '#7e90a2', 2.4, 5.2) +
    wireStrand('M-8,-26 C2,-32 12,-30 14,-17 C16,-4 4,-1 0,-10', '#7e90a2', 2.4, 5.2) +
    wireStrand('M10,-26 C20,-32 30,-28 28,-15 C26,-3 16,-1 14,-10', '#7e90a2', 2.4, 5.2) +
    handle('#ab7244', 'M-19,3 L-30,-27') +
    handle('#ab7244', 'M19,3 L30,-27') +
    wireStrand('M-29,-10 C-29,-28 -16,-33 -12,-18 C-8,-4 -19,3 -25,-6', '#dce8f2', 2.7, 5.8) +
    wireStrand('M-15,-10 C-15,-29 -2,-34 2,-18 C6,-4 -6,3 -12,-6', '#e6f0fa', 2.7, 5.8) +
    wireStrand('M-1,-10 C-1,-29 12,-34 16,-18 C20,-4 8,3 2,-6', '#e6f0fa', 2.7, 5.8) +
    wireStrand('M12,-10 C12,-28 25,-33 29,-18 C32,-5 21,3 16,-6', '#dce8f2', 2.7, 5.8) +
    path('M-24,-25 Q-19,-29 -15,-24 M-10,-26 Q-5,-30 -1,-25 M4,-26 Q9,-30 13,-25 M17,-25 Q22,-29 25,-24', 'none', { stroke: '#ffffff', 'stroke-width': 1.5, opacity: 0.92 }) +
    wireBarb(-21, -27, 15, 0.95) +
    wireBarb(-7, -28, -10, 1.0) +
    wireBarb(7, -28, 15, 1.0) +
    wireBarb(21, -27, -15, 0.95) +
    wireBarb(-13, -6, 20, 0.9) +
    wireBarb(0, -5, -15, 0.95) +
    wireBarb(13, -6, 10, 0.9),
  )

const TOOLS = {
  ...Object.fromEntries(TIERS.filter((tier) => !['unit_cmd', 'unit_sup'].includes(tier.id)).map((tier) => [
    `water_${tier.id}`, { name: `물풍선 — ${tier.name}`, draw: (T) => waterBalloon(tier, T) },
  ])),
  ghost: { name: '보랏빛 유리 가면 — 투명병사', draw: (T) =>
    g('rotate(-40 2 -6) translate(0 3)',
      path(
        'M-8,-22 Q0,-18 5,-18 Q9,-18 11,-15 Q13,-18 17,-18 Q24,-18 30,-22 ' +
        'Q29,-12 25,-8 Q21,-4 16,-7 L11,-10 L6,-7 Q0,-4 -4,-9 Q-7,-13 -8,-22 Z ' +
        'M-3,-14 Q1,-16 7,-12 Q2,-8 -3,-14 Z M15,-12 Q21,-16 25,-14 Q20,-8 15,-12 Z',
        T('#d7b8f3'), { 'fill-opacity': 0.75, 'fill-rule': 'evenodd', 'stroke-width': 1.9 },
      ) +
      path('M-5,-19 Q0,-16.8 4,-16.5 M18,-16.5 Q23,-17 27,-19', 'none', {
        stroke: T('#fff8ff'), 'stroke-width': 1.5, opacity: 0.9,
      }) +
      path('M-4,-11 Q-1,-6 4,-8 M19,-8 Q24,-6 27,-12', 'none', {
        stroke: T('#efd9ff'), 'stroke-width': 1.3, opacity: 0.8,
      }),
    ) },
  stun: { name: '뿅망치 — 스턴', draw: (T) => handle(T('#ffcb35'), 'M0,5 L6,-19') + g('rotate(20 8 -24)', toolRect(-4,-31,24,13,4,T('#f33a32')) + path('M1,-30 V-19 M15,-30 V-19', 'none', { stroke: OUT, 'stroke-width': 1.5 })) },
  splash: { name: '다이너마이트 — 광역공격', draw: (T) => g('rotate(15)',
    toolRect(-7,-26,8,27,3,T('#e15445')) +
    toolRect(8,-27,8,28,3,T('#c43837')) +
    toolRect(0,-30,9,31,3,T('#f06a52')) +
    toolRect(-7,-17,23,7,2,T('#614647')) +
    path('M4,-30 Q5,-36 11,-34', 'none', { stroke: T('#996342'), 'stroke-width': 2.3 }) +
    star(13,-35,3.7,T('#ffce60'))) },
  crit: { name: '칼 — 2배 데미지', draw: (T) => handle(T('#855232'), 'M0,6 L4,-7') + path('M2,-8 L8,-31 L14,-36 L15,-27 L8,-6 Z', T('#e4ebef')) + path('M9,-28 L6,-12', 'none', { stroke: '#ffffff', 'stroke-width': 1.6 }) + toolRect(-2,-10,16,5,2,T('#ffc33d')) },
  obstacle: { name: '윤형 철조망 — 철조망', draw: (T) => barbedWireRoll(T) },
  recall: { name: '되돌림 지팡이 — 출발지로 보내기', draw: (T) =>
    handle(T('#f179ae'), 'M0,6 L7,-16') + circ(7,-23,9,T('#eb71a5')) +
    path('M13,-20 Q12,-28 4,-25 L0,-23 M4,-28 L0,-23 L5,-20', 'none', { stroke: '#fff6d6', 'stroke-width': 2.2 }) },
  teamLevel: { name: '상승 깃발 — 아군 전체 레벨업', draw: (T) =>
    handle(T('#a27446'), 'M0,7 L7,-33') +
    path('M7,-32 H26 L23,-18 H5 Z', T('#d94f45')) +
    path('M13,-22 V-28 M10,-25 L13,-28 L16,-25 M20,-22 V-28 M17,-25 L20,-28 L23,-25', 'none', {
      stroke: T('#fff5d5'), 'stroke-width': 1.5,
    }) },
  allAttack: { name: '충격파 수정구 — 전체 공격', draw: (T) =>
    handle(T('#805135'), 'M0,9 L7,-22') +
    circ(8,-31,10,T('#304b7a')) + circ(8,-31,7,T('#67cef4'), { 'stroke-width': 0 }) +
    circ(8,-31,4,'none', { stroke: T('#e1fbff'), 'stroke-width': 1.6 }) +
    circ(8,-31,1.5,T('#ffffff'), { 'stroke-width': 0 }) +
    path('M8,-43 V-40 M8,-22 V-19 M-4,-31 H-1 M17,-31 H20', 'none', { stroke: T('#ffe48c'), 'stroke-width': 1.7 }) },
  squareRange: { name: '격자 레이더 — 네모 사거리', draw: (T) =>
    toolRect(-6,-22,24,23,3,T('#254f42')) +
    path('M2,-20 V-2 M10,-20 V-2 M-4,-14 H16 M-4,-8 H16', 'none', { stroke: T('#87d6a2'), 'stroke-width': 1 }) +
    path('M-2,-16 H14 V-4 H-2 Z', 'none', { stroke: T('#d3ffd9'), 'stroke-width': 1.7 }) +
    toolRect(4,-12,4,4,0,T('#ffdf60')) },
  hawkeye: { name: '쌍안경 — 호크아이', draw: (T) =>
    toolRect(-4,-11,25,12,4,T('#34485a')) +
    circ(1,-1,5.8,T('#7bd0ef')) + circ(16,-1,5.8,T('#7bd0ef')) +
    path('M-1,-2 L1,-4 M14,-2 L16,-4', 'none', { stroke: '#e5faff', 'stroke-width': 1.4 }) },
  hypnosis: { name: '소용돌이 최면판 — 최면', draw: (T) =>
    handle(T('#584478'), 'M0,5 L5,-12') +
    circ(8,-18,12,T('#7c51a5')) +
    circ(8,-18,9.8,T('#f6deff'), { 'stroke-width': 1.3 }) +
    path('M15,-17 C15,-23 9,-26 4,-23 C-1,-19 1,-12 7,-11 C12,-10 15,-14 13,-18 C12,-21 8,-22 6,-19 C4,-16 7,-14 9,-16', 'none', {
      stroke: T('#674099'), 'stroke-width': 2.7,
    }) },
  // 불꽃은 손을 따라 이동하되 각도는 세워 둔다.
  frenzy: { name: '불꽃 — 광폭화', fixed: true, draw: (T) => path('M3,0 Q-7,-7 -2,-18 Q0,-11 4,-16 Q4,-26 13,-31 Q11,-23 17,-20 Q26,-14 19,-5 Q14,3 3,0 Z', T('#ff782b')) + path('M6,-2 Q0,-7 6,-15 Q7,-10 11,-13 Q16,-8 12,-3 Z', T('#ffd63b'), { 'stroke-width': 0 }) },
  boostAll: { name: '삼각 플라스크 — 자기 강화', draw: (T) =>
    path('M1,-24 V-17 L-8,-3 Q-10,1 -5,2 H16 Q21,2 19,-3 L10,-17 V-24 Z', T('#ffffff'), { 'fill-opacity': 0.48 }) +
    path('M-4.1,-9 Q1,-12 5,-9 T15.1,-9 L19,-3 Q21,2 16,2 H-5 Q-10,1 -8,-3 Z', T('#e54c8b'), { 'stroke-width': 0 }) +
    path('M1,-24 V-17 L-8,-3 Q-10,1 -5,2 H16 Q21,2 19,-3 L10,-17 V-24 Z', 'none') +
    toolRect(0,-29,11,6,2,T('#cd995e')) },
  poison: { name: '독 병 — 맹독', draw: (T) => path('M1,-23 H9 V-15 Q17,-11 15,-3 Q13,4 5,4 Q-3,4 -5,-3 Q-7,-11 1,-15 Z', T('#f9effd')) + path('M-4,-8 Q4,-5 14,-8 Q18,3 5,3 Q-7,3 -4,-8 Z', T('#b644d5'), { 'stroke-width': 0 }) + toolRect(0,-26,10,5,2,T('#a7734a')) + circ(3,-3,1.3,'#eed4fa', { 'stroke-width': 0 }) },
  // 2026-11-28 추가 (spec 13~16)
  // 2026-11-28 날을 바깥(오른쪽)으로
  instakill: { name: '낫 — 즉사', draw: (T) => handle(T('#986338'), 'M0,8 L8,-31') + path('M8,-31 Q23,-31 31,-13 Q20,-22 6,-24 Z', T('#cbd2d8')) + path('M9,-26 Q20,-24 26,-19', 'none', { stroke: '#f7f8fa', 'stroke-width': 1.8 }) },
  iceTile: { name: '눈꽃 지팡이 — 빙결', draw: (T) => handle(T('#4bc5eb'), 'M0,8 L8,-22') + path('M8,-40 V-20 M-1,-35 L17,-25 M17,-35 L-1,-25', 'none', { stroke: OUT, 'stroke-width': 6 }) + path('M8,-40 V-20 M-1,-35 L17,-25 M17,-35 L-1,-25', 'none', { stroke: T('#6dddff'), 'stroke-width': 3.1 }) },
  lullaby: { name: '마이크 — 자장가', draw: (T) => handle(T('#4a434b'), 'M0,6 L5,-18') + ell(7,-22,8,7,T('#a1a1a8')) + path('M0,-23 L14,-20 M3,-27 L11,-25 M5,-28 L3,-17 M10,-27 L8,-16', 'none', { stroke: T('#575968'), 'stroke-width': 1.4 }) },
  agiCopy: { name: '민트 카메라 — 회피 복사', draw: (T) =>
    path('M-2,-21 Q-2,-28 3,-28 Q8,-28 9,-21 Z', T('#80dcc1')) +
    toolRect(-5,-22,25,20,4,T('#80dcc1')) +
    circ(7,-12,6.6,T('#394355'), { 'stroke-width': 1.8 }) +
    circ(7,-12,3.6,T('#87c9f5'), { 'stroke-width': 1.1 }) +
    circ(6,-13.5,1.4,T('#ffffff'), { 'stroke-width': 0 }) +
    path('M14,-20 H17 V-17 H14 Z', T('#fff5ab'), { 'stroke-width': 1 }) },
  // 2026-11-28 spec 17: 레이저 총 (사용자: 창보다 레이저) — 총구에서 앞으로 쭉 꿰뚫는 빔
  // 2026-11-29 spec 18·19
  multishot: { name: '석궁 — 멀티샷', draw: (T) => handle(T('#a26b40'), 'M0,8 L8,-23') + path('M-8,-13 Q6,-28 23,-14', 'none', { stroke: OUT, 'stroke-width': 5 }) + path('M-8,-13 Q6,-28 23,-14', 'none', { stroke: T('#b67a43'), 'stroke-width': 2.6 }) + path('M-8,-13 L6,-16 L23,-14', 'none', { 'stroke-width': 1.5 }) + path('M5,-24 L9,-31 L13,-24 Z', T('#ffd140')) },
  // 흉내내기: 보라 장식 위에 노란 물음표를 크게 그린다.
  random: { name: '물음표 지팡이 — 흉내내기', draw: (T) =>
    path('M0,5 L6,-23', 'none', { stroke: T('#7e57c2'), 'stroke-width': 5 }) +
    circ(8, -30, 10, T('#7b32a8')) +
    path('M4,-34 Q6,-38 11,-35 Q15,-32 10,-29 Q8,-28 8,-26', 'none', { stroke: T('#ffdc46'), 'stroke-width': 2.6 }) +
    circ(8, -23, 1.35, T('#ffdc46'), { 'stroke-width': 0 }) },
  // 2026-11-30 spec 22: 금수저 (손에 든 금빛 숟가락)
  // 2026-12-01 사용자: 숟가락이 커서 봉처럼 보임 → 손에 든 돈 보따리 (입구에 작은 금수저가 꽂힘) + 아래 금화 두 닢 (사용자 "돈 보따리")
  goldSpoon: { name: '돈 보따리 — 금수저', draw: (T) =>
    path('M14,-18 L20,-33', 'none', { stroke: T('#b57a21'), 'stroke-width': 3 }) +
    ell(21,-34,3,4,T('#ffca28'), { 'stroke-width': 1.5 }) +
    path('M6,-18 L4,-24 H16 L14,-18 Q23,-13 22,-5 Q21,1 10,1 Q-1,1 -2,-5 Q-3,-13 6,-18 Z', T('#a1887f')) +
    path('M6,-18 H14', 'none', { stroke: T('#ffca28'), 'stroke-width': 2.5 }) +
    circ(10,-8,4,T('#ffca28'), { 'stroke-width': 1.5 }) },
  // 2026-12-08: 검문 = 경광봉, 공사중(구 늪 분리) = 라바콘, 위험지역 = 노란 삼각 표지판
  checkpoint: { name: '경광봉 — 검문', draw: (T) => checkpointBaton(T) },
  construction: { name: '라바콘 — 공사중', draw: (T) => g('translate(2 -1)', constructionCone(T)) },
  // 2026-12-19 사용자: 무전기 비슷한 기폭 버튼 (국방색 몸통 · 빨간 구슬 안테나 · 가운데 빨간 동그라미 버저 버튼 · 위 줄무늬 스피커) — 길 위 지뢰와 같은 국방색·빨간 불로 짝
  mine: { name: '기폭 무전기 — 지뢰', draw: (T) =>
    path('M7,-25 L10,-38', 'none', { stroke: T('#3a3f33'), 'stroke-width': 2.4 }) +
    circ(10.4,-39.5,2.8,T('#ff4b3a'), { 'stroke-width': 1.3 }) +
    toolRect(-5,-26,17,29,4,T('#6b7d4c')) +
    path('M-1,-22 H8 M-1,-19.5 H8', 'none', { stroke: T('#3f4c2f'), 'stroke-width': 1.3, 'stroke-linecap': 'round' }) +
    circ(3.5,-9.5,6.6,T('#3a3f33'), { 'stroke-width': 1.4 }) +
    circ(3.5,-10.2,5,T('#e8352a'), { 'stroke-width': 1.3 }) +
    path('M0.6,-12.4 Q2.6,-14.4 5.4,-13.8', 'none', { stroke: T('#ffc2b8'), 'stroke-width': 1.5, 'stroke-linecap': 'round' }) },
  danger: { name: '위험 표지판 — 위험지역', draw: (T) => handle(T('#a36a40'), 'M0,7 L5,-17') + path('M6,-37 L21,-14 H-9 Z', T('#ffdb35'), { 'stroke-linejoin': 'round' }) + path('M6,-30 V-22', 'none', { 'stroke-width': 2.8 }) + circ(6,-18,1.6,OUT, { 'stroke-width': 0 }) },
  mark: { name: '과녁 깃발 — 표적', draw: (T) => handle(T('#9d6236'), 'M0,7 L6,-17') + circ(8,-25,11,T('#fff8ef')) + circ(8,-25,8,T('#e83133'), { 'stroke-width': 0 }) + circ(8,-25,5,T('#fff8ef'), { 'stroke-width': 0 }) + circ(8,-25,2.6,T('#e83133'), { 'stroke-width': 0 }) },
  // 2026-12-05 spec 26: 미니 눈사람 — 감속 (사용자: 손에 미니 눈사람)
  chill: { name: '미니 눈사람 — 스노우맨', fixed: true, draw: (T) =>
    ell(7,-8,10,9,T('#fbfdff')) +
    path('M1,-4 Q13,-3 15,-11 Q17,-3 11,-1 Q5,1 1,-4 Z', T('#aedbf2'), { 'stroke-width': 0 }) +
    ell(7,-22,8,8,T('#fbfdff')) +
    path('M3,-19 Q11,-18 14,-24 Q15,-18 10,-16 Q6,-15 3,-19 Z', T('#c0e5f6'), { 'stroke-width': 0 }) +
    path('M10,-15 L16,-14 L17,-7 L12,-8 Z', T('#ed5768'), { 'stroke-width': 1.5 }) +
    path('M-1,-17 Q7,-13 14,-18 L15,-14 Q7,-9 -1,-13 Z', T('#ed5768'), { 'stroke-width': 1.5 }) +
    path('M-1,-25 Q-2,-33 5,-34 Q13,-36 15,-27 Q8,-28 -1,-25 Z', T('#508abd'), { 'stroke-width': 1.8 }) +
    circ(5,-35,2.6,T('#93d6ef'), { 'stroke-width': 1.4 }) +
    circ(3.5,-22,1.2,T(OUT), { 'stroke-width': 0 }) + circ(10,-23,1.2,T(OUT), { 'stroke-width': 0 }) +
    path('M7,-21 L12,-20 L7,-18 Z', T('#ffae57'), { 'stroke-width': 0.9 }) },
  scatter: { name: '동그란 폭탄 — 조삼모사', draw: (T) =>
    circ(2,-9,11,T('#514866'), { 'stroke-width': 2 }) +
    path('M-4,-12 Q-3,-16 1,-16', 'none', { stroke: T('#a9a0bb'), 'stroke-width': 2, 'stroke-linecap': 'round' }) +
    toolRect(-1,-23,7,4,1.5,T('#ad815b')) +
    path('M3,-23 Q4,-30 10,-28', 'none', { stroke: T('#b48052'), 'stroke-width': 2.3 }) +
    star(12,-28,3.6,T('#ffd26a')) },
  shock: { name: '하늘색 갈래 번개 — 벼락', draw: (T) => {
    const core = 'M15,-24 L9,-19 L12,-15 L4,-12 L5,-6 L0,0 L5,3 L2,8 L4,14 L-1,19'
    const forks = 'M9,-19 L3,-20 L0,-25 M5,-6 L13,-8 L17,-14 L23,-16 M5,3 L14,6 L19,4 L24,7 M4,14 L11,16 L13,21'
    const stroke = (shape, color, width, opacity = 1) => path(shape, 'none', {
      stroke: T(color), 'stroke-width': width, 'stroke-opacity': opacity,
      'stroke-linejoin': 'round', 'stroke-linecap': 'round',
    })
    return stroke(core + ' ' + forks, '#78d7ff', 7, 0.24) +
      stroke(core, '#245993', 3.7, 0.85) + stroke(forks, '#4182b7', 2.6, 0.9) +
      stroke(core, '#eafaff', 2.2) + stroke(forks, '#b9ecff', 1.45)
  } },
  pierce: { name: '레이저 총 — 관통', draw: (T) => toolRect(0,-11,7,15,2,T('#54616e')) + toolRect(-2,-20,22,12,4,T('#f1f5f8')) + toolRect(4,-16,10,4,2,T('#63d8f5')) + toolRect(20,-18,6,8,2,T('#75808b')) + circ(28,-14,3,T('#43dcf5')) },
  // 2026-12-15 갑옷 부수기: 던질 둥근 방패 (나무 테 · 쇠판 · 금 징 · 금 간 자국)
  armorBreak: { name: '나무 테 방패 — 갑옷 부수기', draw: (T) =>
    ell(4,-11,12,13,T('#cc894b')) +
    ell(4,-11,8.7,9.6,T('#a9d9dd'), { 'stroke-width': 1.45 }) +
    path('M-2,-16 Q1,-20 5,-19', 'none', { stroke: T('#ecffff'), 'stroke-width': 1.8, 'stroke-linecap': 'round' }) +
    circ(4,-11,3.8,T('#ffd26a'), { 'stroke-width': 1.5 }) +
    circ(3,-12.2,1.25,T('#fff2bc'), { 'stroke-width': 0 }) +
    path('M10,-9 L8,-6 L9,-4', 'none', { stroke: T('#47636d'), 'stroke-width': 1.25, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }) },
  heavyStrike: { name: '장난감 아령 — 몰빵', draw: (T) => g('rotate(-30)',
    toolRect(-13,-3,26,6,3,T('#ffe8b5')) +
    toolRect(-15,-9,7,18,3,T('#e97758')) +
    toolRect(8,-9,7,18,3,T('#e97758')) +
    path('M-12,-5 V-2 M11,-5 V-2', 'none', { stroke: T('#ffc39a'), 'stroke-width': 1.7, 'stroke-linecap': 'round' })) },
  // 2026-12-23 사용자: 확인사살 = 빨간 체크 표시 판
  blast: { name: '체크 표시 판 — 확인사살', draw: (T) => g('rotate(8)',
    toolRect(-5,-34,25,32,3,T('#a36a40')) +
    toolRect(-1.8,-29.5,18.6,24.5,1.2,T('#fffaf0')) +
    toolRect(2.5,-37,10,6.5,2,T('#b9bbc7')) +
    path('M2.2,-17 L6,-12 L13.4,-23.5', 'none', { stroke: T('#e8352a'), 'stroke-width': 3.8, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' })) },
  // 2026-12-24 사용자: 넉백 = 손선풍기. 날개 가운데(FAN_HEAD)는 draw.ts 가 바람을 낼 때 도는 날개를 덧그리는 자리
  knockback: { name: '손선풍기 — 넉백', draw: (T) => g('rotate(6)',
    toolRect(-1.5,-11,9,19,4,T('#fff3e2')) +
    circ(3,-4,1.7,T('#ff8a80'), { 'stroke-width': 0 }) +
    circ(3,-22,13.7,T('#73d6c4')) +
    circ(3,-22,10.8,T('#e6fbf6'), { stroke: T('#327568'), 'stroke-width': 0.9 }) +
    [0, 120, 240].map((a) => path('M3,-22 Q-4,-26 -1.6,-30.3 Q1,-33 4.4,-30 Q6,-27 3,-22 Z', T('#38a596'), { 'stroke-width': 0, transform: `rotate(${a} 3 -22)` })).join('') +
    circ(3,-22,2.8,T('#ffd25e'), { 'stroke-width': 1.3 })) },
  curse: { name: '별빛 돋보기 — 약점 노출', draw: (T) =>
    handle(T('#9562bd'), 'M-2,3 L4,-10') +
    circ(8,-17,10,T('#a878cf')) +
    circ(8,-17,7.2,T('#ecd6ff'), { 'stroke-width': 0 }) +
    path('M8,-22 Q9,-18 13,-17 Q9,-16 8,-12 Q7,-16 3,-17 Q7,-18 8,-22 Z', T('#8649ad'), { 'stroke-width': 0 }) +
    circ(4,-21,1.1,T('#fff6ff'), { 'stroke-width': 0 }) },
}

// fixed 소품은 손을 따라 이동하면서 손목 회전과 상관없이 위를 향한다.
const toolLayer = (kind, p) => {
  const tool = TOOLS[kind]
  if (p.toolHidden) return ''
  const { hand: [x, y], angle } = p.toolArm ?? HOLD
  const rotation = tool.fixed ? -(p.lean ?? 0) : angle
  return posed(p, g(`translate(${x} ${y}) rotate(${rotation}) scale(${p.toolScale ?? 1.03})`, tool.draw(tinter(p))))
}

const burst = (x, y, s = 1) => twinkle(x, y, 11 * s) + twinkle(x + 9 * s, y - 8 * s, 4 * s) // 2026-11-27 별 대신 반짝이
const equippedIce =
  path('M10,35 L27,14 L48,6 L81,15 L104,36 L108,74 L99,93 L82,99 L35,97 L9,80 Z', '#81d4fa', {
    'fill-opacity': 0.27, stroke: '#348ac5', 'stroke-width': 3,
  }) +
  path('M10,35 L27,14 L48,6 L39,26 L13,53 Z', '#e1f5fe', { 'stroke-width': 0, opacity: 0.7 }) +
  path('M13,68 L94,27 L104,36 L105,45 L20,85 L9,80 Z', '#e1f5fe', { 'stroke-width': 0, opacity: 0.32 }) +
  path('M108,74 L99,93 L82,99 L35,97 L79,85 Z', '#4aa6da', { 'stroke-width': 0, opacity: 0.35 })

const bodyIce =
  path('M16,35 L28,15 L48,7 L68,15 L80,35 L85,72 L80,90 L63,95 L33,95 L16,90 L11,72 Z', '#81d4fa', {
    'fill-opacity': 0.27, stroke: '#348ac5', 'stroke-width': 3,
  }) +
  path('M16,35 L28,15 L48,7 L38,25 L14,52 Z', '#e1f5fe', { 'stroke-width': 0, opacity: 0.7 }) +
  path('M14,66 L77,29 L80,35 L81,45 L22,85 L12,72 Z', '#e1f5fe', { 'stroke-width': 0, opacity: 0.32 }) +
  path('M85,72 L80,90 L63,95 H33 L62,84 Z', '#4aa6da', { 'stroke-width': 0, opacity: 0.35 })

const STRIKE = {
  lean: -6, mouth: 'open', arm: { elbow: [72, 60], hand: [85, 59] }, fx: burst(2, 58, 0.85),
}

const HANDOFF_LEFT = { elbow: [60, 70], hand: [47, 66] }
const THROW_RELEASE = { arm: { ...STRIKE.arm, open: true }, feet: [32, 59], lean: STRIKE.lean, mouth: 'open', toolHidden: true }

const UNIT_MOTIONS = {
  idle: {
    fps: 6,
    loop: true,
    frames: [{}, { sy: 1.012 }, { sy: 1.024 }, { sy: 1.024 }, { sy: 1.012, eyes: 'closed' }, {}],
  },
  attack: {
    fps: 15,
    loop: false,
    frames: [
      { sx: 1.04, sy: 0.94, lean: 4, eyes: 'squint', mouth: 'flat', arm: { elbow: [65, 71], hand: [62, 66] } },
      { sy: 1.02, lean: -2, mouth: 'open', arm: { elbow: [67, 65], hand: [74, 58] } },
      STRIKE,
      { lean: -5, mouth: 'open', arm: { elbow: [72, 61], hand: [83, 62] } },
      { lean: -2, arm: { elbow: [67, 68], hand: [73, 70] } },
    ],
  },
  frozen: {
    fps: 1,
    loop: true,
    frames: [{ toolScale: 0.9, eyes: 'closed', mouth: 'flat', tint: ['#b3e5fc', 0.45], fx: bodyIce }],
  },
  throw: {
    fps: 15,
    loop: false,
    frames: [
      { arm: HANDOFF_LEFT, rightArm: { elbow: [63, 72], hand: [52, 67] }, toolArm: { hand: [49, 66], angle: 0 }, feet: [36, 60], sy: 0.95 },
      { arm: { elbow: [72, 68], hand: [78, 62] }, toolArm: { hand: [18, 62], angle: -10 }, feet: [35, 61], lean: 5, sy: 0.96 },
      THROW_RELEASE,
      { arm: { elbow: [69, 65], hand: [76, 69], open: true }, feet: [35, 58], lean: -3, toolHidden: true },
      {},
    ],
  },
}

// 승인 시안의 소품 좌표는 손바닥 그림에 맞춘다 (96px 프레임 기준).
export const referenceUnitTool = {
  hold: { x: 71, y: 60, angle: 15 },
  frozen: { x: 62, y: 70, angle: 15 },
  frames: [{ x: 48, y: 75, angle: 0 }, { x: 28, y: 45, angle: -8 }, null, null, { x: 71, y: 60, angle: 15 }],
  release: { x: 17, y: 58 },
}
export const usesRainbowReference = (id) => /^unit_t[1-6]$/.test(id) || id === 'unit_sup' || id === 'unit_leg' || id === 'unit_cmd'

// 총사령관은 시안의 사령관 포즈를 공유하고 계급 장식만 얹는다.
const SUPREME_TRIM = {
  idle: { lens: [36, 40], cape: 'M37,57 Q23,66 20,81 Q48,89 76,81 Q72,64 61,57 Z' },
  gather: { lens: [36, 46], cape: 'M37,65 Q23,72 20,85 Q48,90 74,85 Q70,72 61,65 Z' },
  release: { lens: [35, 44], cape: 'M37,58 Q31,65 29,71 Q52,73 79,85 Q79,67 61,59 Z' },
  frozen: { lens: [34, 42], cape: 'M33,59 Q25,63 21,81 Q27,83 34,81 L35,73 M61,59 Q71,65 74,82 Q66,83 62,80 L61,72' },
}

// 시안에서 헬멧을 물들이는 범위. 얼굴과 군복에는 색을 입히지 않는다.
const REFERENCE_HELMET = {
  idle: 'M20,40 Q22,12 47,12 Q67,12 72,40 Z',
  gather: 'M20,46 Q22,19 48,19 Q69,19 72,46 Z',
  release: 'M20,44 Q22,16 48,16 Q69,16 72,44 Z',
  frozen: 'M21,41 Q24,15 47,15 Q67,15 71,41 Z',
}

function recolorReferenceHelmet(figure, pose, id, channels, matte = false, curve = [.025, .30, .80, .95, .99]) {
  const mask = `helmet-${id}-${pose}`
  const matrix = channels.map(([scale, offset]) =>
    `${.23 * scale} ${.56 * scale} ${.11 * scale} 0 ${offset}`,
  ).join(' ') + ' 0 0 0 1 0'
  const tone = matte
    ? '<feColorMatrix type="saturate" values="0"/><feComponentTransfer>' +
      channels.map(([scale, offset], i) => {
        const values = curve.map((value) => Math.min(1, value * scale + offset)).join(' ')
        return `<feFunc${'RGB'[i]} type="table" tableValues="${values}"/>`
      }).join('') + '</feComponentTransfer>'
    : `<feColorMatrix type="matrix" values="${matrix}"/>`
  return figure + `<defs><clipPath id="${mask}"><path d="${REFERENCE_HELMET[pose]}"/></clipPath><filter id="${mask}-tone" color-interpolation-filters="sRGB">${tone}</filter></defs>` +
    `<g clip-path="url(#${mask})" filter="url(#${mask}-tone)">${figure}</g>`
}

// 공격은 표적 쪽을 향한 옆모습. 오른쪽 표적은 게임에서 이 그림을 반전한다.
function profileThrow(t, phase) {
  const ready = phase === 'windup'
  const release = phase === 'release'
  const shift = ready ? 5 : release ? -2 : -4
  const drop = phase === 'follow' ? 5 : 0
  const skin = '#ffe0bd'
  const helmet = t.pearl ? '#f6f3ff' : t.rainbow ? 'url(#profile-rainbow)' : t.id === 'unit_t2' ? '#fff44d' : t.helmet
  const frontBoot = ready ? 'M32,72 L42,78 L38,85 Q35,87 27,81 Q24,78 32,72Z' : 'M26,78 H41 L39,87 H21 Q19,82 26,78Z'
  const rearBoot = ready ? 'M52,78 H65 L70,87 H49 Q47,83 52,78Z' : 'M63,76 L73,73 L79,83 Q78,88 65,87Z'
  let s = ''
  if (t.rainbow) {
    s += '<defs><linearGradient id="profile-rainbow"><stop stop-color="#ff5161"/><stop offset=".21" stop-color="#ffdc37"/><stop offset=".42" stop-color="#68d455"/><stop offset=".64" stop-color="#46bfff"/><stop offset="1" stop-color="#a445df"/></linearGradient></defs>'
  }
  if (t.cape) s += path('M57,53 Q71,58 77,81 Q68,87 51,81 L48,60Z', t.pearl ? '#fff6e7' : '#b92d3d', { stroke: t.pearl ? '#d5a83c' : OUT })
  s += path(ready ? 'M47,66 L39,77 L30,74 L39,63Z' : 'M43,65 L36,81 L28,81 L33,67Z', skin)
  s += path(ready ? 'M52,66 L63,79 H52 L45,70Z' : 'M51,65 L73,76 L66,82 L53,76Z', skin)
  s += path(frontBoot, '#694536') + path(rearBoot, '#694536')
  s += g(`translate(${shift} ${drop})`,
    path('M44,47 Q53,46 60,56 L61,68 Q53,76 35,68 L37,55Z', '#fff1d1') +
    path('M35,64 Q47,69 60,64 L61,68 Q48,74 35,68Z', '#795341', { 'stroke-width': 1.6 }) +
    path('M46,65 H52 V70 H46Z', '#e5b64a', { 'stroke-width': 1.4 }) +
    circ(62, 60, 5, skin) +
    path('M29,31 Q44,20 64,31 Q68,45 55,52 Q42,57 32,48 L28,43 Q23,41 27,37Z', skin) +
    ell(61, 42, 4.7, 5.2, skin) +
    (t.shades
      ? path('M28,35 H48 Q46,45 38,44 Q30,44 28,35Z', '#26202c', { stroke: t.shades === 'gold' ? '#eac45a' : OUT })
      : ell(34, 38, 2.3, 3.5, OUT, { 'stroke-width': 0 })) +
    path('M30,45 Q34,50 39,45', 'none', { 'stroke-width': 1.9 }) +
    path('M25,35 Q26,13 47,12 Q67,12 71,39 Q48,38 25,35Z', helmet) +
    path('M25,31 Q47,31 70,36 L71,40 Q44,36 22,36Z', t.rainbow ? 'url(#profile-rainbow)' : mix(t.helmet, '#302632', .18)) +
    circ(32, 28, 4.3, t.rainbow ? '#54cef4' : 'none', { 'stroke-width': 1.8 }) +
    path('M34,21 Q39,16 47,16', 'none', { stroke: '#fff', 'stroke-width': 2.2, opacity: .68 }) +
    (t.pearl ? pearlSheen('pearl-profile', 'M28 30 Q33 15 47 15 Q61 15 67 34Z', 'M34 22 Q40 17 47 17', 'M27 34 Q45 34 68 38') : ''),
  )
  const [hx, hy] = ready ? [28, 45] : release ? [17, 58] : [24, 69]
  const shoulderX = 39 + shift
  const shoulderY = 54 + drop
  const arm = ready ? `M${shoulderX},${shoulderY} Q31,61 ${hx},${hy}` : `M${shoulderX},${shoulderY} L${hx},${hy}`
  s += path(arm, 'none', { stroke: OUT, 'stroke-width': 10 }) + path(arm, 'none', { stroke: skin, 'stroke-width': 6.5 })
  s += ready ? circ(hx, hy, 4.1, skin, { 'stroke-width': 1.6 })
    : path(`M${hx + 3},${hy - 2} q-5,-4 -6,-2 l1,2 q-5,-2 -5,0 l3,2 q-3,0 -3,2 l4,0 q2,4 6,1 Z`, skin, { 'stroke-width': 1.6 })
  if (t.epaulettes) s += ell(shoulderX, shoulderY, 5.8, 2.8, '#ffca49', { 'stroke-width': 1.5 })
  if (t.pearl) s += twinkle(73, 15, 3.5) + twinkle(22, 20, 2.5)
  return s
}

function basicReference(tier, p) {
  const frozen = p.reference === 'frozen'
  const matte = tier.id === 'unit_t1' || tier.id === 'unit_t2'
  const rgb = hex(tier.id === 'unit_t1' ? '#ffffff' : tier.id === 'unit_t2' ? '#ffff48' : tier.helmet)
  const ice = [0.70, 0.90, 0.99]
  const channels = rgb.map((value, i) => {
    const base = value / 255
    const color = frozen ? base * .54 + ice[i] * .46 : base
    return matte ? [.12 + .88 * color, 0] : [.28 + .82 * color, .07 * color]
  })
  return posed(p, recolorReferenceHelmet(rainbowReference.unit_t6[p.reference], p.reference, tier.id, channels, matte))
}

// 내부 색 면만 겹쳐 원본 외곽선과 투척 소품을 보존한다.
function pearlSheen(id, shell, highlight, brim = '', reference = false) {
  const axes = reference ? 'x1="27" y1="13" x2="64" y2="43" gradientUnits="userSpaceOnUse"' : 'x2="1" y2="1"'
  return `<defs><linearGradient id="${id}" ${axes}>
    <stop stop-color="#fff6dc" stop-opacity=".8"/>
    <stop offset=".27" stop-color="#fff5fa" stop-opacity=".3"/>
    <stop offset=".53" stop-color="#f0aee0" stop-opacity=".55"/>
    <stop offset=".72" stop-color="#bfa9fa" stop-opacity=".65"/>
    <stop offset=".89" stop-color="#9eddf4" stop-opacity=".7"/>
    <stop offset="1" stop-color="#def7ea" stop-opacity=".7"/>
  </linearGradient></defs>
  <path d="${shell}" fill="url(#${id})"/>
  ${highlight ? `<path d="${highlight}" fill="none" stroke="#fffdfb" stroke-width="2.4" stroke-linecap="round" opacity=".92"/>` : ''}
  ${brim ? `<path d="${brim}" fill="none" stroke="${reference ? `url(#${id})` : '#eadcf7'}" stroke-opacity="${reference ? 1 : .65}" stroke-width="2"/>` : ''}`
}

const REFERENCE_PEARL_OFFSETS = {
  idle: [0, 0], gather: [0, 6], release: [0, 4], frozen: [0, 1],
}
const BALLOON_PEARL_FRONT = ['M26 32 Q30 16 44 16 Q59 16 64 32Z', 'M27 35 Q44 32 64 35']
const BALLOON_PEARL = {
  horizontal: [
    BALLOON_PEARL_FRONT,
    ['M30 32 Q34 15 48 15 Q62 15 68 34Z', 'M30 35 L68 37'],
    ['M29 27 Q36 13 48 15 Q59 15 63 31 L53 30 Q48 29 46 34 L30 31Z', 'M29 32 L46 36'],
    ['M35 29 Q37 15 48 15 Q61 15 64 33Z', 'M35 34 L64 38'],
    BALLOON_PEARL_FRONT,
  ],
  vertical: [
    BALLOON_PEARL_FRONT,
    ['M31 30 Q33 23 38 20 L41 30Z M53 29 L55 19 Q62 23 63 30Z', 'M31 35 Q47 33 63 35'],
    BALLOON_PEARL_FRONT,
    ['M30 32 Q34 16 47 16 Q58 16 63 27 Q53 33 30 32Z', 'M30 36 Q49 36 62 31'],
    ['M32 37 Q35 28 39 28 Q46 34 51 29 Q57 30 60 37Z'],
    ['M32 33 Q34 13 49 13 Q62 13 67 33Z', 'M34 37 Q50 39 66 36'],
  ],
}
function pearlBalloonFrames(frames, direction) {
  return frames.map((frame, i) => {
    const [shell, brim] = BALLOON_PEARL[direction][i]
    return frame + pearlSheen(`pearl-balloon-${direction}-${i}`, shell, '', brim)
  })
}

function rankedReference(p, pearl = false) {
  const { lens: [x, y], cape } = SUPREME_TRIM[p.reference]
  const frozen = p.reference === 'frozen'
  const cloak = path(cape, pearl ? (frozen ? '#bedbee' : '#fff8ed') : (frozen ? '#6f709e' : '#b92d3d'), {
    stroke: frozen ? '#456789' : pearl ? '#d5a83c' : OUT, 'stroke-width': 1.7, 'stroke-linejoin': 'round',
  })
  const trim = g(`translate(${x} ${y})`, path(
    'M0,0 H12 Q12,8 6,8 Q0,8 0,0 Z M12,1 Q14,-1 16,1 M16,0 H28 Q28,8 22,8 Q16,8 16,0 Z',
    'none', { stroke: frozen ? '#c2cfb3' : '#ffca49', 'stroke-width': 1.25 },
  ))
  let figure = rainbowReference.unit_cmd[p.reference]
  if (pearl) {
    const tint = frozen ? [.08, .13, .19] : [.18, .15, .20]
    figure = frozen
      ? recolorReferenceHelmet(figure, p.reference, 'legend', tint.map((offset) => [.9, offset]))
      : recolorReferenceHelmet(figure, p.reference, 'legend', [[1, 0], [.98, 0], [1, 0]], true,
        [0, .12, .48, .79, .93, .96, .98, .99, 1])
    const offset = REFERENCE_PEARL_OFFSETS[p.reference]
    const id = `pearl-ref-${p.reference}`
    figure += `<g opacity="${frozen ? .52 : 1}">` + g(`translate(${offset[0]} ${offset[1]})`, pearlSheen(id,
      'M24 37 Q28 15 47 15 Q64 15 69 37Z',
      'M30 28 Q33 21 41 19', 'M25 38 H69', true)) + '</g>'
  }
  const sparkle = pearl && !frozen ? twinkle(72, 19, 4) + twinkle(23, 15, 2.5) : ''
  return posed(p, (frozen ? figure + cloak : cloak + figure) + trim + sparkle)
}

const REFERENCE_MOTIONS = {
  idle: { ...UNIT_MOTIONS.idle, frames: UNIT_MOTIONS.idle.frames.map((p) => ({ ...p, reference: 'idle' })) },
  attack: { ...UNIT_MOTIONS.attack, frames: ['gather', 'gather', 'release', 'release', 'idle'].map((reference) => ({ reference })) },
  frozen: { ...UNIT_MOTIONS.frozen, frames: [{ reference: 'frozen' }] },
  throw: {
    ...UNIT_MOTIONS.throw,
    frames: [
      { reference: 'gather' },
      { profile: 'windup' },
      { profile: 'release' },
      { profile: 'follow' },
      { reference: 'idle' },
    ],
  },
}

export const rainbowBalloonThrow = {
  motion: 'balloonThrow',
  verticalMotion: 'balloonThrowVertical',
  verticalHand: { down: { x: 48, y: 80 }, up: { x: 48, y: 11 } },
  fps: UNIT_MOTIONS.throw.fps,
  releaseFrame: 3,
  hand: { x: 27, y: 55 },
}

export const usesBalloonThrow = (id) => id === 'unit_t6' || Object.hasOwn(rankBalloonFrames, id)

const balloonMotions = (horizontal, vertical) => ({
  ...REFERENCE_MOTIONS,
  [rainbowBalloonThrow.motion]: {
    fps: rainbowBalloonThrow.fps,
    loop: false,
    frames: horizontal.map((balloonFrame) => ({ balloonFrame })),
  },
  [rainbowBalloonThrow.verticalMotion]: {
    fps: rainbowBalloonThrow.fps,
    loop: false,
    frames: vertical.map((balloonFrame) => ({ balloonFrame })),
  },
})
const RAINBOW_BALLOON_MOTIONS = balloonMotions(rainbowBalloonFrames, rainbowVerticalBalloonFrames)
const RANK_BALLOON_MOTIONS = Object.fromEntries(Object.entries(rankBalloonFrames).map(
  ([id, { horizontal, vertical }]) => [id, id === 'unit_leg'
    ? balloonMotions(pearlBalloonFrames(horizontal, 'horizontal'), pearlBalloonFrames(vertical, 'vertical'))
    : balloonMotions(horizontal, vertical)],
))

// 타격 프레임의 왼쪽 주먹 바깥쪽을 발밑 기준 좌표로 계산한다.
const strikeAngle = STRIKE.lean * Math.PI / 180
const strikeX = 48 - STRIKE.arm.hand[0] - 4.2
const strikeY = STRIKE.arm.hand[1] - 88
export const unitStrike = {
  x: (strikeX * Math.cos(strikeAngle) - strikeY * Math.sin(strikeAngle)) / SIZE,
  y: (strikeX * Math.sin(strikeAngle) + strikeY * Math.cos(strikeAngle)) / SIZE,
  frameMs: 1000 / UNIT_MOTIONS.attack.fps,
  atMs: UNIT_MOTIONS.attack.frames.indexOf(STRIKE) * 1000 / UNIT_MOTIONS.attack.fps,
}

// 던지는 물건의 중심은 왼손 끝에서 출발한다.
const throwX = 48 - THROW_RELEASE.arm.hand[0]
const throwY = THROW_RELEASE.arm.hand[1] - 88
const throwAngle = THROW_RELEASE.lean * Math.PI / 180
export const unitThrow = {
  x: (throwX * Math.cos(throwAngle) - throwY * Math.sin(throwAngle)) / SIZE,
  y: (throwX * Math.sin(throwAngle) + throwY * Math.cos(throwAngle)) / SIZE,
  atMs: UNIT_MOTIONS.throw.frames.indexOf(THROW_RELEASE) * 1000 / UNIT_MOTIONS.throw.fps,
}


/**
 * 던지기 모션에서 소품이 있는 자리 (2026-12-02 성능): 소품 시트에 던지기·비행 줄을 따로 그리면
 * 소품이 손 밖(왼손·발밑)까지 움직여 시트의 잘라 낸 칸이 커지고 줄도 늘어 그림 메모리가 크게 늚 →
 * 시트엔 안 그리고, 게임이 대기 첫 프레임(오른손 HOLD 자리)을 옮기고 돌려서 그림. 좌표는 프레임(96) 안, 각도는 도.
 * frames[i] = 그 프레임의 손 자리·각도 (null = 손에 없음 — 날아가는 중). fixed = 손목이 돌아도 안 도는 소품
 */
export const unitThrowTool = {
  hold: { x: HOLD.hand[0], y: HOLD.hand[1], angle: HOLD.angle },
  frames: UNIT_MOTIONS.throw.frames.map((f) => {
    if (f.toolHidden) return null
    const a = f.toolArm ?? HOLD
    const lean = f.lean ?? 0
    const rad = lean * Math.PI / 180
    const x = (a.hand[0] - 48) * (f.sx ?? 1)
    const y = (a.hand[1] - 88) * (f.sy ?? 1)
    return {
      x: 48 + x * Math.cos(rad) - y * Math.sin(rad),
      y: 88 + (f.dy ?? 0) + x * Math.sin(rad) + y * Math.cos(rad),
      angle: a.angle + lean,
    }
  }),
  fps: UNIT_MOTIONS.throw.fps,
  /** 날아갈 때 처음 각도 */
  flightAngle: -25,
  fixed: Object.entries(TOOLS).filter(([, t]) => t.fixed).map(([k]) => `tool_${k}`),
}

// ── 몬스터: 슬라임 1종 + 소품(옷)으로 특성 구분 (2026-11-27 확정) ──
// 오른쪽을 보고 그림. 소품은 겹 3개: back(몸 뒤) · face(몸 위, 눈 아래) · front(맨 앞)
// p.phase = 걷기 프레임 번호(0~5) → 날개·망토·목도리가 흔들림
function slimeBody(color, T) {
  return path('M29,88 C14,88 9,82 9,72 C9,55 25,33 48,33 C71,33 87,55 87,72 C87,82 82,88 67,88 Q48,90 29,88 Z', T(color)) +
    path('M14,77 Q24,85 48,85 Q72,85 82,77 Q78,88 66,88 H30 Q18,88 14,77 Z', T(mix(color, OUT, 0.10)), { 'stroke-width': 0 }) +
    ell(29, 48, 6, 2.8, T('#ffffff'), { transform: 'rotate(-36 29 48)', 'stroke-width': 0, opacity: 0.94 })
}

function slimeFace(p, T) {
  const eye = p.eyes && p.eyes !== 'open'
    ? eyes(p, 38, 61, 62, 0.9)
    : circ(38, 62, 3.2, T(OUT), { 'stroke-width': 0 }) + circ(61, 62, 3.2, T(OUT), { 'stroke-width': 0 })
  return eye + mouth(p, 50, 69, 3.7)
}

/** 길 위에 놓이는 바나나 껍질. 접힌 안쪽은 연노랑. */
const bananaPeel = (T) =>
  path('M-5,-2 Q-13,-7 -15,-3 Q-10,2 -5,3 L7,4 Q11,4 16,1 Q16,-3 11,-2 Q8,-1 5,-3Z', T('#ffc34b')) +
  path('M0,-15 Q6,-16 8,-12 Q9,-8 7,-3 Q4,3 8,6 Q14,8 16,13 Q9,14 4,11 Q-2,8 -2,2 Q-3,-8 0,-15Z', T('#ffc14c')) +
  path('M1,-15 L2,-19 Q4,-20 7,-18 L6,-14 Q5,-7 1,0 Q-2,8 -8,11 Q-14,14 -20,12 Q-19,9 -13,7 Q-8,5 -6,-1 Q-3,-11 1,-15Z', T('#ffda50')) +
  path('M-17,11 Q-8,9 -4,2 Q-2,-4 1,-9 M3,-1 Q0,7 7,10 M3,-17 L5,-16.5', 'none', { stroke: T('#fff1a0'), 'stroke-width': 1.5 })

/** 소품 그리기. T = 물들이기(맞음·얼음) */
const ACCESSORIES = {
  plain: () => ({}),
  firstAid: (p, T) => ({ front: g('translate(68 65) rotate(8)',
    path('M-4,-10 V-13 Q-4,-15 -2,-15 H2 Q4,-15 4,-13 V-10', 'none', { 'stroke-width': 2.5 }) +
    toolRect(-11,-10,22,17,4,T('#fff1dc')) +
    path('M-2,-7 H2 V-3 H6 V1 H2 V5 H-2 V1 H-6 V-3 H-2Z', T('#e85d62'), { 'stroke-width': 0 })) }),
  banana: (p, T) => ({ front: g('translate(44 32) rotate(-8) scale(.88)', bananaPeel(T)) }),
  cape: (p, T) => {
    const f = [0, 1, 2, 1, 0, -1][p.phase ?? 0]
    return {
      face: path(`M18,56 Q10,56 11,64 L${4 - f},86 Q25,87 48,72 Q67,86 ${92 + f},87 L85,63 Q86,56 78,56 Q74,66 48,68 Q25,66 18,56Z`, T('#794989')),
      front: circ(48, 72, 6, T('#ffd05b')),
    }
  },
  hat: (p, T) => ({
    front:
      path(`M62,38 Q70,${14 + ((p.phase ?? 0) % 2) * 2} 90,8 Q84,26 70,40 Z`, T('#e53935')) +
      ell(50, 44, 25, 4.5, T('#1b5e20')) +
      path('M30,43 Q44,16 70,42 Z', T('#2e7d32')),
  }),
  helmet: (p, T) => ({
    front:
      path('M20,33 Q11,40 9,52 Q16,60 25,55 L34,38Z', T('#575469')) +
      path('M70,38 L77,55 Q86,58 90,49 Q87,39 78,33Z', T('#575469')) +
      path('M19,34 Q21,19 35,16 L48,12 Q57,11 70,18 Q79,23 80,35 L54,48 Q48,50 43,47Z', T('#68677d')) +
      ell(36, 24, 7, 2.6, T('#f6f6ff'), { transform: 'rotate(-28 36 24)', 'stroke-width': 0 }),
  }),
  backpack: (p, T) => ({
    back:
      path('M5,48 V45 Q5,40 10,40 H15 Q20,40 20,46', 'none', { stroke: T('#65422f'), 'stroke-width': 3 }) +
      path('M1,48 Q4,44 13,44 H22 Q28,44 30,53 L29,76 Q28,82 22,82 H5 Q-2,81 -2,74 V56 Q-2,51 1,48Z', T('#a77750')) +
      path('M-2,55 Q-1,47 8,46 H18 Q22,49 22,56 Q15,61 7,60 Q1,59 -2,55Z', T('#d6a572')) +
      path('M1,67 Q6,63 12,66 L13,75 Q8,79 2,76Z', T('#bf8d61'), { 'stroke-width': 1.7 }) +
      path('M5,58 V63', 'none', { stroke: T('#f6d28a'), 'stroke-width': 2.2 }),
  }),
  armor: (p, T) => ({
    face:
      path('M26,76 Q50,70 82,76 L80,88 L28,88 Z', T('#b0bec5')) +
      path('M54,72 L54,88', 'none', { 'stroke-width': 1.5 }) +
      ell(22, 70, 9, 7, T('#90a4ae')) +
      circ(40, 81, 1.6, OUT, { 'stroke-width': 0 }) +
      circ(68, 81, 1.6, OUT, { 'stroke-width': 0 }),
  }),
  wings: (p, T) => {
    const f = [0, 3, 5, 3, 0, -2][p.phase ?? 0]
    const wing = path('M25,49 Q13,48 11,42 Q4,40 7,35 Q0,31 5,25 Q11,19 26,30 L39,43Z', T('#fffaf7'))
    return { back: g(`rotate(${f} 27 44)`, wing) + g(`translate(96 0) scale(-1 1) rotate(${f} 27 44)`, wing) }
  },
  speedPin: (p, T, ctx) => {
    const spot = ctx.acc.includes('helmet') ? '66 31' : '70 45'
    return {
      front: g(`translate(${spot}) rotate(21) scale(.79)`,
        path('M3,-17 L-9,0 H-1 L-4,13 L11,-4 H3 L7,-17Z', T('#ffd557'), { 'stroke-linejoin': 'round' }) +
          path('M3,-12 L-3,-4', 'none', { stroke: T('#fff3a0'), 'stroke-width': 1.8 }),
      ),
    }
  },
  ribbon: (p, T) => ({
    front: path('M38,40 L24,30 L26,48 Z', T('#e91e63')) + path('M38,40 L52,28 L54,46 Z', T('#e91e63')) + circ(38, 40, 4.5, T('#f06292')),
  }),
  scarf: (p, T) => {
    const f = [0, 2, 4, 2, 0, -2][p.phase ?? 0]
    return {
      face:
        path(`M22,70 L${10 - f},86 L20,88 L30,74 Z`, T('#1565c0')) +
        path('M14,66 Q48,77 84,66 L85,74 Q48,85 13,74 Z', T('#1e88e5')) +
        path('M30,70 L32,78 M46,72 L46,80 M62,72 L60,80', 'none', { stroke: T('#ffffff'), 'stroke-width': 2.5 }),
      front: star(80, 40, 5, T('#e1f5fe')),
    }
  },
  flower: (p, T) => {
    let s = ''
    for (let k = 0; k < 5; k++) {
      const a = (Math.PI * 2 * k) / 5
      s += circ(38 + Math.cos(a) * 6, 36 + Math.sin(a) * 6, 5, T('#f48fb1'))
    }
    return { front: s + circ(38, 36, 4, T('#ffeb3b')) + path('M44,42 Q50,46 54,44', 'none', { stroke: T('#43a047'), 'stroke-width': 3 }) }
  },
  mushroom: (p, T) => ({
    front:
      path('M8,52 Q10,14 48,13 Q86,14 88,52 Q48,60 8,52 Z', T('#e53935')) +
      circ(28, 34, 5, T('#ffffff'), { 'stroke-width': 0 }) +
      circ(50, 24, 6, T('#ffffff'), { 'stroke-width': 0 }) +
      circ(70, 36, 5, T('#ffffff'), { 'stroke-width': 0 }) +
      circ(42, 44, 3.5, T('#ffffff'), { 'stroke-width': 0 }),
  }),
  sneakers: (p, T) => {
    const f = [2, 1, 0, -1, -2, -1][p.phase ?? 0]
    const shoe = (x) => ell(x, 87, 12, 6.5, T('#e53935')) + path(`M${x - 11},90 L${x + 11},90`, 'none', { stroke: T('#ffffff'), 'stroke-width': 2.5 })
    return {
      front: shoe(32 + f * 2) + shoe(64 - f * 2) + path('M14,58 L5,56 M14,66 L5,66', 'none', { stroke: T('#ffffff'), 'stroke-width': 2.5, opacity: 0.8 }),
    }
  },
  spring: (p, T) => {
    // 몸 아래에 튀어나온 큰 용수철 두 개 (앞에 그려서 잘 보이게)
    const coil = (x) =>
      path(`M${x - 8},80 L${x + 8},83 L${x - 8},86 L${x + 8},89 L${x - 8},92 L${x + 8},95`, 'none', { stroke: OUT, 'stroke-width': 5 }) +
      path(`M${x - 8},80 L${x + 8},83 L${x - 8},86 L${x + 8},89 L${x - 8},92 L${x + 8},95`, 'none', { stroke: T('#cfd8dc'), 'stroke-width': 2.5 })
    return { front: coil(30) + coil(66) }
  },
  halo: (p, T) => ({
    front: ell(48, 22, 17, 5, 'none', { stroke: T('#ffca28'), 'stroke-width': 4.5 }) + ell(48, 22, 17, 5, 'none', { stroke: '#fff59d', 'stroke-width': 1.5 }),
  }),
  fan: (p, T) => {
    const a = (p.phase ?? 0) % 2 ? 6 : 0
    return {
      front: g(
        `rotate(${a} 80 74)`,
        path('M80,74 L62,52 Q78,38 94,54 Z', T('#ef5350')) +
          path('M80,74 L70,46 M80,74 L80,44 M80,74 L90,48', 'none', { stroke: T('#ffffff'), 'stroke-width': 1.8 }) +
          path('M80,74 L84,84', 'none', { stroke: T('#6d4c41'), 'stroke-width': 4 }),
      ),
    }
  },
  brush: (p, T) => ({
    front:
      path('M92,48 L72,80', 'none', { stroke: T('#8d6e63'), 'stroke-width': 5 }) +
      path('M74,77 Q64,86 68,92 Q76,90 77,81 Z', T('#212121')) +
      circ(58, 90, 2.5, T('#212121'), { 'stroke-width': 0 }) +
      circ(86, 92, 2, T('#212121'), { 'stroke-width': 0 }),
  }),
  // 소라 껍데기를 등에 짊어짐 (맞으면 숨는 느낌) — 부채와 모양이 겹치지 않게 등 쪽
  shell: (p, T) => ({
    back:
      path('M8,14 L18,26 Q4,36 8,52 Q14,64 30,62 Q44,58 42,42 Q40,26 22,24 Z', T('#ffab91')) +
      path('M24,32 Q36,32 35,44 Q33,54 23,53 Q15,51 16,43 Q18,37 25,39 Q30,41 28,46', 'none', { stroke: T('#e64a19'), 'stroke-width': 2.2 }),
  }),
  // 눈꽃 삔 (2026-11-30 사용자: 얼리기 슬라임) — 몸 왼쪽(뒤쪽) 위에 꽂은 육각 눈꽃 (투구·모자를 써도 보이고, 앞쪽 부채와 안 겹치는 자리)
  snowpin: (p, T) => {
    const cx = 18
    const cy = 72
    let arms = ''
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI * k) / 3
      const x = cx + Math.cos(a) * 11
      const y = cy + Math.sin(a) * 11
      const bx = cx + Math.cos(a) * 5.5
      const by = cy + Math.sin(a) * 5.5
      const l = a + 0.9
      const r = a - 0.9
      arms += `M${cx},${cy} L${x.toFixed(1)},${y.toFixed(1)} M${bx.toFixed(1)},${by.toFixed(1)} L${(bx + Math.cos(l) * 3).toFixed(1)},${(by + Math.sin(l) * 3).toFixed(1)} M${bx.toFixed(1)},${by.toFixed(1)} L${(bx + Math.cos(r) * 3).toFixed(1)},${(by + Math.sin(r) * 3).toFixed(1)} `
    }
    return {
      front:
        path(arms, 'none', { stroke: OUT, 'stroke-width': 5, 'stroke-linecap': 'round' }) +
        path(arms, 'none', { stroke: T('#e1f5fe'), 'stroke-width': 2.6, 'stroke-linecap': 'round' }) +
        circ(cx, cy, 3.2, T('#4fc3f7'), { 'stroke-width': 1.5 }),
    }
  },
  mask: (p, T) => ({
    face:
      `<rect x="42" y="53" width="40" height="14" rx="6" fill="${T('#263238')}" stroke="${OUT}" stroke-width="${SW}"/>` +
      path('M42,58 L32,54 M42,62 L30,64', 'none', { stroke: T('#263238'), 'stroke-width': 3 }) +
      ell(54, 60, 5, 5.5, '#ffffff', { 'stroke-width': 0 }) +
      ell(70, 60, 5, 5.5, '#ffffff', { 'stroke-width': 0 }),
  }),
  glasses: () => ({
    front:
      circ(54, 60, 7.5, 'none', { 'stroke-width': 2.5 }) +
      circ(70, 60, 7.5, 'none', { 'stroke-width': 2.5 }) +
      path('M61.5,60 L62.5,60 M46.5,59 L38,56', 'none', { 'stroke-width': 2.5 }),
  }),
  // 속도: 스케이트보드 (2026-11-27 운동화 대신). 걸을 때 보드가 살짝 기울고 뒤로 바람 줄
  skateboard: (p, T) => {
    const tilt = [0, -2, -3, -2, 0, 1][p.phase ?? 0]
    return {
      front: g(
        `rotate(${tilt} 48 90)`,
        circ(23, 96, 4.2, T('#444353')) + circ(73, 96, 4.2, T('#444353')) +
          circ(23, 96, 1.5, T('#fcdf8b'), { 'stroke-width': 0 }) +
          circ(73, 96, 1.5, T('#fcdf8b'), { 'stroke-width': 0 }) +
          path('M6,84 Q12,88 22,88 H73 Q83,88 90,81 Q93,89 82,93 H17 Q8,93 6,84Z', T('#2ba995')) +
          path('M20,89 H75', 'none', { stroke: T('#a1f3d0'), 'stroke-width': 1.5 }),
      ),
    }
  },
  kingHat: (p, T, ctx) => {
    const up = ctx?.acc.includes('helmet') ? 23 : 0
    return {
      front: g(`translate(0 ${-up})`,
        path('M23,38 L18,23 Q17,19 22,18 L28,17 Q32,16 35,23 L42,15 Q48,7 54,15 L61,23 Q64,16 68,17 L74,18 Q79,19 78,23 L73,38 Q48,33 23,38Z', T('#ffd05a')) +
        path('M48,17 L55,24 L48,31 L41,24Z', T('#ef6285'))),
    }
  },
  plume: (p, T, ctx) => {
    const wave = ((p.phase ?? 0) % 2) * 2
    const king = ctx?.acc.includes('kingHat')
    const up = king && ctx?.acc.includes('helmet') ? 12 : 0
    // 왕 모자면 모자 옆 띠에, 투구면 투구 꼭대기 옆에 꽂음
    const [bx, by] = king ? [64, 30 - up] : [58, 26]
    return { front: path(`M${bx},${by} Q${bx + 8},${by - 16 + wave} ${bx + 24},${by - 22} Q${bx + 16},${by - 8} ${bx + 4},${by + 3} Z`, T('#e53935')) }
  },
  crown: (p, T) => ({
    front:
      path('M30,42 L31,20 L40,31 L48,15 L56,31 L65,20 L66,42 Z', T('#ffc107')) +
      circ(48, 34, 3, T('#e53935')) +
      circ(37, 37, 2.2, T('#42a5f5')) +
      circ(59, 37, 2.2, T('#42a5f5')),
  }),
}

/** 소품을 입은 슬라임 한 장 */
function dressedSlime(p, m) {
  const T = tinter(p)
  const ctx = { acc: m.acc }
  const parts = m.acc.map((a) => ACCESSORIES[a](p, T, ctx))
  const layer = (k) => parts.map((x) => x[k] ?? '').join('')
  return layer('back') + slimeBody(m.body, T) + layer('face') + slimeFace(p, T) + layer('front')
}

const stunStars = (i) => {
  let s = ''
  for (let k = 0; k < 3; k++) {
    const a = (Math.PI * 2 * k) / 3 + (i * Math.PI) / 6
    s += star(48 + Math.cos(a) * 20, 18 + Math.sin(a) * 6, 5, '#ffeb3b')
  }
  return s
}
const puff = (i) => {
  let s = ''
  for (let k = 0; k < 5; k++) {
    const a = (Math.PI * 2 * k) / 5
    const r = 14 + i * 8
    s += circ(48 + Math.cos(a) * r, 64 + Math.sin(a) * r * 0.6, 7 - i, '#eeeeee', { 'stroke-width': 0, opacity: 1 - i * 0.18 })
  }
  return s
}

function monsterMotions(extraWalk) {
  return {
    walk: {
      fps: 10,
      loop: true,
      frames: [
        { sy: 1, ...extraWalk(0) },
        { sy: 0.92, sx: 1.05, ...extraWalk(1) },
        { sy: 0.88, sx: 1.08, ...extraWalk(2) },
        { sy: 1.0, dy: -3, ...extraWalk(3) },
        { sy: 1.08, sx: 0.95, dy: -6, ...extraWalk(4) },
        { sy: 1.04, dy: -3, ...extraWalk(5) },
      ],
    },
    hit: {
      fps: 12,
      loop: false,
      frames: [
        { tint: ['#ffffff', 0.75], sx: 1.1, sy: 0.88, eyes: 'squint', mouth: 'open', lean: -6 },
        { tint: ['#ffffff', 0.35], sx: 0.96, sy: 1.04, eyes: 'squint', lean: -2 },
      ],
    },
    stun: {
      fps: 8,
      loop: true,
      frames: [0, 1, 2, 3].map((i) => ({ eyes: 'spiral', mouth: 'flat', lean: [-6, 0, 6, 0][i], fx: stunStars(i) })),
    },
    die: {
      fps: 12,
      loop: false,
      frames: [0, 1, 2, 3, 4].map((i) => ({
        eyes: 'x',
        mouth: 'open',
        sy: 1 - i * 0.17,
        sx: 1 + i * 0.08,
        tint: ['#9e9e9e', 0.15 + i * 0.15],
        opacity: 1 - i * 0.18,
        fx: i >= 1 ? puff(i - 1) : '',
      })),
    },
  }
}

/**
 * 몬스터 12종 (게임에 나옴): 슬라임 + 높은 능력치의 소품 (2026-11-27)
 * 체력 = 배낭, 방어 = 갑옷, 민첩 = 깃털 모자, 속도 = 운동화 → 두 가지 높은 종류는 소품 두 개
 * 몸 색은 packages/defense/src/stages.ts 의 MONSTER_BASES 와 같게
 */
/** 소품 겹치는 순서 (뒤 → 앞) */
const ACC_ORDER = ['cape', 'backpack', 'armor', 'sneakers', 'skateboard', 'hat', 'helmet', 'crown', 'kingHat', 'plume', 'speedPin']
const TRAIT_ACC = { hp: 'backpack', armor: 'helmet', agi: 'cape' }
const GAME_MONSTERS = {
  normal: { name: '보통', body: '#b3db65', traits: [] },
  hp: { name: '튼튼이 (체력)', body: '#a1887f', traits: ['hp'] },
  armor: { name: '단단이 (방어)', body: '#b9bbc7', traits: ['armor'] },
  agi: { name: '날렵이 (민첩)', body: '#bf96da', traits: ['agi'] },
  spd: { name: '날쌘돌이 (속도)', body: '#81d2ff', traits: ['spd'] },
  hp_armor: { name: '철벽이 (체력·방어)', body: '#78909c', traits: ['hp', 'armor'] },
  hp_agi: { name: '끈질이 (체력·민첩)', body: '#81c784', traits: ['hp', 'agi'] },
  hp_spd: { name: '돌진이 (체력·속도)', body: '#ff8a65', traits: ['hp', 'spd'] },
  armor_agi: { name: '방패꾼 (방어·민첩)', body: '#9575cd', traits: ['armor', 'agi'] },
  armor_spd: { name: '기사 (방어·속도)', body: '#64b5f6', traits: ['armor', 'spd'] },
  agi_spd: { name: '바람이 (민첩·속도)', body: '#f06292', traits: ['agi', 'spd'] },
  boss: { name: '보스 (왕관)', body: '#fa78ab', traits: [], extra: ['kingHat'] }, // 2026-11-30 사용자: 망토 뺌 (모자만)
}
/** 특성에 맞는 소품을 뒤에서 앞으로 겹친다. */
function accFor(traits, extra = []) {
  const speedProp = traits.includes('hp') ? 'skateboard' : 'speedPin'
  return [...traits.map((trait) => trait === 'spd' ? speedProp : TRAIT_ACC[trait]), ...extra]
    .sort((a, b) => ACC_ORDER.indexOf(a) - ACC_ORDER.indexOf(b))
}

/** 보스: 탄마다 섞는 특성(3개 이상)에 따라 그림이 다름 → 조합마다 한 장 (mon_boss_hp_armor_agi 등) */
const TRAIT_ORDER = ['hp', 'armor', 'agi', 'spd']
const BOSS_COMBOS = [
  ['hp', 'armor', 'agi'],
  ['hp', 'armor', 'spd'],
  ['hp', 'agi', 'spd'],
  ['armor', 'agi', 'spd'],
  ['hp', 'armor', 'agi', 'spd'],
]
const TRAIT_KO = { hp: '체력', armor: '방어', agi: '민첩', spd: '속도' }

const MONSTERS = Object.fromEntries([
  ...Object.entries(GAME_MONSTERS).map(([id, m]) => [`mon_${id}`, { name: m.name, body: m.body, acc: accFor(m.traits, m.extra) }]),
  ...BOSS_COMBOS.map((c) => [
    `mon_boss_${c.join('_')}`,
    { name: `보스 (${c.map((t) => TRAIT_KO[t]).join('·')})`, body: '#fa78ab', acc: accFor(c, ['kingHat']) },
  ]),
])
void TRAIT_ORDER
// 왼쪽 보스 시트 ID는 기존 호출과 호환되도록 유지한다.
for (const [id, m] of Object.entries(MONSTERS)) if (m.acc.includes('kingHat')) MONSTERS[`${id}_m`] = { ...m, name: `${m.name} (왼쪽용)` }

/** 몬스터 능력용 소품 시안 (아직 게임엔 안 씀 — "능력자" 표시용 후보) */
const ACC_SAMPLES = {
  acc_snowpin: { name: '[사용] 눈꽃 삔 — 얼리기', body: '#ffae63', acc: ['snowpin'] },
  acc_scarf: { name: '[대기] 목도리', body: '#b3e5fc', acc: ['scarf'] },
  acc_flower: { name: '[대기] 꽃 머리핀 — 완전 회복', body: '#c5e1a5', acc: ['flower'] },
  acc_mushroom: { name: '[대기] 버섯 모자 — 전체 회복', body: '#ffe0b2', acc: ['mushroom'] },
  acc_wings: { name: '[대기] 날개', body: '#fff176', acc: ['wings'] },
  acc_spring: { name: '[대기] 스프링 — 순간이동', body: '#9ccc65', acc: ['spring'] },
  acc_halo: { name: '[사용] 천사 고리 — 무적', body: '#e1bee7', acc: ['halo'] },
  acc_fan: { name: '[사용] 부채 — 날려 보내기', body: '#81d4fa', acc: ['fan'] },
  acc_brush: { name: '[대기] 먹물 붓 — 약화', body: '#9e9e9e', acc: ['brush'] },
  acc_shell: { name: '[대기] 소라 껍데기 — 단단해지기', body: '#ffccbc', acc: ['shell'] },
  acc_helmet: { name: '[사용] 투구 (방어 특성)', body: '#90a4ae', acc: ['helmet'] },
  acc_ribbon: { name: '[대기] 리본', body: '#f8bbd0', acc: ['ribbon'] },
  acc_mask: { name: '[대기] 복면', body: '#ba68c8', acc: ['mask'] },
  acc_glasses: { name: '[대기] 안경', body: '#fff59d', acc: ['glasses'] },
}

/**
 * 슬라임 기술 소품 (2026-11-30 사용자): 그 기술을 가진 슬라임 위에 겹쳐 그리는 그림 (몸 없이 소품만, 슬라임과 같은 모션·같은 들썩임).
 * 게임은 apps/web/src/draw.ts MON_AB_PROPS 로 그림. 짝을 바꾸려면 여기와 draw.ts 둘 다
 */
const MON_AB_PROPS = { invincible: ['halo'], scatter: ['fan'], freeze: ['snowpin'], banana: ['banana'], rescue: ['firstAid'] }
const MON_AB_NAMES = { invincible: '천사 고리 — 무적', scatter: '부채 — 날려 보내기', freeze: '눈꽃 삔 — 얼리기', banana: '바나나 껍질 — 이동속도 증가', rescue: '구급가방 — 응급처치' }
function propLayer(p, acc) {
  const T = tinter(p)
  const parts = acc.map((a) => ACCESSORIES[a](p, T, { acc }))
  return parts.map((x) => (x.face ?? '') + (x.front ?? '')).join('')
}

/** 별칭 (지금은 없음) */
export const ALIASES = {}

/** 모든 개체 목록 */
export function entities() {
  const list = []
  for (const t of TIERS) {
    const reference = rainbowReference[t.id]
    list.push({
      id: t.id, name: t.name, kind: 'unit',
      motions: t.id === 'unit_t6' ? RAINBOW_BALLOON_MOTIONS : RANK_BALLOON_MOTIONS[t.id] ?? REFERENCE_MOTIONS,
      draw: (p) => {
        if (p.balloonFrame) return p.balloonFrame
        if (p.profile) return profileThrow(t, p.profile)
        if (t.id === 'unit_leg' || t.id === 'unit_sup') return rankedReference(p, t.id === 'unit_leg')
        if (reference) return posed(p, reference[p.reference])
        return basicReference(t, p)
      },
    })
  }
  // 소품을 든 병사에게만 넓은 얼음이 필요하다. 별도 시트에는 빙결 한 프레임만 둔다.
  for (const t of TIERS) list.push({
    id: `${t.id}_equipped_ice`,
    name: `${t.name} · 소품 빙결`,
    kind: 'unit',
    motions: { frozen: UNIT_MOTIONS.frozen },
    draw: (p) => human(t, { ...p, fx: equippedIce }),
  })
  // 도구 겹 그림: 몸과 같은 모션(대기·공격·얼음) — 얼음 모션에선 게임이 도구를 몸 뒤에 그림. 던지기·비행은 시트에 없음 (unitThrowTool)
  const { throw: _throw, ...TOOL_MOTIONS } = UNIT_MOTIONS
  for (const [kind, t] of Object.entries(TOOLS)) list.push({ id: `tool_${kind}`, name: t.name, kind: 'unit', motions: TOOL_MOTIONS, draw: (p) => toolLayer(kind, p) })
  list.push({
    id: 'map_checkpoint', name: '검문 차단기', kind: 'monster',
    motions: { idle: { fps: 1, loop: false, frames: [{}] } },
    draw: () => g('translate(48 88)', checkpointGate()),
  })
  list.push({
    id: 'map_obstacle', name: '윤형 철조망 구조물', kind: 'monster',
    motions: { idle: { fps: 1, loop: false, frames: [{}] } },
    draw: () => g('translate(48 88)', barbedWireBarrier()),
  })
  list.push({
    id: 'map_mine', name: '길에 묻힌 지뢰', kind: 'monster',
    motions: { idle: { fps: 1, loop: false, frames: [{}] } },
    draw: () => g('translate(48 86)', ell(0, 2, 30, 6, '#513c14', { 'stroke-width': 0, opacity: 0.2 }) + mineDisc((color) => color, 27)),
  })
  list.push({
    id: 'map_construction', name: '공사중 가로대와 라바콘', kind: 'monster',
    motions: { idle: { fps: 1, loop: false, frames: [{}] } },
    draw: () => g('translate(48 88)', constructionBarrier()),
  })
  list.push({
    id: 'map_banana_peel', name: '길에 놓인 바나나 껍질', kind: 'monster',
    motions: { idle: { fps: 1, loop: false, frames: [{}] } },
    draw: () => g('translate(48 88)', ell(0, 6, 19, 4, '#513c14', { 'stroke-width': 0, opacity: 0.17 }) + bananaPeel((color) => color)),
  })
  for (const [kind, acc] of Object.entries(MON_AB_PROPS)) {
    list.push({ id: `mab_${kind}`, name: `[슬라임 기술 소품] ${MON_AB_NAMES[kind]}`, kind: 'monster', motions: monsterMotions((i) => ({ phase: i })), draw: (p) => posed(p, propLayer(p, acc)) })
  }
  for (const [id, m] of [...Object.entries(MONSTERS), ...Object.entries(ACC_SAMPLES)]) {
    list.push({
      id,
      name: m.name,
      kind: 'monster',
      motions: monsterMotions((i) => ({ phase: i })),
      draw: (p) => posed(p, dressedSlime(p, m)) + (p.fx ?? ''),
    })
  }
  return list
}
