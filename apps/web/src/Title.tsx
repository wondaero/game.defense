import { useState, type ReactNode } from 'react'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'

/**
 * 타이틀 화면 (2026-11-29 사용자: 슬라임을 막아내는 게임 → "슬라임 vs 병사" 느낌).
 * 2026-11-30: 배경 = 풀밭만(판 풀밭과 같은 색·점무늬), 캐릭은 뺌. 위 = 로고, 아래 = [게임 시작] [설정(소리 · 설치)]
 */
export function Title({ onStart, settings }: { onStart: () => void; settings: ReactNode }) {
  const [open, setOpen] = useState(false)
  useBackClose(open, () => setOpen(false))
  return (
    <div className="title-screen">
      {/* 배경 그림은 나중에 사용자가 입힘 (2026-11-29) — 지금은 바탕색만 */}
      <h1 className="title-logo">
        <span className="tl-ko">디펜슬라임</span>
        <span className="tl-en">DEFENSLIME</span>
      </h1>
      {/* 가운데는 비워 둠 (2026-11-30 사용자: 캐릭 빼고 풀밭만) */}
      <div className="title-battle" aria-hidden />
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
