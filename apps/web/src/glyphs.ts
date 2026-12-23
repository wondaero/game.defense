/**
 * 판 위 글자·빛 그림 (2026-11-29).
 * 피해 숫자 · "빗나감" · 자장가 음표 · 잠든 Z 같은 글자는 테두리(strokeText) + 속(fillText) 을 매 프레임 그렸는데,
 * 테두리 글자가 그리기에서 가장 무거웠음 (재 보니 자장가 음표가 뜨는 동안 한 프레임 시간의 대부분).
 * → 같은 글자·색·크기는 작은 캔버스에 한 번만 그려 두고, 그 뒤로는 그림 복사(drawImage) 한 번으로 끝.
 */
import { canvasMb, freeCanvas, onCanvasWipe, watchCanvas } from './canvasMem.ts'

export interface Glyph {
  cv: HTMLCanvasElement
  /** 판 좌표 기준 크기 (가운데가 글자 기준점) */
  w: number
  h: number
}

/** 들고 있을 최대 개수. 넘으면 오래전에 만든 것부터 1/4 을 버림 (작은 캔버스라 다 합쳐 몇 MB) */
const MAX_GLYPHS = 400
const cache = new Map<string, Glyph>()
let measureCtx: CanvasRenderingContext2D | null = null

/** 모두 버림 */
function clearGlyphs() {
  for (const g of cache.values()) freeCanvas(g.cv)
  cache.clear()
}
// 캔버스가 통째로 지워지면 글자 그림도 다시 (2026-11-30). 버릴 때 freeCanvas 도 (2026-12-02: 예전엔 목록만 비워 캔버스 메모리를 안 돌려줌)
onCanvasWipe(clearGlyphs)
// 글꼴(Pretendard 조각)이 늦게 받아지면 그 전에 만든 글자 그림은 대체 글꼴로 굳어 있음 → 글꼴을 다 받으면 버리고 다시 만듦
document.fonts?.addEventListener?.('loadingdone', clearGlyphs)

/** 필요한 해상도(판 좌표 1px = 화면 픽셀 몇 개) → 0.5 단계로 올림, 1 ~ 5. 단계가 적어야 같은 글자를 여러 벌 만들지 않음 */
export const glyphRes = (want: number) => Math.min(5, Math.max(1, Math.ceil(want * 2 - 0.001) / 2))

/** 캐시에서 꺼내며 맨 뒤로 옮김 (오래 안 쓴 것부터 버리게 — 2026-11-30 예전엔 만든 순서대로 버려 "빗나감"·숫자 같은 단골도 밀려났음) */
function touch(key: string): Glyph | undefined {
  const g = cache.get(key)
  if (g) {
    cache.delete(key)
    cache.set(key, g)
  }
  return g
}

/** 슬라임 기술 동그라미 (색 동그라미 + 흰 테두리 + 흰 기호) — 매 프레임 글자로 그리던 것을 한 번만 (2026-11-30 성능) */
export function badgeGlyph(icon: string, color: string, r: number, font: string, res: number): Glyph {
  const key = `b|${icon}|${color}|${r}|${font}|${res}`
  const hit = touch(key)
  if (hit) return hit
  const s = r * 2 + 2
  return make(key, s, s, res, (c) => {
    c.fillStyle = color
    c.beginPath()
    c.arc(s / 2, s / 2, r, 0, Math.PI * 2)
    c.fill()
    c.strokeStyle = '#fff'
    c.lineWidth = 1.2
    c.stroke()
    c.fillStyle = '#fff'
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.fillText(icon, s / 2, s / 2 + 0.5)
  })
}

function make(key: string, w: number, h: number, res: number, paint: (c: CanvasRenderingContext2D) => void): Glyph {
  const cv = document.createElement('canvas')
  watchCanvas(cv)
  cv.width = Math.max(1, Math.ceil(w * res))
  cv.height = Math.max(1, Math.ceil(h * res))
  const c = cv.getContext('2d')!
  c.scale(res, res)
  paint(c)
  const g = { cv, w, h }
  cache.set(key, g)
  if (cache.size > MAX_GLYPHS) {
    let n = Math.floor(MAX_GLYPHS / 4)
    for (const [k, old] of cache) {
      if (n-- <= 0) break
      freeCanvas(old.cv)
      cache.delete(k)
    }
  }
  return g
}

/**
 * 글자 그림: font = CSS 글꼴(굵기·크기·이름), px = 글자 크기, stroke = 테두리 색(없으면 null) · lineWidth = 테두리 굵기.
 * res 는 glyphRes 로 맞춘 값
 */
export function textGlyph(text: string, font: string, px: number, fill: string, stroke: string | null, lineWidth: number, res: number): Glyph {
  const key = `t|${text}|${font}|${fill}|${stroke}|${lineWidth}|${res}`
  const hit = touch(key)
  if (hit) return hit
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = font
  const pad = (stroke ? lineWidth : 0) + 2
  const w = Math.ceil(measureCtx.measureText(text).width + pad * 2 + px * 0.2)
  const h = Math.ceil(px * 1.5 + pad * 2)
  return make(key, w, h, res, (c) => {
    c.font = font
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    if (stroke) {
      c.lineWidth = lineWidth
      c.strokeStyle = stroke
      c.strokeText(text, w / 2, h / 2)
    }
    c.fillStyle = fill
    c.fillText(text, w / 2, h / 2)
  })
}

/**
 * 글꼴 몸풀기: 이 글꼴로 이 글자들을 한 번 재 둠 (그림은 안 만듦).
 * 어떤 글자를 처음 그릴 땐 브라우저가 그 글자가 든 글꼴을 찾느라 한참 걸림(음표 ♪ 같은 특수 글자는 더) → 처음 나오는 그 프레임이 멈칫.
 * 판을 여는 한가한 때 미리 해 두면 진행 중엔 안 멈춤
 */
export function warmText(font: string, text: string) {
  measureCtx ??= document.createElement('canvas').getContext('2d')!
  measureCtx.font = font
  measureCtx.measureText(text)
}

/** 빛 구슬 머리: 가운데 흰색 → 색 → 투명 (반지름 r). 매 프레임 그라데이션을 새로 만들던 것 대신 */
export function glowGlyph(color: string, r: number, res: number): Glyph {
  const key = `g|${color}|${r}|${res}`
  const hit = touch(key)
  if (hit) return hit
  const size = r * 2
  return make(key, size, size, res, (c) => {
    const g = c.createRadialGradient(r, r, 0, r, r, r)
    g.addColorStop(0, '#ffffff')
    g.addColorStop(0.45, color)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.beginPath()
    c.arc(r, r, r, 0, Math.PI * 2)
    c.fill()
  })
}

/**
 * 폭발 고리 (2026-12-23 사용자, 확인사살 · 단어 EXPLODE): 동그라미 둘레에 ' 모양 짧은 선 12개가 360도로 바깥을 향함.
 * 한 번만 그려 두고 크기만 바꿔 복사. 바깥 끝 반지름 = 50
 */
export function blastRingGlyph(color: string, res: number): Glyph {
  const key = `b|${color}|${res}`
  const hit = touch(key)
  if (hit) return hit
  return make(key, 104, 104, res, (c) => {
    c.translate(52, 52)
    c.fillStyle = 'rgba(255,213,74,0.25)'
    c.strokeStyle = color
    c.lineWidth = 3
    c.beginPath()
    c.arc(0, 0, 34, 0, Math.PI * 2)
    c.fill()
    c.stroke()
    c.lineWidth = 1.4
    c.lineJoin = 'round'
    c.strokeStyle = '#2a2230'
    c.fillStyle = color
    for (let i = 0; i < 12; i++) {
      // ' 표시: 바깥쪽이 굵고 안쪽이 뾰족
      c.beginPath()
      c.moveTo(-3.4, -47)
      c.quadraticCurveTo(0, -51, 3.4, -47)
      c.lineTo(1.2, -38)
      c.lineTo(-1.2, -38)
      c.closePath()
      c.fill()
      c.stroke()
      c.rotate(Math.PI / 6)
    }
  })
}

/** (x, y) 를 가운데로 그림. scale = 크기 배율 */
export function drawGlyph(ctx: CanvasRenderingContext2D, g: Glyph, x: number, y: number, scale = 1) {
  const w = g.w * scale
  const h = g.h * scale
  ctx.drawImage(g.cv, x - w / 2, y - h / 2, w, h)
}

/** 지금 들고 있는 글자 그림 수 · 메모리(MB) — 개발자 탭 "메모리" 표시용 */
export function glyphCacheStats(): { count: number; mb: number } {
  let mb = 0
  for (const g of cache.values()) mb += canvasMb(g.cv)
  return { count: cache.size, mb }
}
