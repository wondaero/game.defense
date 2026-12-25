import { useState, type ReactNode } from 'react'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import titleForestBattle from './assets/title-forest-battle.webp'

export function Title({ onStart, onAccount, account, settings }: { onStart: () => void; onAccount: () => void; account: string; settings: ReactNode }) {
  const [open, setOpen] = useState(false)
  const openModal = () => {
    if (!history.state?.titleModal) history.pushState({ titleModal: true }, '')
    setOpen(true)
  }
  const closeModal = () => {
    if (history.state?.titleModal) history.back()
    else setOpen(false)
  }
  useBackClose(open, () => setOpen(false), { restore: false })
  return (
    <div className="title-screen">
      <h1 className="title-logo">
        <img src={titleForestBattle} width={768} height={1377} alt="디펜슬라임 DEFENSLIME" fetchPriority="high" draggable={false} />
      </h1>
      <div className="title-buttons">
        <button className="primary title-start" onClick={onStart}>
          <Icon name="swords" /> 게임 시작
        </button>
        <button className="title-settings" onClick={onAccount}>
          {account}
        </button>
        <button className="title-settings" onClick={openModal}>
          <Icon name="gear" /> 설정
        </button>
      </div>
      {/* 작은 설정 창: 시작 전에 고를 것만 (도감·확률·초기화는 게임 안 설정 탭) */}
      {open && (
        <div className="modal-backdrop" onClick={closeModal}>
          <div className="modal title-settings-modal" onClick={(e) => e.stopPropagation()}>
            <div className="modal-title">
              <Icon name="gear" /> 설정
            </div>
            {settings}
            <div className="row pause-row">
              <button className="primary inline" onClick={closeModal}>
                닫기
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
