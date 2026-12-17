import { useState } from 'react'
import { createPortal } from 'react-dom'
import { useBackClose } from './backClose.ts'
import './placementGroups.css'

/** 배치 그룹 (2026-12-17 사용자): 지금 맵에 놓인 병사·알파벳 id 를 이름 붙여 저장 → 보기 필터에서 그 구성원만 보기. 위치는 저장 안 함 */
export interface PlacementGroup {
  id: string
  name: string
  members: string[]
}

/** 그룹은 20개까지 (2026-12-17 사용자) */
export const PLACEMENT_GROUP_MAX = 20
export const PLACEMENT_GROUP_NAME_MAX = 6

/** [그룹 저장] → 이름 입력 창 (최대 6글자) */
export function GroupNameDialog({ summary, onClose, onSave }: { summary: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  useBackClose(true, onClose)
  const clean = name.trim()
  return createPortal(
    <div className="modal-backdrop placement-group-back" onClick={onClose}>
      <form
        className="modal placement-group-editor"
        role="dialog"
        aria-modal="true"
        aria-labelledby="placement-group-title"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          if (clean) onSave(clean)
        }}
      >
        <div className="modal-title" id="placement-group-title">
          그룹 저장
        </div>
        <p className="pg-summary">{summary}</p>
        <input
          className="pg-input"
          value={name}
          autoFocus
          maxLength={PLACEMENT_GROUP_NAME_MAX * 2}
          onChange={(e) => setName(Array.from(e.target.value).slice(0, PLACEMENT_GROUP_NAME_MAX).join(''))}
          placeholder={`그룹 이름 (최대 ${PLACEMENT_GROUP_NAME_MAX}글자)`}
          aria-label="그룹 이름"
        />
        <div className="row pause-row">
          <button type="button" onClick={onClose}>
            취소
          </button>
          <button type="submit" className="primary inline" disabled={!clean}>
            저장
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
