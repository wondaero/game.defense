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
