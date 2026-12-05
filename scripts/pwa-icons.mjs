/**
 * PWA 아이콘 만들기 (2026-11-28): node scripts/pwa-icons.mjs  (= npm run icons)
 * art.mjs의 첫 프레임 그림으로 SVG를 구성하고 PNG로 렌더링 → apps/web/public/icons/
 * 그림을 바꾸면 다시 실행. 결과 PNG 는 저장소에 올림 (배포 때 다시 만들 필요 없게)
 */
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Resvg } from '@resvg/resvg-js'
import { spriteBook, FRAME, rainbowBalloonThrow } from './sprites/sheet.mjs'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const out = join(root, 'apps', 'web', 'public', 'icons')
mkdirSync(out, { recursive: true })
const { faceSvg } = spriteBook()

/** 시트의 첫 프레임만 (x, y) 에 size 크기로 */
const frame = (id, x, y, size, motion, index) => faceSvg(id, motion, index).replace(/^<svg[^>]*>/, `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="0 0 ${FRAME} ${FRAME}" overflow="hidden">`)

/**
 * pad = 그림 둘레 안전 여백 비율 (maskable 은 둥글게·동그랗게 잘려도 그림이 안 잘리게 크게)
 * round = 모서리 둥글게 (일반 아이콘만, maskable·애플은 OS 가 깎음)
 */
function icon(px, { pad = 0.08, round = false } = {}) {
  const S = 512
  const inner = S * (1 - pad * 2)
  const o = S * pad
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${px}" height="${px}" viewBox="0 0 ${S} ${S}">
  <defs>
    <clipPath id="iconCorners"><rect width="${S}" height="${S}" rx="${round ? 112 : 0}"/></clipPath>
  </defs>
  <g clip-path="url(#iconCorners)">
    <rect width="${S}" height="${S}" fill="#faf0d8"/>
    <path d="M0 329 Q112 276 223 327 Q359 370 512 307 V512 H0 Z" fill="#a9d863"/>
    <ellipse cx="${S / 2}" cy="${o + inner * 0.775}" rx="${inner * 0.40}" ry="${inner * 0.045}" fill="#78a34e" opacity="0.58"/>
    ${frame('mon_boss', o + inner * 0.30, o + inner * 0.10, inner * 0.87, 'hit', 1)}
    <g transform="translate(${o + inner * 0.58} ${o + inner * 0.56}) scale(${inner / 470})">
      <path d="M-19 3Q-3-3-12-20Q1-16 4-6Q9-21 17-19Q15-9 20-2Q36 0 25 8Q16 13 7 9Q6 23-3 17Q-10 14-8 9Q-21 14-19 3Z" fill="#bdefff" stroke="#3d799c" stroke-width="3" stroke-linejoin="round"/>
      <ellipse cx="24" cy="-17" rx="4" ry="6" fill="#d9f6ff" stroke="#3d799c" stroke-width="2" transform="rotate(33 24 -17)"/>
    </g>
    <g transform="translate(${2 * (o + inner * 0.235)} 0) scale(-1 1)">
      ${frame('unit_t6', o - inner * 0.23, o + inner * 0.13, inner * 0.93, rainbowBalloonThrow.motion, rainbowBalloonThrow.releaseFrame)}
    </g>
    <path d="M0-12 Q9-14 13-6 Q18 5 7 11 Q-4 16-10 7 Q-16-2-7-8 L-8-14 L-2-16Z" fill="#65c5f3" stroke="#30445c" stroke-width="2.5"
      transform="translate(${o + inner * 0.43} ${o + inner * 0.47}) scale(${inner / 445})"/>

  </g>
</svg>`
}

const jobs = [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { pad: 0.16 }],
  ['apple-touch-icon.png', 180, { pad: 0.1 }],
  ['favicon-64.png', 64, { round: true, pad: 0.04 }],
]
for (const [name, px, opt] of jobs) {
  writeFileSync(join(out, name), new Resvg(icon(px, opt)).render().asPng())
}
console.log(`PWA 아이콘 ${jobs.length}개 → ${out}`)
