import { useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useBackClose } from './backClose.ts'
import './placementGroups.css'

/** 배치 그룹 (2026-12-17 사용자): 지금 맵에 놓인 병사·알파벳 id 를 이름 붙여 저장 → 보기 필터에서 그 구성원만 보기. 위치는 저장 안 함 */
export interface PlacementGroup {
  id: string
  name: string
  members: string[]
}

/** 병사 · 알파벳 id → 들어 있는 그룹 이름들 (2026-12-23 사용자: 목록에 그룹 표시). 그룹이 바뀔 때만 새로 만들어 목록 줄 memo 를 살림 */
export function groupNamesById(groups: readonly PlacementGroup[], excludeId?: string): Map<string, readonly string[]> {
  const m = new Map<string, string[]>()
  for (const g of groups) {
    if (g.id === excludeId) continue
    for (const id of new Set(g.members)) {
      const names = m.get(id)
      if (names) names.push(g.name)
      else m.set(id, [g.name])
    }
  }
  return m
}

/** 보기 목록에 쓸 그룹 이름 · 지금 있는 인원 (합성 등으로 없어진 id 는 안 셈) */
export function groupCounts(groups: readonly PlacementGroup[], units: readonly { id: string }[], structures: readonly { id: string }[]) {
  const have = new Set([...units, ...structures].map((x) => x.id))
  return groups.map((g) => ({ id: g.id, name: g.name, count: g.members.filter((id) => have.has(id)).length }))
}

/** 없어질 병사 중 그룹에 든 병사 알림 (2026-12-23 사용자: 합성 경고). 없으면 빈 글. 그룹 이름은 3개까지 */
export function groupWarn(ids: readonly string[], groupNames: ReadonlyMap<string, readonly string[]>, who = '병사'): string {
  const inGroup = ids.filter((id) => groupNames.has(id))
  if (!inGroup.length) return ''
  const names = [...new Set(inGroup.flatMap((id) => groupNames.get(id)!))]
  return `그룹에 든 ${who} ${inGroup.length}명이 들어 있어요.\n(${names.slice(0, 3).join(' · ')}${names.length > 3 ? ` 외 ${names.length - 3}개` : ''})`
}

/** 속한 그룹 꼬리표. max = 이만큼만 보이고 나머지는 +n (목록), 없으면 전부 (병사 창) */
export function GroupTags({ names, max }: { names?: readonly string[]; max?: number }) {
  if (!names?.length) return null
  const shown = max ? names.slice(0, max) : names
  return (
    <span className="group-tags" title={names.join(' · ')} aria-label={`그룹 ${names.join(', ')}`}>
      {shown.map((n, i) => (
        <i key={i}>{n}</i>
      ))}
      {names.length > shown.length && <i className="more">+{names.length - shown.length}</i>}
    </span>
  )
}

/** 그룹은 20개까지 (2026-12-17 사용자) */
export const PLACEMENT_GROUP_MAX = 20
export const PLACEMENT_GROUP_NAME_MAX = 6

/** [그룹 저장] → 이름 입력 창 (최대 6글자) */
export function GroupNameDialog({ summary, onClose, onSave }: { summary: string; onClose: () => void; onSave: (name: string) => void }) {
  const [name, setName] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  useBackClose(true, onClose)
  /** 휴대폰 한글 입력: 글자를 조합하는 동안엔 상태(name)가 아직 비어 있을 수 있음 (2026-12-20 사용자: 저장을 두 번 눌러야 됨)
   *  → [저장]을 막아 두지 않고, 누를 때 입력 칸의 실제 글자를 읽음 */
  const cut = (v: string) => Array.from(v).slice(0, PLACEMENT_GROUP_NAME_MAX).join('').trim()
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
          const v = cut(inputRef.current?.value ?? name)
          if (v) onSave(v)
          else inputRef.current?.focus()
        }}
      >
        <div className="modal-title" id="placement-group-title">
          그룹 저장
        </div>
        <p className="pg-summary">{summary}</p>
        <input
          ref={inputRef}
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
          <button type="submit" className="primary inline">
            저장
          </button>
        </div>
      </form>
    </div>,
    document.body,
  )
}
