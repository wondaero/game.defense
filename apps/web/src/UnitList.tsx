import { referenceUnitTool, unitThrowTool, usesRainbowReference } from '../../../scripts/sprites/sheet.mjs'
import { Icon } from './Icon.tsx'
import { memo, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ABILITY_NAMES, baseStats, statsWithMorale, commanderLevelOf, statScore, unitLetter, unitResist, type DefenseConfig, type UnitInstance } from '@def/defense'
import { abilityText, fmtCompact, unitLook } from './format.ts'
import { AbilityRolls } from './abilityRolls.tsx'
import { faceUrl } from './sprites.ts'
import { useOnScreen } from './onScreen.ts'

/** 캐릭 목록 줄 · 필터 · 정렬 (막사와 탄 준비 화면이 같이 씀) */

/** 병사 등급 (보기 필터용, 2026-12-02 사용자): 계급(전설·총사령관) · 사령관(100점) · 헬멧 색 6가지 — 서로 겹치지 않음 */
export type RosterGrade = 'legend' | 'supreme' | 'commander' | 't6' | 't5' | 't4' | 't3' | 't2' | 't1'
const GRADE_LABELS: [RosterGrade, string][] = [
  ['legend', '총사령관'],
  ['supreme', '사령관'],
  ['commander', '모범병사'],
  ['t6', '무지개'],
  ['t5', '보라'],
  ['t4', '파랑'],
  ['t3', '초록'],
  ['t2', '노랑'],
  ['t1', '하양'],
]
export function rosterGrade(cfg: DefenseConfig, u: UnitInstance): RosterGrade {
  const look = unitLook(cfg, u)
  if (look.special === 'legend' || look.special === 'supreme' || look.special === 'commander') return look.special
  return `t${look.tier}` as RosterGrade
}
/** 캐릭 목록 보기: 필터(특수능력 있음/없음 · 등급, 2026-12-02) + 정렬(높은 순) — 2026-11-27 */
/** 'alpha' = 배치 화면에서만: 병사 대신 황금 상자 알파벳 목록 (2026-12-15 사용자) */
/** 정렬 letter(알파벳순) · acquired(획득순, 최근 먼저)는 보기가 사령관 · 알파벳일 때만 (2026-12-15 사용자) */
export type RosterView = { filter: 'all' | 'ability' | 'none' | 'alpha' | RosterGrade; sort: 'score' | 'atk' | 'attackSpeed' | 'agility' | 'resist' | 'range' | 'letter' | 'acquired' }
/** 이 보기에서 알파벳순 · 획득순을 쓰나 */
export const letterSortable = (f: RosterView['filter']) => f === 'supreme' || f === 'alpha'
/** id 의 번호 (u12 → 12, st3 → 3) — 클수록 나중에 얻음 */
export const idNumber = (id: string) => Number(id.replace(/^\D+/, '')) || 0
const matchFilter = (cfg: DefenseConfig, u: UnitInstance, f: RosterView['filter']) =>
  f === 'alpha' ? false : f === 'all' ? true : f === 'ability' ? !!u.ability : f === 'none' ? !u.ability : rosterGrade(cfg, u) === f
const SORT_LABELS: [RosterView['sort'], string][] = [
  ['score', '점수'],
  ['atk', '공격력'],
  ['attackSpeed', '공속'],
  ['agility', '명중률'],
  ['resist', '저항'],
  ['range', '사거리'],
]
const FILTER_LABELS: [RosterView['filter'], string][] = [
  ['all', '전체'],
  ['ability', '능력 있음'],
  ['none', '능력 없음'],
]

/** 보기 이름 (자동 배치 확인 창 등) */
export const viewFilterLabel = (f: RosterView['filter']) => (f === 'alpha' ? '알파벳 병사' : (FILTER_LABELS.find(([k]) => k === f) ?? GRADE_LABELS.find(([k]) => k === f))?.[1] ?? '전체')

export function viewRoster(cfg: DefenseConfig, roster: UnitInstance[], view: RosterView): UnitInstance[] {
  const list = roster.filter((u) => matchFilter(cfg, u, view.filter))
  // 실제로 쓰는 값(전체 강화·호크아이 반영)으로 높은 순, 같으면 점수 → 계급(총사령관 > 사령관 > 나머지) → 총사령관 레벨 높은 순 → 원래 순서(얻은 순)
  const rankW = (u: UnitInstance) => (u.rank === 'legend' ? 2 : u.rank === 'supreme' ? 1 : 0)
  // 알파벳순 (글자 없는 병사는 뒤) · 획득순 (최근 먼저)
  if (view.sort === 'letter') {
    const l = (u: UnitInstance) => unitLetter(u) ?? '~'
    return list.map((u, i) => ({ u, i, l: l(u), s: statScore(cfg, u) })).sort((a, b) => a.l.localeCompare(b.l) || b.s - a.s || a.i - b.i).map((x) => x.u)
  }
  if (view.sort === 'acquired') return [...list].sort((a, b) => idNumber(b.id) - idNumber(a.id))
  const sort = view.sort
  const key = (u: UnitInstance) => (sort === 'score' ? statScore(cfg, u) : baseStats(cfg, u)[sort])
  return list
    .map((u, i) => ({ u, i, k: key(u), s: statScore(cfg, u), r: rankW(u), lv: commanderLevelOf(u) }))
    .sort((a, b) => b.k - a.k || b.s - a.s || b.r - a.r || b.lv - a.lv || a.i - b.i)
    .map((x) => x.u)
}

/**
 * 특수능력 설명 (2026-11-28): 괄호 안 보충 설명을 문장에서 빼서 다음 줄에 작게 — 괄호가 문장 중간에 끼어 헷갈리지 않게.
 * 예) "10% 확률로 0.5초 스턴 (쿨타임 3초)" → 본문 "10% 확률로 0.5초 스턴" / 보충 "쿨타임 3초"
 */
export function splitDesc(name: string, desc: string): { main: string; notes: string[] } {
  const text = desc.replace(`${name}: `, '')
  const notes: string[] = []
  const main = text.replace(/\s*\(([^()]*)\)/g, (_, n: string) => {
    notes.push(...n.split(/,\s*/).map((x) => x.trim()))
    return ''
  })
  return { main: main.replace(/\s+·\s*$/, '').trim(), notes }
}

export function AbilityDesc({ name, desc }: { name: string; desc: string }) {
  const { main, notes } = splitDesc(name, desc)
  return (
    <>
      <span className="ab-desc">{main}</span>
      {notes.length > 0 && <span className="ab-note">{notes.join(' · ')}</span>}
    </>
  )
}

export function RosterTools(props: { cfg: DefenseConfig; view: RosterView; onChange: (v: RosterView) => void; roster: readonly UnitInstance[]; /** 줄 맨 왼쪽 (예: 100/100) */ lead?: ReactNode; /** 배치 화면: 가진 알파벳 수 — 있으면 보기에 "알파벳" (2026-12-15) */ alphaCount?: number; /** 배치 그룹 (2026-12-17 사용자): 보기 목록 아래에 그룹 이름 · 고르면 onGroup */ groups?: readonly { id: string; name: string; count: number }[]; groupId?: string; onGroup?: (id: string) => void; /** 그룹을 고른 상태에서 보기 옆 ✕ */ onGroupDelete?: () => void }) {
  const { view, roster } = props
  const box = useRef<HTMLDivElement>(null)
  // 보기·정렬을 바꾸면 목록 맨 위로 (2026-12-01 사용자): 목록을 담은 스크롤 상자(없으면 페이지)를 맨 위로
  const change = (v: RosterView) => {
    props.onChange(v)
    requestAnimationFrame(() => {
      let el = box.current?.parentElement ?? null
      while (el && !(el.scrollHeight > el.clientHeight && /auto|scroll/.test(getComputedStyle(el).overflowY))) el = el.parentElement
      if (el) el.scrollTo({ top: 0 })
      else window.scrollTo({ top: 0 })
    })
  }
  // 2026-11-28: 한 줄 — 왼쪽 보기, 오른쪽 정렬 (280px 에서도 한 줄). 인원수는 보기 목록 안에
  // 보기별 인원 (한 번에 세어 둠 — 병사 100명 × 보기 12개를 매번 다시 세지 않게)
  const counts = useMemo(() => {
    const c = new Map<RosterView['filter'], number>([['all', roster.length], ['ability', 0], ['none', 0]])
    for (const u of roster) {
      const k = u.ability ? 'ability' : 'none'
      c.set(k, c.get(k)! + 1)
      const g = rosterGrade(props.cfg, u)
      c.set(g, (c.get(g) ?? 0) + 1)
    }
    return c
  }, [roster, props.cfg])
  const count = (f: RosterView['filter']) => counts.get(f) ?? 0
  return (
    <div className="roster-tools" ref={box}>
      {props.lead && <span className="rt-lead">{props.lead}</span>}
      {/* 보기 · 정렬은 한 묶음으로 오른쪽 (2026-11-28) */}
      <div className="rt-picks">
        <select
          aria-label="보기"
          value={props.groupId ? `g:${props.groupId}` : view.filter}
          onChange={(e) => {
            if (e.target.value.startsWith('g:')) {
              props.onGroup?.(e.target.value.slice(2))
              return
            }
            if (props.groupId) props.onGroup?.('')
            const filter = e.target.value as RosterView['filter']
            // 알파벳순 · 획득순은 사령관 · 알파벳 보기에서만 — 다른 보기로 가면 점수순, 알파벳 보기는 능력치 정렬이 없어 알파벳순
            // 2026-12-23 사용자: 사령관 보기로 들어오면 알파벳순이 기본
            const sort = (filter === 'alpha' || filter === 'supreme') && !letterSortable(view.filter) ? 'letter' : !letterSortable(filter) && (view.sort === 'letter' || view.sort === 'acquired') ? 'score' : view.sort
            change({ filter, sort })
          }}
        >
          {FILTER_LABELS.map(([k, label]) => (
            <option key={k} value={k}>
              {label} {count(k)}
            </option>
          ))}
          {/* 황금 상자 알파벳 (2026-12-15 사용자: 고정 줄 말고 보기에서) — 배치 화면에서만 */}
          {props.alphaCount !== undefined && (props.alphaCount > 0 || view.filter === 'alpha') && <option value="alpha">알파벳 병사 {props.alphaCount}</option>}
          {/* 등급 (2026-12-02 사용자): 없는 등급은 숨김 — 지금 고른 것은 0명이어도 남김 */}
          <optgroup label="등급">
            {GRADE_LABELS.filter(([k]) => view.filter === k || count(k) > 0).map(([k, label]) => (
              <option key={k} value={k}>
                {label} {count(k)}
              </option>
            ))}
          </optgroup>
          {!!props.groups?.length && (
            <optgroup label="그룹">
              {props.groups.map((g) => (
                <option key={g.id} value={`g:${g.id}`}>
                  {g.name} {g.count}
                </option>
              ))}
            </optgroup>
          )}
        </select>
        {props.groupId && props.onGroupDelete && (
          <button className="rt-group-del" aria-label="그룹 삭제" title="그룹 삭제" onClick={props.onGroupDelete}>
            삭제
          </button>
        )}
        <select aria-label="정렬" value={view.sort} onChange={(e) => change({ ...view, sort: e.target.value as RosterView['sort'] })}>
          {!props.groupId && letterSortable(view.filter) && (
            <>
              <option value="letter">알파벳순</option>
              <option value="acquired">획득순 (최근 먼저)</option>
            </>
          )}
          {(props.groupId || view.filter !== 'alpha') &&
            SORT_LABELS.map(([k, label]) => (
              <option key={k} value={k}>
                {label} 높은 순
              </option>
            ))}
        </select>
      </div>
    </div>
  )
}

/** 캐릭 얼굴: 스프라이트 첫 프레임(몸 + 도구)을 작게 */
export function UnitFace({ body, tool, rainbow, big }: { body: string; tool: string | null; rainbow?: boolean; big?: boolean }) {
  // 첫 프레임 SVG 를 그대로 배경으로 (PNG 없음). 그림 층(.face-art)은 프레임 여백까지 포함해 칸보다 크게 깔아
  // 도구·불꽃이 칸 밖으로 나가도 잘리지 않게 (2026-11-28)
  // 2026-11-29: 시트 전체(18~24프레임)가 아니라 첫 프레임 한 칸짜리 SVG — 얼굴 하나 칠할 때 그릴 양이 1/18~1/24 (목록 스크롤이 가벼워짐)
  const bg = [tool && faceUrl(tool, undefined, 0, usesRainbowReference(body) ? referenceUnitTool.hold.y - unitThrowTool.hold.y : 0), faceUrl(body)].filter(Boolean).map((u) => `url(${u})`).join(', ')
  const face = (
    <span className={`face sprite ${big ? 'big' : ''}`}>
      <span className="face-art" style={{ backgroundImage: bg, backgroundSize: '100% 100%' }} />
    </span>
  )
  // 무지개 캐릭: 얼굴 칸만 흐르는 무지개 틀
  return rainbow ? <RainbowFrame>{face}</RainbowFrame> : face
}

/**
 * 흐르는 무지개 틀 (2026-11-29 고침).
 * 예전엔 배경 위치(background-position)를 움직였는데, 그러면 프레임마다 메인 스레드가 스타일 계산·칠하기를 다시 함
 * (재 보니 무지개 병사 13명이 보이는 배치 화면에서 메인 스레드의 1/4). → 길쭉한 무지개 판(.rb-bg i)을 transform 으로 미는 방식:
 * GPU 가 판을 옮기기만 해서 메인 스레드는 쉼. 보이는 색·속도는 예전과 같음. 화면 밖에선 멈춤(data-live)
 */
function RainbowFrame({ children }: { children: ReactNode }) {
  const ref = useOnScreen<HTMLSpanElement>()
  return (
    <span className="face-rainbow" ref={ref}>
      <span className="rb-bg" aria-hidden>
        <i />
      </span>
      {children}
    </span>
  )
}

/** 능력치 5개 (실제로 쓰는 값, 2026-12-01 저항 추가). 꼬리표는 짧게: 공격·명중. 특수능력(전체 강화·호크아이)으로 올라간 값은 up */
/** max = 원래 능력치(특수능력 빼고)가 뽑기 최고값 (2026-11-29 꼬리표 금색) */
/** plus/mulBp = 배치 자리에서 받는 사기 충전(배수 먼저 → +plus 나중, 사거리 배수 제외 +2 한도, 공속 최대에서 자름) */
export function statTags(cfg: DefenseConfig, u: UnitInstance, plus = 0, mulBp = 10_000): { label: string; value: number; up: boolean; down?: boolean; max: boolean }[] {
  const b = plus > 0 || mulBp > 10_000 ? statsWithMorale(cfg, u, plus, mulBp) : baseStats(cfg, u)
  return [
    { label: '공격', value: b.atk, up: b.atk !== u.atk, max: u.atk >= cfg.atk.max },
    { label: '사거리', value: b.range, up: b.range > u.range, down: b.range < u.range, max: u.range >= cfg.range.max },
    { label: '공속', value: b.attackSpeed, up: b.attackSpeed > u.attackSpeed, down: b.attackSpeed < u.attackSpeed, max: u.attackSpeed >= cfg.attackSpeed.max },
    { label: '명중', value: b.agility, up: b.agility !== u.agility, max: u.agility >= cfg.agility.max },
    { label: '저항', value: b.resist, up: b.resist !== unitResist(u), max: unitResist(u) >= cfg.resist.max },
  ]
}

/** 능력치 한 줄 글자 (올라간 값은 ▲) */
export function statText(cfg: DefenseConfig, u: UnitInstance): string {
  return statTags(cfg, u)
    .map((t) => `${t.label} ${t.value}${t.up ? '▲' : t.down ? '▼' : ''}`)
    .join(' · ')
}

/** 총사령관 레벨 배지 (A안: 이름 알약 옆 독립 금빛 배지, Lv.1은 연한 톤 · Lv.2+는 진금색) */
export function CommanderLevelBadge({ u, big }: { u: Pick<UnitInstance, 'rank' | 'commanderLevel'>; big?: boolean }) {
  if (u.rank !== 'legend') return null
  const lv = commanderLevelOf(u)
  return <b className={`lv-badge ${lv <= 1 ? 'lv1' : ''} ${big ? 'big' : ''}`}>Lv.{lv}</b>
}

/**
 * 병사 한 줄. 2026-11-30 성능: memo — 목록 100줄이 부모가 다시 그려질 때마다 다 다시 그려지던 것.
 * 줄마다 새 함수(onClick={() => …})를 넘기면 memo 가 소용없으니, 목록에선 onPick(u) 처럼 늘 같은 함수를 넘길 것
 */
export const UnitRow = memo(function UnitRow(props: {
  u: UnitInstance
  cfg: DefenseConfig
  selected?: boolean
  placed?: boolean
  /** 고를 수 없는 캐릭 (흐리게) */
  dim?: boolean
  onClick?: () => void
  /** 눌렀을 때 그 병사로 부름 (onClick 대신 — 늘 같은 함수를 넘기면 다시 그리기를 건너뜀) */
  onPick?: (u: UnitInstance) => void
  children?: ReactNode
  /**
   * 쌓는 모양 (2026-11-28, 탄 배치 목록): 1줄 = 얼굴 · 이름 · 버튼(빼기) / 2줄 = 능력치 / 3줄 = 특수능력.
   * 오른쪽 버튼 때문에 능력치가 억지로 줄바뀜되던 것 해결 — 2·3줄은 얼굴 아래까지 꽉 씀
   */
  stacked?: boolean
  /** 이름 옆 작은 꼬리표 (예: 배치한 캐릭의 "공격 칸 6") */
  note?: ReactNode
  /** 배치 자리에서 받는 사기 충전 (능력치 5개에 더해 보여 줌, ▲) */
  plus?: number
  /** 배치 자리에서 받는 사기 충전 10렙 단위 파티 배율 (basis point) */
  mulBp?: number
  /** 능력치 줄 아래 덧붙임 (배치 화면 실전 값 등, 2026-12-11) */
  footer?: ReactNode
  /** 이 병사가 든 배치 그룹 이름들 (2026-12-23 사용자: 어느 그룹 병사인지 표시) — 늘 같은 배열을 넘길 것(memo) */
  groups?: readonly string[]
}) {
  const { u } = props
  const look = unitLook(props.cfg, u)
  const ab = abilityText(u)
  const cls = `${u.ability ? 'has-ab' : ''} ${props.selected ? 'sel' : ''} ${props.placed ? 'placed' : ''} ${look.special === 'trainee' ? 'trainee-row' : ''} ${props.dim ? 'dimmed' : ''}`
  // 출전(판에 배치됨) = 얼굴 오른쪽 위에 겹친 초록 ✓ (2026-11-28, "출전" 글자 꼬리표 대신 — 줄 자리를 안 차지함)
  // 특수능력 있는 캐릭: 얼굴 왼쪽 아래 반짝이 표시 (2026-11-29)
  const abMark = u.ability && (
    <b className="ab-mark" aria-label="특수능력 있음">
      <Icon name="sparkle" size={11} />
    </b>
  )
  const placedMark = props.placed && (
    <b className="placed-mark" title="출전" aria-label="출전">
      ✓
    </b>
  )
  const name = (
    <div className="unit-name">
      <b className={`tier-pill t${look.tier} ${look.special ?? ''}`}>{look.title}</b>
      <CommanderLevelBadge u={u} />
      {props.note && <span className="tag note">{props.note}</span>}
      {props.groups?.map((g) => (
        <span key={g} className="tag grp" title={`그룹: ${g}`}>
          {g}
        </span>
      ))}
    </div>
  )
  const tags = statTags(props.cfg, u, props.plus ?? 0, props.mulBp ?? 10_000)
  const stats = (
    // measureKey: 꼬리표 글자가 바뀔 때만 폭을 다시 잼
    <StatTagRow measureKey={tags.map((t) => `${t.value}${t.up ? '^' : t.down ? 'v' : ''}`).join('|')}>
      {tags.map((t) => (
        <span key={t.label} className={`${t.up ? 'up' : ''} ${t.max ? 'max' : ''}`} title={t.max ? '최고값' : undefined}>
          {t.label} <b>{fmtCompact(t.value)}</b>
          {t.up ? '▲' : t.down ? '▼' : ''}
        </span>
      ))}
    </StatTagRow>
  )
  const hasTwo = !!(u.ability && u.ability2)
  const abBox = (ab || u.ability2) && (
    // 2026-11-28: "특수능력: 이름" 은 상자 밖, 설명만 상자(p).
    // 2026-12-01 사용자: 목록에선 상자 안 스크롤 없이 전부 펼침 — 목록을 내리다 상자에 걸려 멈추는 게 싫음. 스크롤 상자(AbBox)는 캐릭 창·변경 결과 창에서만
    <>
      {ab && u.ability && (
        <div className="ab2" title={ab.desc}>
          <b className="ab2-title">
            {hasTwo ? '특수능력 1' : '특수능력'}: <span>{ab.name}</span>
          </b>
          {/* 목록에서도 후보 전부 + 뽑힌 값 강조 (2026-12-01 사용자) */}
          <p className="ab2-box">
            <AbilityRolls ability={u.ability} />
          </p>
        </div>
      )}
      {u.ability2 && (
        <div className="ab2">
          <b className="ab2-title">
            특수능력 2: <span>{ABILITY_NAMES[u.ability2.kind]}</span>
          </b>
          <p className="ab2-box">
            <AbilityRolls ability={u.ability2} />
          </p>
        </div>
      )}
    </>
  )
  if (props.stacked)
    return (
      <li data-unit-id={u.id} className={`stacked ${cls}`} onClick={props.onPick ? () => props.onPick!(u) : props.onClick}>
        <div className="row-top">
          <span className="face-wrap">
            <UnitFace body={look.body} tool={look.tool} rainbow={look.tier === 6} />
            {placedMark}
            {abMark}
          </span>
          {name}
          {props.children && <span className="row-actions">{props.children}</span>}
        </div>
        {stats}
        {props.footer}
        {abBox}
      </li>
    )
  return (
    // 2026-11-29 막사 목록: 위 = 얼굴 | 이름 · 능력치 / 아래(줄 폭 전체) = 특수능력
    <li data-unit-id={u.id} className={`split ${cls}`} onClick={props.onPick ? () => props.onPick!(u) : props.onClick}>
      <div className="row-top">
        <span className="face-wrap">
          <UnitFace body={look.body} tool={look.tool} rainbow={look.tier === 6} />
          {placedMark}
          {abMark}
        </span>
        <div className="info">
          {name}
          {stats}
        </div>
        {props.children}
      </div>
      {abBox}
    </li>
  )
})


/**
 * 특수능력 설명 상자 (2026-11-29):
 * - 줄이 3줄 이하면 내용 높이 그대로 (스크롤 없음 → 화면 전체 스크롤이 상자에 안 걸림)
 * - 4줄 이상이면 실제 줄 위치를 재서 "3줄 + 4번째 줄 절반" 까지만 보이게 → 아래 더 있음을 알 수 있음. 그때만 상자 안 스크롤
 * - 줄마다 글자 크기가 달라도(설명·보충) 실제 줄 높이로 계산. 화면 폭이 바뀌면 다시 잼
 */
/**
 * measureKey (2026-11-29): 내용이 바뀌었는지 알려 주는 글자. 이게 바뀔 때만 다시 잼.
 * 예전엔 children 을 기준으로 삼았는데, children 은 화면을 다시 그릴 때마다 새 객체라 **매번** 다시 쟀음
 * (줄마다 레이아웃을 강제로 재는 일 + ResizeObserver 새로 만들기 → 목록 100줄이면 다시 그릴 때마다 수백 번)
 */
export function AbBox({ children, measureKey }: { children: ReactNode; measureKey: string }) {
  const ref = useRef<HTMLParagraphElement>(null)
  const [maxH, setMaxH] = useState<number | null>(null)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const measure = () => {
      const box = el.getBoundingClientRect()
      const range = document.createRange()
      range.selectNodeContents(el)
      // 줄 = 같은 높이(top)에 있는 글자 조각들. 위에서부터 줄마다 [top, bottom]
      const lines: { top: number; bottom: number }[] = []
      for (const r of Array.from(range.getClientRects())) {
        if (r.width < 1 || r.height < 1) continue
        const top = r.top + el.scrollTop
        const hit = lines.find((l) => Math.abs(l.top - top) < r.height / 2)
        if (hit) hit.bottom = Math.max(hit.bottom, top + r.height)
        else lines.push({ top, bottom: top + r.height })
      }
      lines.sort((a, b) => a.top - b.top)
      const l4 = lines[3]
      const next = l4 ? Math.round(l4.top + (l4.bottom - l4.top) / 2 - box.top) : null
      setMaxH((cur) => (cur === next ? cur : next))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el.parentElement ?? el)
    return () => ro.disconnect()
  }, [measureKey])
  return (
    <p ref={ref} className={`ab2-box ${maxH != null ? 'scrolls' : ''}`} style={{ maxHeight: maxH != null ? maxH : 'none' }}>
      {children}
    </p>
  )
}

/** 화면(위아래 여유 600px) 근처에 처음 들어올 때 한 번 fn 실행. 관찰자는 하나를 같이 씀 (2026-12-03) */
const nearFns = new Map<Element, () => void>()
let nearIo: IntersectionObserver | null = null
function whenNear(el: Element, fn: () => void): () => void {
  if (typeof IntersectionObserver === 'undefined') {
    fn()
    return () => {}
  }
  nearIo ??= new IntersectionObserver(
    (es) => {
      for (const e of es) {
        if (!e.isIntersecting) continue
        const f = nearFns.get(e.target)
        nearFns.delete(e.target)
        nearIo!.unobserve(e.target)
        f?.()
      }
    },
    { rootMargin: '600px 0px' },
  )
  nearFns.set(el, fn)
  nearIo.observe(el)
  return () => {
    if (nearFns.delete(el)) nearIo?.unobserve(el)
  }
}

/**
 * 능력치 꼬리표 줄 (2026-11-29, 12-01 5개): 한 줄에 들어가면 5×1, 안 들어가면 3 + 2 (4+1 로 어정쩡하게 꺾이지 않게).
 * 꼬리표 폭 합 + 간격을 줄 폭과 비교해서 정함, 폭이 바뀌면 다시 잼
 */
function StatTagRow({ children, measureKey }: { children: ReactNode; measureKey: string }) {
  const ref = useRef<HTMLDivElement>(null)
  const [two, setTwo] = useState(false)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    let alive = true
    const measure = () => {
      if (!alive) return
      const kids = Array.from(el.children) as HTMLElement[]
      const gap = parseFloat(getComputedStyle(el).columnGap) || 0
      const need = kids.reduce((w, k) => w + k.getBoundingClientRect().width, 0) + gap * (kids.length - 1)
      const next = need > el.clientWidth + 0.5
      setTwo((cur) => (cur === next ? cur : next))
    }
    // 2026-12-03 성능: 화면 근처에 온 줄만 잼. 예전엔 막사를 열 때 100~200줄을 전부 재느라
    // content-visibility 로 건너뛰던 화면 밖 줄까지 레이아웃을 강제로 계산 → 휴대폰에서 1초 넘게 멈춤
    let ro: ResizeObserver | null = null
    const start = () => {
      measure()
      // 줄 폭뿐 아니라 꼬리표 각각의 폭도 지켜봄: 글꼴(Pretendard)이 늦게 받아지면 처음엔 넓은 대체 글꼴로 재서
      // 2×2 로 굳어 버리던 것 (2026-11-29, 같은 자릿수인데 어떤 병사만 2줄)
      ro = new ResizeObserver(measure)
      ro.observe(el)
      for (const k of Array.from(el.children)) ro.observe(k)
      document.fonts?.addEventListener?.('loadingdone', measure)
      void document.fonts?.ready.then(measure)
    }
    const stopNear = whenNear(el, start)
    return () => {
      alive = false
      stopNear()
      ro?.disconnect()
      document.fonts?.removeEventListener?.('loadingdone', measure)
    }
  }, [measureKey])
  return (
    <div ref={ref} className={`stat-tags ${two ? 'two' : ''}`}>
      {children}
    </div>
  )
}
