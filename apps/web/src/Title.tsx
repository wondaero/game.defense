import { useState, type ReactNode } from 'react'
import { Icon } from './Icon.tsx'
import { faceUrl } from './sprites.ts'

/**
 * 타이틀 화면 (2026-11-29 사용자: 슬라임을 막아내는 게임 → "슬라임 vs 병사" 느낌).
 * 위 = 로고, 가운데 = 왼쪽 슬라임 무리 · VS · 오른쪽 병사 무리가 마주 봄(통통 튐), 아래 = [게임 시작] [설정].
 * 그림은 게임 스프라이트 첫 프레임 SVG 를 그대로. 움직임은 transform 만 (성능 규칙)
 */
const SLIMES = [
  { id: 'mon_hp', x: 6, y: 58, s: 74, d: 0.0 },
  { id: 'mon_normal', x: 26, y: 70, s: 62, d: 0.35 },
  { id: 'mon_boss_hp_armor_agi_spd', x: 4, y: 26, s: 104, d: 0.7 },
  { id: 'mon_spd', x: 12, y: 2, s: 52, d: 0.2 },
]
const SOLDIERS = [
  { body: 'unit_cmd', tool: 'tool_crit', x: 64, y: 22, s: 104, d: 0.5 },
  { body: 'unit_t4', tool: 'tool_stun', x: 58, y: 56, s: 76, d: 0.15 },
  { body: 'unit_t5', tool: 'tool_hawkeye', x: 78, y: 62, s: 70, d: 0.85 },
  { body: 'unit_t3', tool: null, x: 80, y: 38, s: 60, d: 0.3 },
]

function Pic({ ids, x, y, s, d, flip }: { ids: (string | null)[]; x: number; y: number; s: number; d: number; flip?: boolean }) {
  return (
    <span className="title-pic" style={{ left: `${x}%`, top: `${y}%`, width: s, height: s, animationDelay: `${-d}s` }}>
      {ids.map((id) => {
        const url = id ? faceUrl(id) : null
        return url ? <img key={id} src={url} alt="" draggable={false} style={flip ? { transform: 'scaleX(-1)' } : undefined} /> : null
      })}
    </span>
  )
}

/** settings = 작은 설정 창 안에 넣을 내용 (소리 · 명장면 · 설치 — App 이 넘겨 줌, 2026-11-29) */
export function Title({ onStart, settings }: { onStart: () => void; settings: ReactNode }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="title-screen">
      {/* 배경 그림은 나중에 사용자가 입힘 (2026-11-29) — 지금은 바탕색만 */}
      <h1 className="title-logo">
        <span className="tl-ko">디펜슬라임</span>
        <span className="tl-en">DEFENSLIME</span>
      </h1>
      <div className="title-battle" aria-hidden>
        {/* 왼쪽 슬라임들은 오른쪽(병사 쪽)을 봄 — 그림이 원래 오른쪽을 봄 */}
        {SLIMES.map((m) => (
          <Pic key={m.id} ids={[m.id]} x={m.x} y={m.y} s={m.s} d={m.d} />
        ))}
        {SOLDIERS.map((u) => (
          // 병사는 왼쪽(슬라임 쪽)을 보게 뒤집음
          <Pic key={u.body + u.x} ids={[u.body, u.tool]} x={u.x} y={u.y} s={u.s} d={u.d} flip />
        ))}
        <span className="title-vs">VS</span>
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
