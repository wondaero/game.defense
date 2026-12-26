import type { Account, BarracksOutcome, Placements, StageJudgement } from '@def/defense'
import { ApiError, type GameApi } from './api.ts'
import { ENGINE_ID } from './engineId.ts'

/**
 * 서버 계정 창구 (2026-12-25). 로그인하면 localApi 대신 이걸 씀 (session.ts).
 * 서버 쪽: supabase/functions/game/index.ts · 설명: docs/server-plan.md 5번
 */
export interface ServerSettings {
  placementsByMap: Record<string, Placements>
  placementGroups: { id: string; name: string; members: string[] }[]
}
export interface ServerAccount {
  id: string
  uid: number
  nickname: string | null
  data: Account
  settings: ServerSettings | null
  version: number
  settingsVersion: number
  localImported: boolean
  methods: { provider: 'id' | 'google' | 'kakao'; gameId: string | null }[]
  full: boolean
  admin: boolean
  /** 이용 정지 (until null = 기한 없음) */
  ban: { until: string | null; reason: string | null } | null
}
/** 서버가 거절한 까닭. code 예: LOGIN(다시 로그인) · UPDATE(새 버전) · STALE(다른 기기가 먼저 바꿈) · ACCOUNT_CHANGED · OFFLINE */
export class ServerError extends ApiError {
  constructor(readonly code: string, message: string, readonly ban?: ServerAccount['ban']) {
    super(message)
  }
}
export interface ServerOptions {
  /** https://….supabase.co */
  url: string
  /** 공개용 키 (sb_publishable_…). 비밀 키는 절대 넣지 말 것 */
  publishableKey: string
  /** 지금 로그인 토큰 (없으면 null) */
  token: () => Promise<string | null>
  /** 다른 기기에서 바뀐 최신 계정을 받았을 때 → 화면을 이걸로 바꿈 */
  onRefresh?: (account: ServerAccount) => void
  /** 더 놀 수 없는 거절 (로그인 풀림 · 계정 바뀜 · 정지). true = 화면을 멈췄으니 부른 쪽엔 답을 안 줌 (같은 안내가 두 번 안 뜨게) */
  onStop?: (e: ServerError) => boolean
  /** 다시 보내기 사이 기다리는 시간(ms) — 시험용 */
  retryMs?: number
}
type Reply = Record<string, unknown>

export function createServerApi(o: ServerOptions) {
  let me: ServerAccount | null = null
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

  /** 요청 하나. 인터넷이 끊기거나 서버 오류면 3번까지 다시 (서버가 같은 요청을 두 번 처리하지 않게 돼 있어서 안전) */
  async function call<T extends Reply>(action: string, body: Reply = {}): Promise<T> {
    const token = await o.token()
    for (let i = 0; ; i++) {
      let r: Reply | null = null
      try {
        const res = await fetch(`${o.url}/functions/v1/game`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', apikey: o.publishableKey, ...(token ? { Authorization: `Bearer ${token}` } : {}) },
          body: JSON.stringify({ ...body, action }),
        })
        r = (await res.json()) as Reply
      } catch {
        /* 인터넷 끊김 → 아래에서 다시 */
      }
      if (r?.ok === true) return r as T
      if (r && typeof r.code === 'string' && r.code !== 'SERVER' && typeof r.error === 'string') {
        if (r.account) {
          me = r.account as unknown as ServerAccount
          o.onRefresh?.(me)
        }
        const e = new ServerError(r.code, r.error, r.ban as ServerAccount['ban'])
        if (['LOGIN', 'NO_ACCOUNT', 'ACCOUNT_CHANGED', 'BANNED'].includes(e.code) && o.onStop?.(e)) return new Promise<never>(() => {})
        throw e
      }
      if (i >= 2) throw new ServerError('OFFLINE', '서버에 연결하지 못했어요. 인터넷을 확인하고 다시 해 주세요.')
      await wait((o.retryMs ?? 1000) * (i + 1))
    }
  }
  const mine = () => {
    if (!me) throw new ServerError('NO_ACCOUNT', '게임 계정이 없어요.')
    return me
  }

  /** 계정을 바꾸는 요청은 한 줄로 세움: 앞 요청의 version 을 받은 뒤 다음을 보내야 서로 어긋나지 않음 */
  let last: Promise<unknown> = Promise.resolve()
  const inTurn = <T>(fn: () => Promise<T>): Promise<T> => {
    const p = last.then(fn, fn)
    last = p.catch(() => {})
    return p
  }
  const take = (r: { data: Account; version: number }) => {
    me = { ...mine(), data: r.data, version: r.version }
    return r.data
  }

  const api: GameApi = {
    loadAccount: () =>
      inTurn(async () => {
        const r = await call<{ account: ServerAccount | null }>('enter')
        me = r.account
        return mine().data
      }),
    barracks: (request) =>
      inTurn(async () => {
        const r = await call<{ data: Account; version: number; outcome: BarracksOutcome }>('barracks', { accountId: mine().id, version: mine().version, request })
        return { account: take(r), outcome: r.outcome }
      }),
    startStage: (stageNo, mode = 'manual') => inTurn(() => call<{ runId: string; seed: number }>('startStage', { accountId: mine().id, stageNo, mode, engine: ENGINE_ID })),
    // finishedAt 은 안 보냄: 끝난 시각은 서버 시계로
    finishStage: ({ runId, placements }) =>
      inTurn(async () => {
        const r = await call<{ data: Account; version: number; result: StageJudgement }>('finishStage', { accountId: mine().id, runId, placements })
        return { account: take(r), result: r.result }
      }),
  }
  return {
    ...api,
    /** 지금 계정 (닉네임 · 고유번호 · 연결된 로그인 등) */
    current: () => me,
    /** 가입 · 닉네임 · 연동처럼 계정 정보를 새로 받았을 때 */
    adopt: (a: ServerAccount) => {
      me = a
    },
    /** 맵별 배치 · 배치 그룹 저장. 다른 기기가 먼저 바꿨으면 STALE + 최신 기록(onRefresh) */
    saveSettings: (settings: ServerSettings) =>
      inTurn(async () => {
        const r = await call<{ settingsVersion: number }>('saveSettings', { accountId: mine().id, settingsVersion: mine().settingsVersion, settings })
        me = { ...mine(), settings, settingsVersion: r.settingsVersion }
      }),
    /** 친구 초대 선물 받기. 상자면 outcome 에 결과 */
    inviteClaim: (kind: 'gift' | 'box') =>
      inTurn(async () => {
        const r = await call<{ data: Account; version: number; outcome: BarracksOutcome | null }>('inviteClaim', { accountId: mine().id, version: mine().version, kind })
        return { account: take(r), outcome: r.outcome }
      }),
    /** 가입 · 연동 · 통합 · 탈퇴 등 나머지 요청 (로그인 화면이 씀) */
    call,
  }
}
export type ServerApi = ReturnType<typeof createServerApi>
