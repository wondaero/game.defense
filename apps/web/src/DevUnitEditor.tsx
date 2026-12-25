import { useState } from 'react'
import { ABILITY_KINDS, ABILITY_NAMES, LETTERS, ROLL_TABLE, type Ability, type AbilityKind, type DefenseConfig, type UnitInstance } from '@def/defense'
import { sampleAbility } from './abilityRolls.tsx'
import { UnitRow } from './UnitList.tsx'

/**
 * 개발자 모드: 병사 능력치·특수능력 직접 편집 (2026-11-29).
 * - 능력치 5개: 뽑기 범위 안에서 −/+
 * - 특수능력: 없음 또는 19종 중 하나, 그 종류의 수치는 뽑기 후보(ROLL_TABLE) 중에서
 * - [사령관]: 능력치 모두 최고 · [계급]: 없음 → 총사령관 → 전설 · [최저]: 모두 최소
 * 저장은 api.dev.setUnit (서버엔 없는 기능)
 */
type StatKey = 'atk' | 'range' | 'attackSpeed' | 'agility' | 'resist'
const STATS: [StatKey, string][] = [
  ['atk', '공격력'],
  ['range', '사거리'],
  ['attackSpeed', '공속'],
  ['agility', '명중률'],
  ['resist', '저항'],
]

/** 종류별로 고를 수 있는 칸: [이름, 특수능력 객체의 키, 후보, 보여 줄 글자] */
type Field = { label: string; key: string; opts: readonly (number | string)[]; fmt: (v: number | string) => string }
const pct = (v: number | string) => `${Number(v) / 100}%`
const sec = (v: number | string) => `${Number(v) / 1000}초`
function fieldsOf(kind: AbilityKind): Field[] {
  const t = ROLL_TABLE as unknown as Record<string, Record<string, readonly (number | string)[]>>
  const chance = (k: string): Field[] => (t[k]?.chanceBp ? [{ label: '확률', key: 'chanceBp', opts: t[k]!.chanceBp!, fmt: pct }] : [])
  switch (kind) {
    case 'stun':
      return [...chance('stun'), { label: '시간', key: 'durationMs', opts: t.stun!.durationMs!, fmt: sec }]
    case 'obstacle':
      return [
        ...chance('obstacle'),
        { label: '피해', key: 'amountBp', opts: t.obstacle!.damageBp!, fmt: pct },
        { label: '개수', key: 'count', opts: t.obstacle!.count!, fmt: (v) => `${v}개` },
      ]
    case 'mine':
      return [
        ...chance('mine'),
        { label: '피해', key: 'amountBp', opts: t.mine!.amountBp!, fmt: pct },
        { label: '개수', key: 'count', opts: t.mine!.count!, fmt: (v) => `${v}개` },
      ]
    case 'knockback':
      return [...chance('knockback'), { label: '거리', key: 'cells', opts: t.knockback!.cells!, fmt: (v) => `${v}칸` }]
    case 'blast':
      return [
        { label: '피해', key: 'pctBp', opts: t.blast!.pctBp!, fmt: pct },
        { label: '범위', key: 'radius', opts: t.blast!.radius!, fmt: (v) => `${Number(v) * 2 + 1}×${Number(v) * 2 + 1}` },
      ]
    case 'construction':
      return [
        ...chance('construction'),
        { label: '감속', key: 'slowBp', opts: t.construction!.slowBp!, fmt: pct },
        { label: '개수', key: 'count', opts: t.construction!.count!, fmt: (v) => `${v}개` },
      ]
    case 'recall':
      return [...chance('recall'), { label: '쿨타임', key: 'cooldownMs', opts: t.recall!.cooldownMs!, fmt: sec }]
    case 'teamLevel':
      return [...chance('teamLevel'), { label: '레벨', key: 'level', opts: t.teamLevel!.level!, fmt: (v) => `+${v}` }, { label: '쿨타임', key: 'cooldownMs', opts: t.teamLevel!.cooldownMs!, fmt: sec }]
    case 'poison':
      return [...chance('poison'), { label: '1초 피해', key: 'pctBp', opts: t.poison!.pctBp!, fmt: pct }]
    case 'boostAll':
      return [{ label: '배율', key: 'mulBp', opts: t.boost!.mulBp!, fmt: (v) => `×${Number(v) / 10000}` }]
    case 'frenzy':
      return [...chance('frenzy'), { label: '쿨타임', key: 'cooldownMs', opts: t.frenzy!.cooldownMs!, fmt: sec }]
    case 'hawkeye':
      return [{ label: '사거리', key: 'plus', opts: t.hawkeye!.plus!, fmt: (v) => `+${v}` }]
    case 'iceTile':
      return [...chance('iceTile'), { label: '쿨타임', key: 'cooldownMs', opts: t.iceTile!.cooldownMs!, fmt: sec }]
    case 'squareRange':
    case 'ghost':
      return []
    case 'goldSpoon':
      return [{ label: '배율', key: 'mulBp', opts: t.goldSpoon!.mulBp!, fmt: (v) => `×${Number(v) / 10000}` }]
    case 'multishot':
      return [...chance('multishot'), { label: '마릿수', key: 'count', opts: t.multishot!.count!, fmt: (v) => `${v}마리` }]
    case 'mark':
      return [...chance('mark'), { label: '공격 배율', key: 'mulBp', opts: t.mark!.mulBp!, fmt: (v) => `×${Number(v) / 10000}` }]
    case 'checkpoint':
      return [...chance('checkpoint'), { label: '차단기', key: 'count', opts: t.checkpoint!.count!, fmt: (v) => `${v}개` }]
    case 'chill':
      return [...chance('chill'), { label: '감속', key: 'slowBp', opts: t.chill!.slowBp!, fmt: pct }]
    case 'shock':
      return [...chance('shock'), { label: '지금 체력', key: 'pctBp', opts: t.shock!.pctBp!, fmt: pct }]
    case 'armorBreak':
      return [...chance('armorBreak'), { label: '방어 깎기', key: 'amountBp', opts: t.armorBreak!.amountBp!, fmt: pct }]
    case 'heavyStrike':
      return [{ label: '평타 공격력', key: 'multiplier', opts: t.heavyStrike!.multiplier!, fmt: (v) => `×${v}` }]
    case 'curse':
      return [...chance('curse'), { label: '받는 피해', key: 'mulBp', opts: t.curse!.mulBp!, fmt: (v) => `×${Number(v) / 10000}` }]
    case 'scatter':
      return [{ label: '평타', key: 'mainBp', opts: t.scatter!.mainBp!, fmt: pct }, { label: '스플래시', key: 'splashBp', opts: t.scatter!.splashBp!, fmt: pct }]
    default:
      return chance(kind)
  }
}

export function DevUnitEditor({ cfg, unit, onSave, onCancel }: { cfg: DefenseConfig; unit: UnitInstance; onSave: (u: UnitInstance) => void; onCancel: () => void }) {
  const [u, setU] = useState<UnitInstance>({ ...unit, resist: unit.resist ?? 10 })
  const range = { atk: cfg.atk, range: cfg.range, attackSpeed: cfg.attackSpeed, agility: cfg.agility, resist: cfg.resist }
  const setStat = (k: StatKey, v: number) => setU((x) => ({ ...x, [k]: Math.min(range[k].max, Math.max(range[k].min, v)) }))
  const setKind = (k: string) => setU((x) => ({ ...x, ability: k ? sampleAbility(k as AbilityKind) : null }))
  const setField = (key: string, v: number | string) =>
    setU((x) => {
      if (!x.ability) return x
      const next = { ...x.ability, [key]: v } as Ability
      // 장애물 종류를 바꾸면 수치 후보도 바뀜 → 첫 후보로
      if (next.kind === 'obstacle' && key === 'obstacle') next.amountBp = (v === 'damage' ? ROLL_TABLE.obstacle.damageBp : ROLL_TABLE.obstacle.slowBp)[0]!
      return { ...x, ability: next }
    })
  const all = (pick: 'max' | 'min') => setU((x) => ({ ...x, atk: range.atk[pick], range: range.range[pick], attackSpeed: range.attackSpeed[pick], agility: range.agility[pick], resist: range.resist[pick] }))
  const fields = u.ability ? fieldsOf(u.ability.kind) : []

  return (
    <div className="dev-edit">
      <h4 className="sheet-title">개발자: 직접 바꾸기</h4>
      {/* 미리 보기 (목록 줄과 같은 모양) */}
      <ul className="roster dev-edit-preview">
        <UnitRow u={u} cfg={cfg} stacked />
      </ul>
      <div className="dev-edit-stats">
        {STATS.map(([k, label]) => (
          <div key={k} className="dev-stat">
            <span className="ds-name">{label}</span>
            <button onClick={() => setStat(k, (u[k] ?? 10) - 1)} disabled={(u[k] ?? 10) <= range[k].min}>
              −
            </button>
            <b>{u[k] ?? 10}</b>
            <button onClick={() => setStat(k, (u[k] ?? 10) + 1)} disabled={(u[k] ?? 10) >= range[k].max}>
              +
            </button>
            <small className="dim">
              {range[k].min}~{range[k].max}
            </small>
          </div>
        ))}
        <div className="row dev-quick">
          <button onClick={() => all('max')}>모범병사 (모두 최고)</button>
          {/* 계급 (2026-12-01): 없음 → 총사령관 → 전설 돌아가며 */}
          <button onClick={() => setU((x) => ({ ...x, rank: x.rank === 'supreme' ? 'legend' : x.rank === 'legend' ? undefined : 'supreme' }))}>계급: {u.rank === 'legend' ? '총사령관' : u.rank === 'supreme' ? '사령관' : '없음'}</button>
          <button onClick={() => all('min')}>모두 최저</button>
        </div>
      </div>
      {/* 사령관 알파벳 (2026-12-11): 단어 버프 시험용 */}
      {u.rank === 'supreme' && (
        <label className="dev-field">
          <span>알파벳</span>
          <select value={u.letter ?? ''} onChange={(e) => setU((x) => ({ ...x, letter: e.target.value || undefined }))}>
            <option value="">없음</option>
            {[...LETTERS].map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="dev-edit-ability">
        <label className="dev-field">
          <span>특수능력</span>
          <select value={u.ability?.kind ?? ''} onChange={(e) => setKind(e.target.value)}>
            <option value="">없음</option>
            {ABILITY_KINDS.map((k) => (
              <option key={k} value={k}>
                {ABILITY_NAMES[k]}
              </option>
            ))}
          </select>
        </label>
        {u.ability &&
          fields.map((f) =>
            f.key === 'chanceBp' ? (
              // 확률은 직접 넣을 수 있게 (시험용, 2026-11-29): 0~100% · 뽑기 후보는 빠른 버튼
              <div key={f.key} className="dev-field dev-chance">
                <span>{f.label}</span>
                <span className="dc-input">
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    max={100}
                    step={1}
                    value={u.ability!.chanceBp / 100}
                    onChange={(e) => setField('chanceBp', Math.min(10_000, Math.max(0, Math.round(Number(e.target.value || 0) * 100))))}
                  />
                  %
                </span>
                <span className="dc-quick">
                  {[...f.opts.map(Number), 10_000].map((v) => (
                    <button key={v} className={u.ability!.chanceBp === v ? 'on' : ''} onClick={() => setField('chanceBp', v)}>
                      {v / 100}%
                    </button>
                  ))}
                </span>
              </div>
            ) : (
            <label key={f.key} className="dev-field">
              <span>{f.label}</span>
              <select value={String((u.ability as unknown as Record<string, number | string>)[f.key] ?? f.opts[0])} onChange={(e) => setField(f.key, typeof f.opts[0] === 'number' ? Number(e.target.value) : e.target.value)}>
                {f.opts.map((v) => (
                  <option key={String(v)} value={String(v)}>
                    {f.fmt(v)}
                  </option>
                ))}
              </select>
            </label>
          ),
          )}
      </div>
      <div className="row end">
        <button onClick={onCancel}>취소</button>
        <button className="primary inline" onClick={() => onSave(u)}>
          저장
        </button>
      </div>
    </div>
  )
}
