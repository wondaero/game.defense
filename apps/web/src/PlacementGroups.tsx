import { useState } from 'react'
import { createPortal } from 'react-dom'
import type { DefenseConfig, Structure, UnitInstance } from '@def/defense'
import { useBackClose } from './backClose.ts'
import { Icon } from './Icon.tsx'
import { unitLook } from './format.ts'
import './placementGroups.css'

export interface PlacementGroup {
  id: string
  name: string
  members: string[]
}

export function PlacementGroupEditor({ group, roster, structures, cfg, onClose, onSave }: {
  group: PlacementGroup
  roster: readonly UnitInstance[]
  structures: readonly Structure[]
  cfg: DefenseConfig
  onClose: () => void
  onSave: (group: PlacementGroup) => void
}) {
  const [name, setName] = useState(group.name)
  const [marked, setMarked] = useState(() => new Set(group.members))
  useBackClose(true, onClose)
  const toggle = (id: string) => setMarked(previous => {
    const next = new Set(previous)
    if (next.has(id)) next.delete(id)
    else next.add(id)
    return next
  })
  const soldiers = roster.filter(unit => marked.has(unit.id))
  const letters = structures.filter(letter => marked.has(letter.id))
  const cleanName = name.trim()
  const valid = cleanName.length > 0 && Array.from(cleanName).length <= 6 && soldiers.length + letters.length > 0
  return createPortal(<div className="modal-backdrop placement-group-back" onClick={onClose}>
    <form className="modal placement-group-editor" role="dialog" aria-modal="true" aria-labelledby="placement-group-title"
      onClick={event => event.stopPropagation()} onSubmit={event => {
        event.preventDefault()
        if (valid) onSave({ ...group, name: cleanName, members: [...soldiers, ...letters].map(member => member.id) })
      }}>
      <div className="bt-heading">
        <h2 className="modal-title" id="placement-group-title">{group.name ? '그룹 덮어쓰기' : '그룹 만들기'}</h2>
        <button type="button" aria-label="닫기" onClick={onClose}><Icon name="close" /></button>
      </div>
      <label className="pg-name">그룹 이름
        <input value={name} onChange={event => setName(Array.from(event.target.value).slice(0, 6).join(''))} placeholder="최대 6글자" readOnly={!!group.name} />
      </label>
      <div className="pg-members">
        <fieldset>
          <legend>병사 · {soldiers.length}명 선택</legend>
          {roster.map(unit => <label key={unit.id}>
            <input type="checkbox" checked={marked.has(unit.id)} onChange={() => toggle(unit.id)}/>
            {unitLook(cfg, unit).title} <small>· {unit.id}</small>
          </label>)}
        </fieldset>
        <fieldset>
          <legend>알파벳 · {letters.length}개 선택</legend>
          {structures.map(letter => <label key={letter.id}>
            <input type="checkbox" checked={marked.has(letter.id)} onChange={() => toggle(letter.id)}/>
            {letter.letter} <small>· {letter.id}</small>
          </label>)}
        </fieldset>
      </div>
      <button type="submit" className="primary" disabled={!valid}>저장</button>
    </form>
  </div>, document.body)
}
