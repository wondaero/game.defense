/**
 * 캔버스 메모리 (2026-11-29).
 * 화면 밖에서 그려 두는 그림(스프라이트 시트 · 바닥 · 글자)은 모두 캔버스라 픽셀 수 × 4바이트를 먹음.
 * 안 쓰게 된 캔버스는 GC 를 기다리지 말고 크기를 0 으로 줄여 바로 돌려줌
 * — 휴대폰(특히 아이폰)은 캔버스 메모리 합계에 상한이 있어, 넘으면 그리기가 느려지거나 그림이 안 나옴.
 */
export function freeCanvas(cv: HTMLCanvasElement) {
  cv.width = 0
  cv.height = 0
}

/** 캔버스 한 장이 먹는 메모리 (MB) */
export const canvasMb = (cv: HTMLCanvasElement) => (cv.width * cv.height * 4) / 1048576

/**
 * 캔버스가 통째로 지워졌는지 감시 (2026-11-30 사용자 폰 사진: 병사·슬라임·바닥 그림이 다 사라지고 매 프레임 그리는 것만 보임).
 * 안드로이드 크롬은 앱을 잠깐 다른 데로 넘기거나 메모리가 모자라면 그려 둔 캔버스를 비움 (contextlost — 알림이 안 오는 기기도 있음).
 * → 1×1 짜리 "탐지용" 캔버스에 점 하나를 찍어 두고, 화면으로 돌아올 때 · 2초마다 그 점이 남아 있나 봄. 지워졌으면 등록된 캐시를 모두 비워 다시 그리게 함
 */
const wipeHandlers = new Set<() => void>()
/** 지금까지 캐시를 비운 횟수 (개발자 확인용) */
export let wipeCount = 0
/** 캔버스가 지워졌을 때 캐시를 비우는 함수 등록 (스프라이트 시트 · 바닥 · 글자 그림) */
export function onCanvasWipe(fn: () => void) {
  wipeHandlers.add(fn)
}
/** 캔버스 캐시(이름 → 캔버스)를 비울 때: 메모리도 돌려주고 비움 (2026-12-02 — 예전엔 clear() 만 해서 지워진 캔버스 메모리가 남았음) */
export function freeCanvasMap(map: Map<unknown, HTMLCanvasElement>) {
  for (const cv of map.values()) freeCanvas(cv)
  map.clear()
}
let probe: HTMLCanvasElement | null = null
const paintProbe = () => {
  const c = probe?.getContext('2d')
  if (!c) return
  c.fillStyle = '#ff0000'
  c.fillRect(0, 0, 1, 1)
}
/** 캐시를 모두 비움 (다음에 그릴 때 다시 만듦) */
export function purgeCanvasCaches() {
  wipeCount++
  for (const f of wipeHandlers) f()
  paintProbe()
}
/** 캐시용 캔버스가 지워지면(contextlost) 모든 캐시를 비우게 (만들 때 부름) */
export function watchCanvas(cv: HTMLCanvasElement) {
  cv.addEventListener('contextlost', () => purgeCanvasCaches(), { once: true })
}
/** 탐지용 점을 읽는 작은 캔버스 (읽기 전용 — 탐지용 캔버스 자체를 자주 읽으면 브라우저가 그걸 다른 종류(CPU)로 바꿔 버려 같이 안 지워짐) */
let reader: CanvasRenderingContext2D | null = null

/** 탐지용 점이 지워졌으면 캐시를 비우고 true */
export function checkCanvasWipe(): boolean {
  if (!probe) return false
  const c = probe.getContext('2d') as (CanvasRenderingContext2D & { isContextLost?: () => boolean }) | null
  let wiped = !c || !!c.isContextLost?.()
  if (!wiped && c) {
    try {
      reader ??= Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', { willReadFrequently: true })
      if (reader && probe) {
        reader.clearRect(0, 0, 1, 1)
        reader.drawImage(probe, 0, 0)
        wiped = reader.getImageData(0, 0, 1, 1).data[3] === 0
      }
    } catch {
      wiped = false
    }
  }
  if (wiped) purgeCanvasCaches()
  return wiped
}
if (typeof document !== 'undefined') {
  probe = document.createElement('canvas')
  probe.width = 1
  probe.height = 1
  paintProbe()
  probe.addEventListener('contextlost', () => purgeCanvasCaches())
  probe.addEventListener('contextrestored', () => purgeCanvasCaches())
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') checkCanvasWipe()
  })
  setInterval(() => {
    if (document.visibilityState === 'visible') checkCanvasWipe()
  }, 2000)
}

// 시험용 (개발 서버에서만): 탐지용 점을 지워 "캔버스가 지워짐"을 흉내
if (typeof window !== 'undefined' && import.meta.env.DEV) (window as unknown as { __wipeProbe?: () => void }).__wipeProbe = () => probe?.getContext('2d')?.clearRect(0, 0, 1, 1)
if (typeof window !== 'undefined' && import.meta.env.DEV) Object.defineProperty(window, '__wipeCount', { get: () => wipeCount })
