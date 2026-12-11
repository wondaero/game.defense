import { useMemo, useState } from 'react'
import { ABILITY_KINDS, ABILITY_NAMES, MONSTER_ABILITIES, MONSTER_ABILITY_KINDS, monsterAbilityDesc, SKILL_STAGE_DIV, stageDef, type MonsterAbilityKind, type MonsterSpec } from '@def/defense'
import { AbilityRolls, sampleAbility } from './abilityRolls.tsx'
import { splitDesc, UnitFace } from './UnitList.tsx'
import { MonAbIcon } from './Icon.tsx'
import { ABILITY_ADDED_AT, isCodexNew, MONSTER_ABILITY_ADDED_AT, sortCodexKinds, type CodexSort } from './codexMeta.ts'

const SORT_OPTIONS: readonly [CodexSort, string][] = [
  ['newest', '최신순'],
  ['oldest', '등록순'],
  ['name', '가나다순'],
]

const MONSTER_NAMES = Object.fromEntries(
  MONSTER_ABILITY_KINDS.map((k) => [k, MONSTER_ABILITIES[k].name]),
) as Record<MonsterAbilityKind, string>

/**
 * 설정 탭의 도감 (2026-11-28): 캐릭 특수능력 전부(뽑을 수 있는 값 전부) · 몬스터 능력 전부.
 * 값은 엔진 표에서 바로 → 수치가 바뀌면 도감도 같이 바뀜.
 * 2026-12-08: 기본 최신순(내림차순) · 정렬 전환(최신순/등록순/가나다순) · 추가 후 7일 동안 NEW 표시
 */
export function Codex({ part = 'all' }: { part?: 'all' | 'unit' | 'monster' } = {}) {
  const [sort, setSort] = useState<CodexSort>('newest')
  const now = useMemo(() => new Date(), [])
  // 몬스터 능력 설명은 탄마다 수치가 조금 다른 것(단단해지기 방어량)이 있어 대표로 50탄 기준
  const spec = Object.values(stageDef(50).monsters)[0] as MonsterSpec
  const abilityKinds = useMemo(() => sortCodexKinds(ABILITY_KINDS, ABILITY_NAMES, sort), [sort])
  const monsterKinds = useMemo(() => sortCodexKinds(MONSTER_ABILITY_KINDS, MONSTER_NAMES, sort), [sort])
  return (
    <>
      <div className="codex-sort" role="group" aria-label="도감 정렬">
        <span className="dim">정렬</span>
        {SORT_OPTIONS.map(([mode, label]) => (
          <button key={mode} type="button" className={sort === mode ? 'on' : ''} onClick={() => setSort(mode)}>
            {label}
          </button>
        ))}
      </div>
      {part !== 'monster' && (
      <section>
        <h3>병사 특수능력 도감 ({ABILITY_KINDS.length}종)</h3>
        <p className="dim" style={{ margin: '0 0 8px' }}>
          병사를 뽑을 때 붙는 기술이에요. 종류는 모두 같은 확률이고, 굵은 숫자 중 하나가 뽑혀요 (어떤 숫자가 나올지는 운)
        </p>
        <ul className="codex">
          {abilityKinds.map((k) => {
            const isNew = isCodexNew(ABILITY_ADDED_AT[k], now)
            return (
              <li key={k} className={isNew ? 'is-new' : undefined}>
                <UnitFace body="unit_t1" tool={`tool_${k}`} />
                <div className="ab codex-ab">
                  <div className="codex-title">
                    <b className="ab-name">{ABILITY_NAMES[k]}</b>
                    {isNew && <span className="new-badge">NEW</span>}
                  </div>
                  <AbilityRolls ability={sampleAbility(k)} all />
                </div>
              </li>
            )
          })}
        </ul>
      </section>
      )}
      {part !== 'unit' && (
      <section>
        <h3>슬라임 기술 도감 ({MONSTER_ABILITY_KINDS.length}종)</h3>
        <p className="dim" style={{ margin: '0 0 8px' }}>
          아래 확률은 기본값이에요. 탄이 오를수록 더 자주 터져요 (100탄이면 기본 × {(SKILL_STAGE_DIV + 100) / SKILL_STAGE_DIV}배)
        </p>
        <ul className="codex">
          {monsterKinds.map((k) => {
            const d = MONSTER_ABILITIES[k]
            const { main, notes } = splitDesc(d.name, monsterAbilityDesc(k, spec))
            const isNew = isCodexNew(MONSTER_ABILITY_ADDED_AT[k], now)
            return (
              <li key={k} className={isNew ? 'is-new' : undefined}>
                <span className="codex-icon">
                  <MonAbIcon kind={k} size={30} />
                </span>
                <div className="ab codex-ab">
                  <div className="codex-title">
                    <b className="ab-name">{d.name}</b>
                    {isNew && <span className="new-badge">NEW</span>}
                  </div>
                  <span className="ab-desc">{main}</span>
                  {notes.length > 0 && <span className="ab-note">{notes.join(' · ')}</span>}
                </div>
              </li>
            )
          })}
        </ul>
      </section>
      )}
    </>
  )
}
