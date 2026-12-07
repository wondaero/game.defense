import { FONT } from './format.ts'
import { positionAt, type GameMap } from '@def/defense'
import type { StageTheme } from './format.ts'
import { canvasMb, freeCanvas, onCanvasWipe, watchCanvas, freeCanvasMap } from './canvasMem.ts'

/**
 * 판 바닥 그림 (풀밭 또는 얼음 + 부드러운 길 + 입구·출구). 맵·스킨마다 한 번 그려 두고 재사용.
 * 스킨 (2026-11-28): grass = 풀밭·흙길·꽃 / ice = 눈밭·얼음 길·눈송이·얼음 결정
 * space (우주): 보랏빛 달 표면 블록(구덩이) · 별가루 깔린 어두운 길 · 수정·소행성 · 판 둘레는 별 뜬 밤하늘
 * - 'play'   : 진행 중. 네모 칸 없이 풀밭 위에 길만
 * - 'prepare': 배치 중. 배치 칸을 네모로 보여 줌 + 길 방향 화살표
 */
export type GroundMode = 'play' | 'prepare'

/**
 * 그려 둔 바닥 그림 (2026-11-29 고침): 최근에 쓴 GROUND_KEEP 장만 들고 있고, 밀려난 그림은 메모리를 바로 돌려줌.
 * 예전엔 지우지 않고 계속 쌓았는데, "명장면 다시 보기" 확대 중엔 배율이 매 프레임 달라 프레임마다 새 그림(장당 4~17MB)이 생겨
 * 한 판에 수백 MB 씩 쌓였음 → 휴대폰이 느려지던 원인. 지금은 배율을 0.25 단계로 맞추고(groundScale), 부르는 쪽도 확대 중엔 "최대 확대" 한 가지 배율만 씀
 */
const GROUND_KEEP = 2 // 2026-11-30 3 → 2 (배치용·진행용 한 장씩이면 충분)
/** 바닥 그림 배율 상한 (판 좌표 1px 당 화면 픽셀). 이보다 크게 확대하면 그림을 늘려 씀 */
const GROUND_MAX_SCALE = 4
const cache = new Map<string, HTMLCanvasElement>()
// 캔버스가 통째로 지워지면 바닥 그림도 다시 (2026-11-30)
onCanvasWipe(() => freeCanvasMap(cache))
/** 바로 앞에 쓴 그림 (거의 매 프레임 같은 그림이라 순서 바꾸기를 건너뜀) */
let lastKey = ''

/** 필요한 배율 → 실제로 그려 둘 배율: 0.25 단계로 올림 (화면 폭이 조금 바뀔 때마다 새로 그리지 않게), 1 ~ GROUND_MAX_SCALE */
export const groundScale = (want: number) => Math.min(GROUND_MAX_SCALE, Math.max(1, Math.ceil(want * 4 - 0.001) / 4))

/** 지금 들고 있는 바닥 그림 수 · 메모리(MB) — 개발자 탭 "메모리" 표시용 */
export function groundCacheStats(): { count: number; mb: number } {
  let mb = 0
  for (const cv of cache.values()) mb += canvasMb(cv)
  return { count: cache.size, mb }
}

/** 칸마다 고정된 무작위 (장식 위치용, 매번 같게) */
function hash(x: number, y: number, k: number): number {
  let h = (x * 374761393 + y * 668265263 + k * 2147483647) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

/** 스킨별 색 */
const SKINS = {
  cherry: {
    blade: '#e394ac', pebble: '#f4b0c1',
    slotFill: 'rgba(255,255,255,0.22)', slotLine: '#b46a82', arrow: '#9a5d53',
    plateau: '#f2b6cb', plateauDark: '#e494b2', plateauEdge: '#ac5f7d',
    cliff: '#c98592', cliffDark: '#a15e6c', floor: '#f2d2bc', floorDark: '#dda899',
    bush: '#ec95b3', bushLight: '#ffd3e3', bushDark: '#af6282', margin: '#d084a5',
  },
  sand: {
    blade: '#c79a65', pebble: '#f8e7be',
    slotFill: 'rgba(255,255,255,0.26)', slotLine: '#9e7346', arrow: '#885b34',
    plateau: '#f8dfac', plateauDark: '#e7c695', plateauEdge: '#bb8c60',
    cliff: '#c79361', cliffDark: '#a37653', floor: '#e4be8a', floorDark: '#cda173',
    bush: '#538b65', bushLight: '#a4c47a', bushDark: '#365d5a', margin: '#4b9fad',
  },
  sea: {
    blade: '#9d6349', pebble: '#ceebe2',
    slotFill: 'rgba(255,248,224,0.27)', slotLine: '#744537', arrow: '#326d72',
    plateau: '#dcab78', plateauDark: '#bf875e', plateauEdge: '#875944',
    cliff: '#ae7954', cliffDark: '#7b513d', floor: '#78c4c0', floorDark: '#4da5ab',
    bush: '#728a96', bushLight: '#afc4ca', bushDark: '#475c65', margin: '#246c80',
  },
  grass: {
    top: '#79b85a',
    bottom: '#5f9e48',
    blade: 'rgba(40,90,30,0.45)',
    roadEdge: '#8d6e4a',
    roadFill: '#d9b98a',
    roadLine: 'rgba(255,255,255,0.12)',
    pebble: 'rgba(120,90,60,0.45)',
    slotFill: 'rgba(255,255,255,0.10)',
    slotLine: 'rgba(255,255,255,0.45)',
    arrow: 'rgba(110,75,40,0.55)',
    // 2026-11-30 블록 맵: 솟은 풀밭 · 꺼진 흙길 · 둘레 덤불
    plateau: '#7cc25a',
    plateauDark: '#5ea544',
    plateauEdge: '#3f7d2e',
    cliff: '#9a6b45',
    cliffDark: '#6e4a2f',
    floor: '#e6c88f',
    floorDark: '#cfa86c',
    bush: '#4c8f3a',
    bushLight: '#6fb552',
    bushDark: '#2f6326',
    margin: '#5c9e45',
  },
  ice: {
    top: '#f1f9fd',
    bottom: '#cfe6f2',
    blade: 'rgba(120,170,205,0.5)',
    roadEdge: '#6f93ad',
    roadFill: '#b9d9ea',
    roadLine: 'rgba(255,255,255,0.55)',
    pebble: 'rgba(255,255,255,0.85)',
    slotFill: 'rgba(60,120,170,0.08)',
    slotLine: 'rgba(60,120,170,0.45)',
    arrow: 'rgba(60,100,135,0.55)',
    plateau: '#f4fbff',
    plateauDark: '#dcedf7',
    plateauEdge: '#8fb6cf',
    cliff: '#9cc3dc',
    cliffDark: '#6f9ab8',
    floor: '#c9e3f1',
    floorDark: '#a9cde3',
    bush: '#3f7f6a',
    bushLight: '#eaf6fd',
    bushDark: '#2c5c4d',
    margin: '#d6eaf5',
  },
  space: {
    top: '#2a2560',
    bottom: '#1a1645',
    blade: 'rgba(40,34,95,0.6)',
    roadEdge: '#2c2862',
    roadFill: '#24204f',
    roadLine: 'rgba(255,255,255,0.12)',
    pebble: 'rgba(255,250,220,0.9)',
    slotFill: 'rgba(160,200,255,0.10)',
    slotLine: 'rgba(170,215,255,0.65)',
    arrow: 'rgba(170,215,255,0.65)',
    plateau: '#837fbf',
    plateauDark: '#67639f',
    plateauEdge: '#2c2862',
    cliff: '#4a4590',
    cliffDark: '#2a2660',
    floor: '#262152',
    floorDark: '#15123a',
    bush: '#b388ff',
    bushLight: '#ede7ff',
    bushDark: '#6a3fb5',
    margin: '#100d2c',
  },
} as const
type Theme = keyof typeof SKINS

/** scale = 판 좌표 1px 을 화면 픽셀 몇 개로 그릴지 (보이는 크기 × 기기 배율). groundScale 로 단계에 맞춰 씀 */
export function groundImage(map: GameMap, mode: GroundMode, cell: number, scale: number, theme: StageTheme = 'grass', margin = 0): HTMLCanvasElement {
  scale = groundScale(scale)
  const key = `${map.id}|${mode}|${cell}|${scale}|${theme}|${margin}`
  const S = SKINS[theme]
  const ice = theme === 'ice'
  const space = theme === 'space'
  const hit = cache.get(key)
  if (hit) {
    // 최근에 쓴 것을 맨 뒤로 (Map 은 넣은 순서 → 맨 앞이 가장 오래 안 쓴 것)
    if (key !== lastKey) {
      cache.delete(key)
      cache.set(key, hit)
      lastKey = key
    }
    return hit
  }
  const W = map.width * cell
  const H = map.height * cell
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = Math.round((W + margin * 2) * scale)
  cv.height = Math.round((H + margin * 2) * scale)
  const ctx = cv.getContext('2d')!
  ctx.scale(scale, scale)
  // 판 바깥 여백: 덤불 숲 테두리 (2026-11-30) — 그다음 판 좌표로 옮겨 그림
  if (margin > 0) drawForest(ctx, map, cell, margin, S, theme)
  ctx.translate(margin, margin)

  // ── 블록 맵 (2026-11-30 사용자 참고 그림): 길이 아닌 칸은 솟은 풀밭 블록, 길은 한 단 꺼진 흙바닥 ──
  const r = cell * 0.35
  ctx.save()
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, r)
  ctx.clip()
  const isPath = (x: number, y: number) => x < 0 || y < 0 || x >= map.width || y >= map.height || map.tiles[y]![x] === 'path'
  const raised = (x: number, y: number) => x >= 0 && y >= 0 && x < map.width && y < map.height && map.tiles[y]![x] !== 'path'
  // 1) 바닥(꺼진 흙길): 판 전체를 흙으로 깔고 얼룩
  ctx.fillStyle = S.floor
  ctx.fillRect(0, 0, W, H)
  for (const [i, c] of map.path.entries()) {
    for (let k = 0; k < 3; k++) {
      ctx.fillStyle = S.floorDark
      ctx.globalAlpha = 0.35
      ctx.beginPath()
      ctx.ellipse((c.x + 0.15 + hash(c.x, c.y, 60 + k) * 0.7) * cell, (c.y + 0.3 + hash(c.x, c.y, 70 + k) * 0.6) * cell, 3 + hash(c.x, c.y, 80 + k) * 4, 1.6 + hash(c.x, c.y, 90 + k) * 1.6, 0, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
    if (hash(c.x, c.y, 50 + i) < 0.5) {
      ctx.fillStyle = S.pebble
      ctx.beginPath()
      ctx.ellipse((c.x + 0.3 + hash(c.x, c.y, 51) * 0.4) * cell, (c.y + 0.35 + hash(c.x, c.y, 52) * 0.4) * cell, 2.6, 1.8, 0, 0, Math.PI * 2)
      ctx.fill()
    }
  }
  if (theme === 'sea' || theme === 'cherry') {
    for (const { x, y } of map.path) {
      const px = (x + 0.48 + (hash(x, y, 61) - 0.5) * 0.4) * cell
      const py = (y + 0.53 + (hash(x, y, 62) - 0.5) * 0.4) * cell
      if (theme === 'sea') wave(ctx, px, py, cell * 0.19, '#d4f4e6')
      else petal(ctx, px, py, cell * 0.075, '#e7a2b3')
    }
  }
  // 2) 블록 옆·아래 그림자 (길 쪽으로 살짝)
  const CLIFF = cell * 0.16
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (!raised(x, y)) continue
      ctx.fillStyle = 'rgba(0,0,0,0.16)'
      if (isPath(x, y + 1)) ctx.fillRect(x * cell, (y + 1) * cell, cell, CLIFF + cell * 0.08)
      if (isPath(x + 1, y)) ctx.fillRect((x + 1) * cell, y * cell + cell * 0.1, cell * 0.07, cell)
      if (isPath(x - 1, y)) ctx.fillRect(x * cell - cell * 0.07, y * cell + cell * 0.1, cell * 0.07, cell)
    }
  // 3) 블록 앞면(흙 절벽): 아래가 길인 칸은 아래로 CLIFF 만큼 단면
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (!raised(x, y) || !isPath(x, y + 1)) continue
      const left = isPath(x - 1, y)
      const right = isPath(x + 1, y)
      const x0 = x * cell
      const y0 = (y + 1) * cell
      const gr = ctx.createLinearGradient(0, y0, 0, y0 + CLIFF)
      gr.addColorStop(0, S.cliff)
      gr.addColorStop(1, S.cliffDark)
      ctx.fillStyle = gr
      ctx.beginPath()
      ctx.roundRect(x0, y0 - cell * 0.2, cell, CLIFF + cell * 0.2, [0, 0, right ? cell * 0.16 : 0, left ? cell * 0.16 : 0])
      ctx.fill()
      // 흙 결
      ctx.strokeStyle = 'rgba(0,0,0,0.18)'
      ctx.lineWidth = 1.2
      ctx.beginPath()
      for (let k = 0; k < 3; k++) {
        const sx = x0 + (0.15 + k * 0.3 + hash(x, y, 120 + k) * 0.1) * cell
        ctx.moveTo(sx, y0 + CLIFF * 0.3)
        ctx.lineTo(sx + cell * 0.08, y0 + CLIFF * 0.75)
      }
      ctx.stroke()
    }
  // 4) 블록 윗면 (풀밭): 바깥 모서리만 둥글게 — 이웃 블록끼리는 이어져 한 덩어리
  const R = cell * 0.18
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (!raised(x, y)) continue
      const up = isPath(x, y - 1)
      const dn = isPath(x, y + 1)
      const lf = isPath(x - 1, y)
      const rt = isPath(x + 1, y)
      ctx.fillStyle = S.plateau
      ctx.beginPath()
      ctx.roundRect(x * cell - (lf ? 0 : 0.5), y * cell - (up ? 0 : 0.5), cell + (lf ? 0 : 0.5) + (rt ? 0 : 0.5), cell + (up ? 0 : 0.5) + (dn ? 0 : 0.5), [up && lf ? R : 0, up && rt ? R : 0, dn && rt ? R : 0, dn && lf ? R : 0])
      ctx.fill()
    }
  // 윗면 가장자리: 길과 닿는 변에 진한 테두리 + 안쪽 밝은 줄
  for (let y = 0; y < map.height; y++)
    for (let x = 0; x < map.width; x++) {
      if (!raised(x, y)) continue
      const x0 = x * cell
      const y0 = y * cell
      ctx.lineCap = 'round'
      const edge = (ax: number, ay: number, bx: number, by: number, light: boolean) => {
        ctx.strokeStyle = S.plateauEdge
        ctx.lineWidth = 2.4
        ctx.beginPath()
        ctx.moveTo(ax, ay)
        ctx.lineTo(bx, by)
        ctx.stroke()
        if (light) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'
          ctx.lineWidth = 2
          ctx.beginPath()
          ctx.moveTo(ax, ay + 3)
          ctx.lineTo(bx, by + 3)
          ctx.stroke()
        }
      }
      const i = R * 0.9
      if (isPath(x, y - 1)) edge(x0 + (isPath(x - 1, y) ? i : 0), y0 + 1, x0 + cell - (isPath(x + 1, y) ? i : 0), y0 + 1, true)
      if (isPath(x, y + 1)) edge(x0 + (isPath(x - 1, y) ? i : 0), y0 + cell - 1, x0 + cell - (isPath(x + 1, y) ? i : 0), y0 + cell - 1, false)
      if (isPath(x - 1, y)) edge(x0 + 1, y0 + (isPath(x, y - 1) ? i : 0), x0 + 1, y0 + cell - (isPath(x, y + 1) ? i : 0), false)
      if (isPath(x + 1, y)) edge(x0 + cell - 1, y0 + (isPath(x, y - 1) ? i : 0), x0 + cell - 1, y0 + cell - (isPath(x, y + 1) ? i : 0), false)
    }
  // 5) 윗면 무늬 (풀잎·꽃 / 눈 결·얼음 결정) + 배치 못 하는 칸(block)엔 덤불·나무
  for (let y = 0; y < map.height; y++) {
    for (let x = 0; x < map.width; x++) {
      if (!raised(x, y)) continue
      if (theme === 'sea') {
        const x0 = x * cell
        const y0 = y * cell
        ctx.strokeStyle = S.plateauEdge
        ctx.lineWidth = 1.3
        ctx.beginPath()
        for (const row of [0.31, 0.65]) {
          const seamY = y0 + cell * row
          ctx.moveTo(x0 + 2, seamY)
          ctx.lineTo(x0 + cell - 2, seamY)
        }
        ctx.stroke()
        ctx.fillStyle = '#a47053'
        for (const dx of [0.14, 0.86])
          for (const dy of [0.23, 0.56, 0.86]) ctx.fillRect(x0 + cell * dx, y0 + cell * dy, 2, 2)
      } else {
        ctx.fillStyle = S.plateauDark
        ctx.globalAlpha = 0.5
        ctx.beginPath()
        ctx.ellipse((x + 0.3 + hash(x, y, 7) * 0.4) * cell, (y + 0.3 + hash(x, y, 8) * 0.4) * cell, cell * 0.16, cell * 0.08, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.globalAlpha = 1
      }
      for (let k = 0; k < 3; k++) {
        const px = (x + 0.15 + hash(x, y, k) * 0.7) * cell
        const py = (y + 0.15 + hash(x, y, k + 9) * 0.7) * cell
        ctx.strokeStyle = S.blade
        ctx.lineWidth = 1.6
        ctx.beginPath()
        if (space) {
          // 달 구덩이: 어두운 둥근 홈 + 아래쪽 밝은 테
          if (k > 0) continue
          ctx.fillStyle = 'rgba(40,34,95,0.45)'
          ctx.ellipse(px, py, 4.2, 2.8, 0, 0, Math.PI * 2)
          ctx.fill()
          ctx.strokeStyle = 'rgba(220,215,255,0.55)'
          ctx.lineWidth = 1.1
          ctx.beginPath()
          ctx.ellipse(px, py + 0.6, 4.2, 2.8, 0, Math.PI * 0.15, Math.PI * 0.85)
          ctx.stroke()
          continue
        }
        if (ice) {
          ctx.arc(px, py + 2, 4, Math.PI * 1.1, Math.PI * 1.9)
          ctx.stroke()
          ctx.fillStyle = 'rgba(255,255,255,0.95)'
          ctx.beginPath()
          ctx.arc(px + 2, py - 2, 1.1, 0, Math.PI * 2)
          ctx.fill()
          continue
        }
        if (theme === 'cherry') {
          petal(ctx, px, py, 4.2, k === 1 ? '#fff1f1' : S.blade)
          continue
        }
        if (theme === 'sea' || theme === 'sand') {
          ctx.strokeStyle = theme === 'sea' ? '#c79265' : '#d6ae7e'
          ctx.moveTo(px - 4, py)
          ctx.quadraticCurveTo(px + 1, py - 2, px + 5, py)
          ctx.stroke()
          continue
        }
        ctx.moveTo(px - 3, py + 3)
        ctx.lineTo(px - 1, py - 3)
        ctx.moveTo(px + 1, py + 3)
        ctx.lineTo(px + 3, py - 2)
        ctx.stroke()
      }
      if (map.tiles[y]![x] === 'block') {
        drawBush(ctx, (x + 0.5) * cell, (y + 0.58) * cell, cell * 0.34, S, theme, hash(x, y, 200))
        continue
      }
      if (space && hash(x, y, 31) < 0.22) {
        // 반짝이는 작은 별 (네 갈래)
        const px = (x + 0.2 + hash(x, y, 32) * 0.6) * cell
        const py = (y + 0.2 + hash(x, y, 33) * 0.6) * cell
        const r2 = 3.2 + hash(x, y, 34) * 1.6
        ctx.fillStyle = hash(x, y, 35) < 0.5 ? '#fff59d' : '#e1f5fe'
        ctx.beginPath()
        ctx.moveTo(px, py - r2)
        ctx.quadraticCurveTo(px, py, px + r2, py)
        ctx.quadraticCurveTo(px, py, px, py + r2)
        ctx.quadraticCurveTo(px, py, px - r2, py)
        ctx.quadraticCurveTo(px, py, px, py - r2)
        ctx.fill()
      } else if ((theme === 'grass' || theme === 'cherry') && hash(x, y, 31) < 0.22) {
        const px = (x + 0.2 + hash(x, y, 32) * 0.6) * cell
        const py = (y + 0.2 + hash(x, y, 33) * 0.6) * cell
        ctx.fillStyle = ['#fff59d', '#f8bbd0', '#ffffff'][Math.floor(hash(x, y, 34) * 3)]!
        for (let a2 = 0; a2 < 5; a2++) {
          ctx.beginPath()
          ctx.arc(px + Math.cos((a2 * Math.PI * 2) / 5) * 2.4, py + Math.sin((a2 * Math.PI * 2) / 5) * 2.4, 1.8, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.fillStyle = '#ffb300'
        ctx.beginPath()
        ctx.arc(px, py, 1.4, 0, Math.PI * 2)
        ctx.fill()
      } else if (ice && hash(x, y, 31) < 0.22) {
        const px = (x + 0.2 + hash(x, y, 32) * 0.6) * cell
        const py = (y + 0.2 + hash(x, y, 33) * 0.6) * cell
        ctx.strokeStyle = 'rgba(100,170,215,0.85)'
        ctx.lineWidth = 1.3
        ctx.beginPath()
        for (let a2 = 0; a2 < 3; a2++) {
          const ang = (a2 * Math.PI) / 3
          ctx.moveTo(px - Math.cos(ang) * 4, py - Math.sin(ang) * 4)
          ctx.lineTo(px + Math.cos(ang) * 4, py + Math.sin(ang) * 4)
        }
        ctx.stroke()
      }
    }
  }
  // (예전 부드러운 길 선은 뺌 — 길은 블록 사이 꺼진 흙바닥으로 보임)
  void positionAt

  if (mode === 'prepare') {
    // 배치 칸 네모 (둥근 모서리, 반투명)
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        if (map.tiles[y]![x] !== 'slot') continue
        ctx.fillStyle = S.slotFill
        ctx.strokeStyle = S.slotLine
        ctx.lineWidth = 1.5
        ctx.beginPath()
        ctx.setLineDash([5, 4])
        ctx.roundRect(x * cell + 6, y * cell + 6, cell - 12, cell - 12, 8)
        ctx.fill()
        ctx.stroke()
        ctx.setLineDash([])
      }
    }
    // 길 방향 화살표 (두 칸마다)
    ctx.fillStyle = S.arrow
    for (let dist = 1500; dist < map.length - 300; dist += 2000) {
      const a = positionAt(map, dist - 150)
      const b = positionAt(map, dist + 150)
      const ang = Math.atan2(b.y - a.y, b.x - a.x)
      const p = positionAt(map, dist)
      ctx.save()
      ctx.translate(p.x * cell, p.y * cell)
      ctx.rotate(ang)
      ctx.beginPath()
      ctx.moveTo(7, 0)
      ctx.lineTo(-5, -6)
      ctx.lineTo(-2, 0)
      ctx.lineTo(-5, 6)
      ctx.closePath()
      ctx.fill()
      ctx.restore()
    }
  }
  ctx.restore()

  // 입구 = 블랙홀 (2026-11-27). 소용돌이는 움직여야 해서 draw.ts 에서(drawBlackHole), 여기선 "입구" 글자만
  const portal = (c: { x: number; y: number }, text: string) => {
    const px = (c.x + 0.5) * cell
    const py = (c.y + 0.5) * cell
    ctx.font = `bold ${Math.round(cell * 0.2)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 글자는 굴 위에, 맨 윗줄이면 판 밖으로 잘리니 아래에
    const ty = c.y === 0 ? py + cell * 0.4 : py - cell * 0.38
    ctx.lineWidth = 3
    ctx.strokeStyle = 'rgba(0,0,0,0.6)'
    ctx.strokeText(text, px, ty)
    ctx.fillStyle = '#fff'
    ctx.fillText(text, px, ty)
  }
  // 글자는 배치 중에만 (2026-11-28: 진행 중엔 빼서 판을 깔끔하게), 이름은 출발 · 도착
  if (mode === 'prepare') portal(map.path[0]!, '출발')
  // 출구 = 레이스 결승선 (2026-11-27): 칸에 검정·흰색 체크무늬 + 체크 깃발
  {
    const e = map.path.at(-1)!
    const x0 = e.x * cell + 4
    const y0 = e.y * cell + 4
    const w = cell - 8
    const n = 5
    // 체크판만 칸 가운데 기준으로 -5도(반시계) 기울임 (2026-11-28) — 깃발·"도착" 글자는 똑바로
    ctx.save()
    ctx.translate(x0 + w / 2, y0 + w / 2)
    ctx.rotate((-5 * Math.PI) / 180)
    ctx.translate(-(x0 + w / 2), -(y0 + w / 2))
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(x0, y0, w, w, 6)
    ctx.clip()
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      ctx.fillStyle = (i + j) % 2 ? '#212121' : '#fafafa'
      ctx.fillRect(x0 + (i * w) / n, y0 + (j * w) / n, w / n + 0.5, w / n + 0.5)
    }
    ctx.restore()
    ctx.strokeStyle = '#424242'
    ctx.lineWidth = 2
    ctx.beginPath()
    ctx.roundRect(x0, y0, w, w, 6)
    ctx.stroke()
    ctx.restore()
    // 깃발은 판 밖으로 나갈 수 있어 draw.ts 에서 그림 (drawFinishFlag)
    // "도착" 글자 (배치 중에만)
    if (mode === 'prepare') {
    ctx.font = `bold ${Math.round(cell * 0.2)}px ${FONT}`
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    // 체크무늬 가운데 어두운 띠 위에 (깃발과 안 겹치게)
    const cxm = x0 + w / 2
    const cym = y0 + w * 0.62
    ctx.fillStyle = 'rgba(0,0,0,0.72)'
    ctx.beginPath()
    ctx.roundRect(cxm - cell * 0.27, cym - cell * 0.13, cell * 0.54, cell * 0.26, 5)
    ctx.fill()
    ctx.fillStyle = '#fff'
    ctx.fillText('도착', cxm, cym + 1)
    }
  }

  cache.set(key, cv)
  lastKey = key
  // 오래 안 쓴 그림부터 버림
  while (cache.size > GROUND_KEEP) {
    const oldest = cache.keys().next().value as string
    freeCanvas(cache.get(oldest)!)
    cache.delete(oldest)
  }
  return cv
}

type Skin = (typeof SKINS)[Theme]
/** 덤불 하나 (동글동글 3덩이) · 얼음이면 눈 덮인 전나무 · 우주면 수정 또는 소행성 */
function petal(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.fillStyle = color
  ctx.beginPath()
  ctx.moveTo(x - r, y + r * 0.45)
  ctx.quadraticCurveTo(x - r * 0.4, y - r * 0.8, x + r, y - r * 0.5)
  ctx.quadraticCurveTo(x + r * 0.45, y + r * 0.65, x - r, y + r * 0.45)
  ctx.fill()
}

function wave(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, color: string) {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(x - r, y)
  ctx.quadraticCurveTo(x - r * 0.55, y - r * 0.45, x, y)
  ctx.quadraticCurveTo(x + r * 0.55, y + r * 0.45, x + r, y)
  ctx.stroke()
}

function drawBush(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, S: Skin, theme: Theme, h: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.18)'
  ctx.beginPath()
  ctx.ellipse(x, y + r * 0.75, r * 1.1, r * 0.32, 0, 0, Math.PI * 2)
  ctx.fill()
  if (theme === 'cherry' || theme === 'sand' || theme === 'sea') {
    ctx.save()
    ctx.translate(x, y)
    ctx.scale(r, r)
    ctx.lineWidth = 0.11
    ctx.lineJoin = 'round'
    ctx.strokeStyle = S.bushDark
    if (theme === 'cherry') {
      ctx.fillStyle = '#a16b56'
      ctx.fillRect(-0.15, -0.6, 0.3, 1.4)
      for (const [cx, cy, rx, ry] of [[-0.6, -0.42, 0.56, 0.48], [0.57, -0.44, 0.56, 0.49], [0, -0.78, 0.78, 0.59]] as const) {
        ctx.fillStyle = S.bush
        ctx.beginPath()
        ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2)
        ctx.fill()
        ctx.stroke()
        petal(ctx, cx - 0.12, cy - 0.16, 0.28, S.bushLight)
      }
    } else if (theme === 'sand' && h < 0.72) {
      ctx.strokeStyle = '#9b6c47'
      ctx.lineWidth = 0.23
      ctx.beginPath()
      ctx.moveTo(-0.27, 0.75)
      ctx.quadraticCurveTo(-0.25, -0.26, 0.12, -0.85)
      ctx.stroke()
      for (const [endX, endY] of [[-1.15, -0.65], [-0.65, -1.42], [0.68, -1.43], [1.08, -0.62], [0.8, -0.15]] as const) {
        ctx.fillStyle = endX < 0 ? S.bushLight : S.bush
        ctx.beginPath()
        ctx.moveTo(0.12, -0.82)
        ctx.quadraticCurveTo(endX * 0.67, endY - 0.47, endX, endY)
        ctx.quadraticCurveTo(endX * 0.41, endY + 0.13, 0.12, -0.82)
        ctx.fill()
      }
    } else if (theme === 'sea' && h > 0.55) {
      ctx.fillStyle = '#f2ad78'
      ctx.beginPath()
      ctx.ellipse(0, 0.12, 0.55, 0.62, 0, 0, Math.PI * 2)
      ctx.fill()
      ctx.stroke()
      ctx.fillStyle = '#fff2d1'
      ctx.fillRect(-0.46, -0.07, 0.92, 0.32)
      ctx.fillStyle = '#785c4a'
      ctx.fillRect(-0.075, -0.89, 0.15, 0.48)
    } else {
      ctx.fillStyle = theme === 'sand' ? '#c9a17d' : S.bush
      ctx.beginPath()
      ctx.moveTo(-0.91, 0.64)
      ctx.lineTo(-0.59, -0.18)
      ctx.lineTo(0.21, -0.53)
      ctx.lineTo(0.74, -0.16)
      ctx.lineTo(0.96, 0.59)
      ctx.closePath()
      ctx.fill()
      ctx.stroke()
      petal(ctx, -0.19, -0.13, 0.39, theme === 'sand' ? '#ead1a7' : S.bushLight)
    }
    ctx.restore()
    return
  }
  if (theme === 'space') {
    if (h < 0.5) {
      // 수정 세 개 (보라 · 하늘 · 분홍)
      const shards: [number, number, number, string][] = [
        [-0.45, 0.75, 0.3, '#80deea'],
        [0.45, 0.8, 0.28, '#ea80fc'],
        [0, 1.15, 0.34, S.bush],
      ]
      for (const [dx, hh, w, col] of shards) {
        const bx = x + dx * r
        const by = y + r * 0.7
        ctx.fillStyle = col
        ctx.strokeStyle = 'rgba(30,20,70,0.8)'
        ctx.lineWidth = 1.2
        ctx.beginPath()
        ctx.moveTo(bx - w * r, by)
        ctx.lineTo(bx - w * r, by - hh * r * 0.7)
        ctx.lineTo(bx, by - hh * r)
        ctx.lineTo(bx + w * r, by - hh * r * 0.7)
        ctx.lineTo(bx + w * r, by)
        ctx.closePath()
        ctx.fill()
        ctx.stroke()
        ctx.fillStyle = 'rgba(255,255,255,0.55)'
        ctx.beginPath()
        ctx.moveTo(bx - w * r * 0.5, by - r * 0.1)
        ctx.lineTo(bx - w * r * 0.5, by - hh * r * 0.65)
        ctx.lineTo(bx, by - hh * r * 0.9)
        ctx.lineTo(bx - w * r * 0.1, by - r * 0.1)
        ctx.closePath()
        ctx.fill()
      }
      return
    }
    // 소행성 (울퉁불퉁 돌 + 구덩이 둘)
    ctx.fillStyle = '#6f6aa6'
    ctx.strokeStyle = 'rgba(30,20,70,0.8)'
    ctx.lineWidth = 1.2
    ctx.beginPath()
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * Math.PI * 2
      const rr = r * (0.78 + ((h * 97 + k * 0.37) % 1) * 0.25)
      const px = x + Math.cos(a) * rr
      const py = y + Math.sin(a) * rr * 0.85
      if (k) ctx.lineTo(px, py)
      else ctx.moveTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    ctx.stroke()
    ctx.fillStyle = '#4b4680'
    ctx.beginPath()
    ctx.arc(x - r * 0.25, y - r * 0.1, r * 0.2, 0, Math.PI * 2)
    ctx.arc(x + r * 0.3, y + r * 0.25, r * 0.13, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = 'rgba(255,255,255,0.35)'
    ctx.beginPath()
    ctx.arc(x - r * 0.35, y - r * 0.45, r * 0.12, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  if (theme === 'ice') {
    // 눈 덮인 전나무
    ctx.fillStyle = '#6d4c41'
    ctx.fillRect(x - r * 0.12, y + r * 0.2, r * 0.24, r * 0.5)
    for (let k = 0; k < 3; k++) {
      const ty = y - r * 0.9 + k * r * 0.45
      const w = r * (0.55 + k * 0.28)
      ctx.fillStyle = S.bush
      ctx.beginPath()
      ctx.moveTo(x, ty - r * 0.35)
      ctx.lineTo(x + w, ty + r * 0.45)
      ctx.lineTo(x - w, ty + r * 0.45)
      ctx.closePath()
      ctx.fill()
      ctx.fillStyle = S.bushLight
      ctx.beginPath()
      ctx.moveTo(x, ty - r * 0.35)
      ctx.lineTo(x + w * 0.55, ty + r * 0.05)
      ctx.lineTo(x - w * 0.55, ty + r * 0.05)
      ctx.closePath()
      ctx.fill()
    }
    return
  }
  const blobs = [
    [-0.45, 0.15, 0.62],
    [0.45, 0.12, 0.6],
    [0, -0.25, 0.72],
  ] as const
  for (const [dx, dy, rr] of blobs) {
    ctx.fillStyle = S.bushDark
    ctx.beginPath()
    ctx.arc(x + dx * r, y + dy * r + r * 0.08, rr * r, 0, Math.PI * 2)
    ctx.fill()
  }
  for (const [dx, dy, rr] of blobs) {
    ctx.fillStyle = S.bush
    ctx.beginPath()
    ctx.arc(x + dx * r, y + dy * r, rr * r * 0.92, 0, Math.PI * 2)
    ctx.fill()
    ctx.fillStyle = S.bushLight
    ctx.beginPath()
    ctx.arc(x + dx * r - rr * r * 0.25, y + dy * r - rr * r * 0.3, rr * r * 0.35, 0, Math.PI * 2)
    ctx.fill()
  }
  if (h < 0.35) {
    // 빨간 열매 몇 개
    ctx.fillStyle = '#e53935'
    for (let k = 0; k < 3; k++) {
      ctx.beginPath()
      ctx.arc(x + (k - 1) * r * 0.4, y - r * 0.05 + (k % 2) * r * 0.2, r * 0.08, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** 판 바깥 여백의 덤불 숲 (판 둘레를 빙 둘러 덤불이 겹겹이) · 우주면 별 뜬 밤하늘에 수정·소행성 */
function drawForest(ctx: CanvasRenderingContext2D, map: GameMap, cell: number, m: number, S: Skin, theme: Theme) {
  const W = map.width * cell + m * 2
  const H = map.height * cell + m * 2
  ctx.fillStyle = S.margin
  ctx.beginPath()
  ctx.roundRect(0, 0, W, H, cell * 0.4)
  ctx.fill()
  if (theme === 'sand' || theme === 'sea') {
    // 짧은 물거품을 바닷물 위에 깔아 해안선을 만든다.
    ctx.save()
    ctx.lineCap = 'round'
    for (const [edge, span, rotate] of [
      [m * 0.61, W, false], [H - m * 0.61, W, false],
      [m * 0.59, H, true], [W - m * 0.59, H, true],
    ] as const) {
      ctx.save()
      if (rotate) {
        ctx.translate(edge, 0)
        ctx.rotate(Math.PI / 2)
      } else ctx.translate(0, edge)
      for (let p = m * 0.85; p < span - m * 0.55; p += cell * 0.48) {
        wave(ctx, p, 0, cell * 0.19, '#d1eee0')
        if (hash(Math.round(p), Math.round(edge), 306) > 0.35)
          wave(ctx, p - cell * 0.12, m * 0.22, cell * 0.11, '#8bd0c8')
      }
      ctx.restore()
    }
    ctx.restore()
    return
  }
  if (theme === 'space') {
    // 별 (크기·밝기 여러 가지)
    const n = Math.round((W * H) / (cell * cell)) * 3
    for (let i = 0; i < n; i++) {
      const sx = hash(i, 1, 400) * W
      const sy = hash(i, 2, 401) * H
      ctx.globalAlpha = 0.4 + hash(i, 3, 402) * 0.6
      ctx.fillStyle = hash(i, 4, 403) < 0.2 ? '#b3e5fc' : hash(i, 4, 403) < 0.35 ? '#fff59d' : '#ffffff'
      ctx.beginPath()
      ctx.arc(sx, sy, 0.6 + hash(i, 5, 404) * 1.1, 0, Math.PI * 2)
      ctx.fill()
    }
    ctx.globalAlpha = 1
  }
  const step = cell * 0.55
  const spots: [number, number][] = []
  for (let x = m * 0.4; x < W; x += step) spots.push([x, m * 0.45], [x, H - m * 0.45])
  for (let y = m * 0.4 + step; y < H - step; y += step) spots.push([m * 0.45, y], [W - m * 0.45, y])
  spots.sort((a, b) => a[1] - b[1])
  for (const [i, [x, y]] of spots.entries()) drawBush(ctx, x + (hash(i, 3, 300) - 0.5) * 6, y + (hash(i, 4, 301) - 0.5) * 6, m * (0.42 + hash(i, 5, 302) * 0.12), S, theme, hash(i, 6, 303))
}

/**
 * 입구 블랙홀 (2026-11-30 다시 그림): 비스듬히 누운 빛 고리(강착 원반)가 돌고, 가운데는 깜깜한 구멍 + 얇게 빛나는 테두리,
 * 반짝이 알갱이가 빙글빙글 빨려 들어감. 고리 뒤쪽 절반은 구멍 뒤에, 앞쪽 절반은 구멍 앞에 그려 입체감.
 * 매 프레임 그림 → 그라데이션 3개 · 호 24개 · 점 7개 정도로 가볍게 (성능 규칙)
 */
/** 가운데 구멍 세로 비율 (가로로 긴 타원) */
const HOLE_Y = 0.72
const HOLE_COLORS = ['#ff80ab', '#ea80fc', '#b388ff', '#8c9eff', '#b388ff', '#ea80fc']
export function drawBlackHole(ctx: CanvasRenderingContext2D, map: GameMap, cell: number, now: number) {
  const c = map.path[0]!
  const x = (c.x + 0.5) * cell
  const y = (c.y + 0.5) * cell
  const R = cell * 0.42
  const TILT = 0.42 // 고리를 눕힌 정도 (세로 납작)
  const spin = now / 900
  ctx.save()
  ctx.translate(x, y)

  // 1) 은은한 바깥 빛무리
  const halo = ctx.createRadialGradient(0, 0, R * 0.25, 0, 0, R * 1.25)
  halo.addColorStop(0, 'rgba(179,136,255,0.55)')
  halo.addColorStop(0.55, 'rgba(124,77,255,0.22)')
  halo.addColorStop(1, 'rgba(124,77,255,0)')
  ctx.fillStyle = halo
  ctx.beginPath()
  ctx.ellipse(0, 0, R * 1.25, R * 1.0, 0, 0, Math.PI * 2)
  ctx.fill()

  // 고리 한 바퀴를 조각으로 (색이 돌며 흐름). front = 앞쪽 절반만
  const ring = (front: boolean) => {
    // 반 바퀴(앞 = 아래쪽 0~π, 뒤 = 위쪽 π~2π)를 빈틈 없이 조각으로
    const N = 9
    ctx.lineCap = 'butt'
    for (let i = 0; i < N; i++) {
      const a0 = (front ? 0 : Math.PI) + (i / N) * Math.PI
      const a1 = a0 + Math.PI / N + 0.03
      const col = HOLE_COLORS[(i + Math.floor(spin * 2)) % HOLE_COLORS.length]!
      const glint = 0.65 + 0.35 * Math.sin(a0 * 2 + spin * 3)
      ctx.globalAlpha = glint
      ctx.strokeStyle = col
      ctx.lineWidth = cell * (front ? 0.085 : 0.06)
      ctx.beginPath()
      ctx.ellipse(0, 0, R * 0.92, R * 0.92 * TILT, 0, a0, a1)
      ctx.stroke()
    }
    ctx.globalAlpha = 1
  }
  // 2) 고리 뒤쪽 절반 (구멍 뒤)
  ring(false)

  // 3) 깜깜한 구멍 (2026-12-01 사용자: 정원 → 가로로 긴 타원, 가장자리는 연하게 번지게) + 아주 옅은 테두리 빛
  ctx.save()
  ctx.translate(0, -R * 0.05)
  ctx.scale(1, HOLE_Y)
  const core = ctx.createRadialGradient(0, 0, 0, 0, 0, R * 0.52)
  core.addColorStop(0, '#000000')
  core.addColorStop(0.5, '#05010f')
  core.addColorStop(0.75, 'rgba(20,4,45,0.75)')
  core.addColorStop(1, 'rgba(60,20,110,0)')
  ctx.fillStyle = core
  ctx.beginPath()
  ctx.arc(0, 0, R * 0.52, 0, Math.PI * 2)
  ctx.fill()
  ctx.restore()
  ctx.strokeStyle = 'rgba(255,230,255,0.3)'
  ctx.lineWidth = cell * 0.012
  ctx.beginPath()
  ctx.ellipse(0, -R * 0.05, R * 0.38, R * 0.38 * HOLE_Y, 0, 0, Math.PI * 2)
  ctx.stroke()

  // 4) 고리 앞쪽 절반 (구멍 앞)
  ring(true)

  // 5) 빨려 들어가는 반짝이 알갱이 (바깥 → 가운데, 돌면서 작아지고 흐려짐)
  for (let k = 0; k < 7; k++) {
    const t = (now / 1400 + k / 7) % 1
    const ang = k * 2.4 + t * 5
    const r = R * (1.15 - t * 0.95)
    const px = Math.cos(ang) * r
    const py = Math.sin(ang) * r * TILT
    ctx.globalAlpha = Math.min(1, (1 - t) * 1.6) * 0.9
    ctx.fillStyle = k % 2 ? '#ffffff' : '#f8bbd0'
    ctx.beginPath()
    ctx.arc(px, py, cell * 0.022 * (1 - t * 0.6), 0, Math.PI * 2)
    ctx.fill()
  }
  ctx.globalAlpha = 1
  ctx.restore()
  ctx.lineWidth = 1
}

/** 출구 깃발 (판 밖 여백까지 그려지게 판 그림과 따로) */
export function drawFinishFlag(ctx: CanvasRenderingContext2D, map: GameMap, cell: number, now: number) {
  const e = map.path.at(-1)!
  const x0 = e.x * cell + 4
  const y0 = e.y * cell + 4
  const w = cell - 8
  // 깃대는 원래대로 칸 오른쪽, 깃발만 오른쪽을 향하게 (2026-11-28)
  const px = x0 + w - 8
  const top = y0 - cell * 0.28
  ctx.strokeStyle = '#5d4037'
  ctx.lineWidth = 3
  ctx.beginPath()
  ctx.moveTo(px, y0 + w * 0.4)
  ctx.lineTo(px, top)
  ctx.stroke()
  // 빨간 삼각 깃발 하나 (2026-11-27 체크 깃발 대신, 단출하게). 끝이 바람에 살짝 흔들림
  const fw = cell * 0.36
  const fh = cell * 0.26
  const wave = Math.sin(now / 200) * 1.8
  ctx.fillStyle = '#e53935'
  ctx.strokeStyle = '#7f1d1d'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.moveTo(px, top)
  ctx.lineTo(px + fw, top + fh / 2 + wave)
  ctx.lineTo(px, top + fh)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()
  ctx.lineWidth = 1
}
