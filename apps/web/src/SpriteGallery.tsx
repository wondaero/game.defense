import { useState } from 'react'
import { rainbowBalloonThrow, usesBalloonThrow } from '../../../scripts/sprites/sheet.mjs'
import { faceUrl, spriteList } from './sprites.ts'

const THROW_DIRECTIONS = ['왼쪽', '오른쪽', '아래', '위'] as const

function ThrowPreview({ units }: { units: { id: string; name: string }[] }) {
  const [id, setId] = useState(units[0]?.id ?? 'unit_t6')
  const { motion, verticalMotion, releaseFrame } = rainbowBalloonThrow
  return (
    <section className="sg-throw">
      <label>
        물풍선 4방향 투척
        <select value={id} onChange={(event) => setId(event.target.value)}>
          {units.map((unit) => <option key={unit.id} value={unit.id}>{unit.name.split(' (')[0]}</option>)}
        </select>
      </label>
      {THROW_DIRECTIONS.map((direction) => (
        <div key={direction} className="sg-throw-direction">
          <b>{direction}</b>
          <div className="sg-throw-frames">
            {Array.from({ length: releaseFrame + 2 }, (_, frame) => {
              const middle = frame > 0 && frame <= releaseFrame
              const vertical = middle && (direction === '아래' || direction === '위')
              const index = vertical ? frame - 1 + (direction === '위' ? releaseFrame : 0) : frame
              const url = faceUrl(id, vertical ? verticalMotion : motion, index)
              return url && <img key={frame} className={middle && direction === '오른쪽' ? 'sg-flip' : undefined} src={url} alt={`${direction} ${frame + 1}번 컷`} />
            })}
          </div>
        </div>
      ))}
      <p className="dim">4번 컷의 날아가는 풍선은 전투에서 따로 그려요.</p>
    </section>
  )
}

/**
 * 스프라이트 모아 보기 (개발자 탭, 2026-11-28)
 * 예전엔 빌드 때 만든 public/sprites/preview.html 을 열었는데, 배포(Vercel) 빌드에선 그 파일이 안 생겨 404 →
 * art.mjs 에서 바로 그린 시트를 화면 안에서 보여 줌 (파일·빌드 단계 필요 없음)
 */
export function SpriteGallery() {
  const list = spriteList()
  return (
    <div className="sprite-gallery">
      <ThrowPreview units={list.filter((sprite) => usesBalloonThrow(sprite.id))} />
      <p className="dim">{list.length}개 · 한 줄 = 모션 하나, 왼쪽부터 프레임</p>
      {list.map((s) => (
        <div key={s.id} className="sg-item">
          <b>
            {s.name} <small className="dim">{s.id}</small>
          </b>
          {s.url && <img src={s.url} alt={s.name} style={{ width: Math.min(100, s.cols * 25) + '%' }} />}
          <span className="dim">{s.motions.join(' · ')}</span>
        </div>
      ))}
    </div>
  )
}
