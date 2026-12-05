import { rainbowBalloonThrow, referenceUnitTool, unitThrowTool } from '../../../scripts/sprites/sheet.mjs'
import { useState, type ReactNode } from 'react'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import { faceUrl } from './sprites.ts'

const TITLE_SPRITES = [
  { body: 'unit_t3', tool: 'tool_water_unit_t3', position: 'soldier-back' },
  { body: 'unit_t4', tool: 'tool_water_unit_t4', position: 'soldier-side' },
  { body: 'unit_t6', motion: rainbowBalloonThrow.motion, frame: rainbowBalloonThrow.releaseFrame, position: 'soldier-lead' },
  { body: 'mon_spd', position: 'slime-speed' },
  { body: 'mon_armor', position: 'slime-armor' },
  { body: 'mon_boss', motion: 'hit', frame: 1, position: 'slime-boss' },
  { body: 'mon_normal', position: 'slime-front' },
] as const

export function Title({ onStart, settings }: { onStart: () => void; settings: ReactNode }) {
  const [open, setOpen] = useState(false)
  useBackClose(open, () => setOpen(false))
  return (
    <div className="title-screen">
      <h1 className="title-logo">
        <span className="tl-ko">디펜슬라임</span>
        <span className="tl-en">DEFENSLIME</span>
      </h1>
      <div className="title-scene" aria-hidden="true">
        {TITLE_SPRITES.map((actor) => (
          <div key={actor.body} className={`title-actor ${actor.position}`}>
            <img src={('motion' in actor ? faceUrl(actor.body, actor.motion, actor.frame) : faceUrl(actor.body)) ?? undefined} alt="" draggable={false} />
            {'tool' in actor && <img src={faceUrl(actor.tool, undefined, 0, referenceUnitTool.hold.y - unitThrowTool.hold.y) ?? undefined} alt="" draggable={false} />}
          </div>
        ))}
        <svg className="title-impact" viewBox="0 0 72 72">
          <path d="M13 49q9-7 15-7q-9-12-4-24q11 5 13 20q5-16 15-21q5 9-6 23q13-4 18 1q-4 9-21 8q2 10-7 10q-8 0-8-10q-7 6-15 0Z" fill="#bcf3ff" stroke="#427eab" strokeWidth="2.5" strokeLinejoin="round" />
          <path d="M15 27q-8-1-7-6q3-5 8 2zm23-13q-4-8 1-9q5 2 2 7zm23 15q6-7 9-3q1 5-7 6z" fill="#e6fbff" stroke="#427eab" strokeWidth="1.7" />
          <path d="M30 45q7 4 14 0" fill="none" stroke="#fff" strokeWidth="2.5" strokeLinecap="round" />
        </svg>
      </div>
      <div className="title-buttons">
        <button className="primary title-start" onClick={onStart}>
          <Icon name="swords" /> 게임 시작
        </button>
        <button className="title-settings" onClick={() => setOpen(true)}>
          <Icon name="gear" /> 설정
        </button>
      </div>
      {/* 작은 설정 창: 시작 전에 고를 것만 (도감·확률·초기화는 게임 안 설정 탭) */}
      {open && (
        <div className="modal-backdrop" onClick={() => setOpen(false)}>
          <div className="modal title-settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              <Icon name="gear" /> 설정
            </div>
            {settings}
            <div className="row pause-row">
              <button className="primary inline" onClick={() => setOpen(false)}>
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
