import { useEffect, useState } from 'react'
import { ABILITY_NAMES, unitAbilities, type DefenseConfig, type UnitInstance } from '@def/defense'
import type { GameSession } from './api/session.ts'
import { useBackClose } from './backClose.ts'
import { UnitDetail } from './Barracks.tsx'
import { stageName, unitLook } from './format.ts'
import { Icon } from './Icon.tsx'
import { CommanderLevelBadge, UnitFace } from './UnitList.tsx'

/** 랭킹 (2026-12-26 사용자): 총사령관 레벨 · 스테이지. 순위는 서버가 정함 (srv_ranking), 규칙은 design.md "랭킹" */
type By = 'level' | 'stage'
interface Row {
  rank: number
  nickname: string | null
  level: number
  best: number
  stars: number
  /** 스테이지 순위: 그 판에 출전한 병사 수 */
  count: number | null
  unit: UnitInstance | null
  me: boolean
}
interface Reply extends Record<string, unknown> {
  list: Row[]
  me: { nickname: string | null; level: number | null; best: number | null; joined: boolean; rank: number | null } | null
}
const TABS: readonly [By, string][] = [
  ['level', '총사령관 레벨'],
  ['stage', '스테이지'],
]

export function Ranking({ cfg, session, onInvite }: { cfg: DefenseConfig; session: GameSession | null; onInvite: () => void }) {
  const [by, setBy] = useState<By>('level')
  const [got, setGot] = useState<Partial<Record<By, Reply>>>({})
  const [error, setError] = useState('')
  const [tries, setTries] = useState(0)
  const [open, setOpen] = useState<Row | null>(null)
  useBackClose(!!open, () => setOpen(null))
  const data = got[by]
  useEffect(() => {
    if (data) return
    let gone = false
    setError('')
    void (async () => {
      try {
        const server = session?.server ?? (await import('./api/session.ts')).newServer(async () => null)
        const r = await server.call<Reply>('ranking', { by })
        if (!gone) setGot((g) => ({ ...g, [by]: r }))
      } catch (e) {
        if (!gone) setError(e instanceof Error ? e.message : String(e))
      }
    })()
    return () => {
      gone = true
    }
  }, [by, data, session, tries])

  const me = data?.me
  const mine = !data
    ? ''
    : !me
      ? '카카오나 구글로 로그인하면 랭킹에 참여할 수 있어요.'
      : !me.joined
        ? '[내 계정]에서 카카오나 구글을 연동하면 랭킹에 참여할 수 있어요.'
        : me.rank
          ? ''
          : by === 'level'
            ? '총사령관을 만들면 순위가 나와요.'
            : '스테이지를 한 번 깨면 순위가 나와요.'
  return (
    <>
      <section className="ranking">
        <button className="rk-invite" onClick={onInvite}>
          <Icon name="gift" /> 친구 초대
        </button>
        <div className="seg rk-tabs">
          {TABS.map(([k, label]) => (
            <button key={k} className={by === k ? 'on' : ''} aria-pressed={by === k} onClick={() => setBy(k)}>
              {label}
            </button>
          ))}
        </div>
        <div className="rk-body">
          {error ? (
            <div className="rk-empty">
              <p>{error}</p>
              <button onClick={() => setTries((n) => n + 1)}>다시 불러오기</button>
            </div>
          ) : !data ? (
            <p className="rk-empty">불러오는 중…</p>
          ) : data.list.length === 0 ? (
            <p className="rk-empty">{by === 'stage' ? '아직 순위가 없어요. 스테이지를 깨면 나와요.' : '아직 순위가 없어요.'}</p>
          ) : (
            <ol className="rk-list">
              {data.list.map((r, i) => (
                <li key={i}>
                  <button className={r.me ? 'me' : ''} onClick={() => setOpen(r)}>
                    <b className={`rk-no n${r.rank}`}>{r.rank}</b>
                    <Face cfg={cfg} u={r.unit} />
                    <span className="rk-name">
                      <b>{r.nickname ?? '이름 없음'}</b>
                      <small>{r.unit && lineOf(cfg, r.unit, r.count)}</small>
                    </span>
                    <span className="rk-score">
                      {r.unit && <CommanderLevelBadge u={r.unit} />}
                      <small>{r.best ? stageName(r.best) : '-'}</small>
                    </span>
                  </button>
                </li>
              ))}
            </ol>
          )}
        </div>
        {data && !error && (
          <p className="rk-mine">
            {mine || (
              <>
                내 순위 <b>{me!.rank}위</b> · {by === 'level' ? `Lv.${me!.level}` : stageName(me!.best!)}
              </>
            )}
          </p>
        )}
      </section>
      {open && (
        <div className="modal-back sheet" onClick={() => setOpen(null)}>
          <div className="modal sheet ranking-detail" role="dialog" aria-label="병사 자세히" onClick={(e) => e.stopPropagation()}>
            <h3>{open.nickname ?? '이름 없음'}</h3>
            <button className="sheet-close" aria-label="닫기" onClick={() => setOpen(null)}>
              <Icon name="close" />
            </button>
            <p className="rk-sum">
              {open.count ? (
                `${stageName(open.best)}을 총 ${open.count}명으로 깼어요. 그중 가장 좋은 병사예요.`
              ) : (
                <>
                  최고 {open.best ? stageName(open.best) : '-'} · <Icon name="star" /> {open.stars.toLocaleString()}
                </>
              )}
            </p>
            {open.unit ? <UnitDetail u={open.unit} cfg={cfg} look /> : null}
          </div>
        </div>
      )}
    </>
  )
}

/** 줄 아래 작은 글: 인원 · 병사 이름(총사령관은 레벨 배지가 있어 뺌) · 특수능력 */
const lineOf = (cfg: DefenseConfig, u: UnitInstance, count: number | null) =>
  [count ? `총 ${count}명` : '', u.rank === 'legend' ? '' : unitLook(cfg, u).title, unitAbilities(u).map((a) => ABILITY_NAMES[a.kind]).join(' · ') || '특수능력 없음'].filter(Boolean).join(' · ')

function Face({ cfg, u }: { cfg: DefenseConfig; u: UnitInstance | null }) {
  if (!u) return <UnitFace body="unit_t1" tool={null} />
  const look = unitLook(cfg, u)
  return <UnitFace body={look.body} tool={look.tool} />
}
