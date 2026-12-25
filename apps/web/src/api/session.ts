import type { Account } from '@def/defense'
import { authToken, SERVER_KEY, SERVER_URL } from './auth.ts'
import { createServerApi, ServerError, type ServerAccount, type ServerApi, type ServerOptions, type ServerSettings } from './serverApi.ts'

/** 로그인해서 노는 동안 화면이 쓰는 것 */
export interface GameSession {
  server: ServerApi
  account: ServerAccount
  /** 최신 계정을 다시 받았을 때 (다른 기기에서 바뀜 등) */
  onAccount: (fn: ((a: Account) => void) | null) => void
  /** 다른 기기와 합친 배치를 화면에 돌려줄 때 */
  onSettings: (fn: ((s: ServerSettings) => void) | null) => void
  /** 배치가 바뀔 때마다 부름 — 잠깐 모았다가 한 번에 보냄 */
  settingsChanged: (s: ServerSettings) => void
  /** 모아 둔 배치를 바로 보냄 (로그아웃 전 등) */
  flush: () => Promise<void>
}

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** 다른 기기 것 위에 이 기기에서 바꾼 맵만 얹음 */
export function mergeSettings(base: ServerSettings, mine: ServerSettings, theirs: ServerSettings): ServerSettings {
  const maps = { ...theirs.placementsByMap }
  for (const id of new Set([...Object.keys(base.placementsByMap), ...Object.keys(mine.placementsByMap)])) {
    const m = mine.placementsByMap[id]
    if (same(m, base.placementsByMap[id])) continue
    if (m) maps[id] = m
    else delete maps[id]
  }
  return { placementsByMap: maps, placementGroups: same(mine.placementGroups, base.placementGroups) ? theirs.placementGroups : mine.placementGroups }
}
export const settingsOf = (s: Partial<ServerSettings> | null | undefined): ServerSettings => ({ placementsByMap: s?.placementsByMap ?? {}, placementGroups: s?.placementGroups ?? [] })

export const newServer = (token: () => Promise<string | null> = authToken, more: Pick<ServerOptions, 'onRefresh' | 'onStop'> = {}) => createServerApi({ url: SERVER_URL, publishableKey: SERVER_KEY, token, ...more })

/** 놀던 중 로그인이 풀림 · 계정이 바뀜 · 정지됨 → 화면을 멈출 곳 (Root 가 정함) */
let stopFn: ((e: ServerError) => void) | null = null

/** 게임 계정을 불러와 놀 준비. 게임 계정이 아직 없으면 null (새로 만들지 물어봄) */
export async function openSession(onStop?: (e: ServerError) => void): Promise<GameSession | null> {
  let accountFn: ((a: Account) => void) | null = null
  let settingsFn: ((s: ServerSettings) => void) | null = null
  if (onStop) stopFn = onStop
  const server = newServer(authToken, { onRefresh: (a) => accountFn?.(a.data), onStop: (e) => {
      if (!accountFn || !stopFn) return false
      stopFn(e)
      return true
    } })
  const { account } = await server.call<{ account: ServerAccount | null }>('enter')
  if (!account) return null
  if (account.ban) throw new ServerError('BANNED', '이용이 정지된 계정이에요.', account.ban)
  server.adopt(account)

  /** 서버에 마지막으로 저장된 배치 */
  let base = settingsOf(account.settings)
  let want: ServerSettings | null = null
  let timer = 0
  let sending: Promise<void> = Promise.resolve()
  const send = async () => {
    window.clearTimeout(timer)
    for (let i = 0; want && i < 3; i++) {
      const mine = want
      if (same(mine, base)) {
        want = null
        return
      }
      try {
        await server.saveSettings(mine)
        base = mine
        if (want === mine) want = null
      } catch (e) {
        if (!(e instanceof ServerError) || e.code !== 'STALE') return // 인터넷 끊김 등: 다음에 바뀔 때 · 화면을 떠날 때 다시
        const theirs = settingsOf(server.current()?.settings)
        const merged = mergeSettings(base, want ?? mine, theirs)
        base = theirs
        want = merged
        settingsFn?.(merged)
      }
    }
  }
  const flush = () => (sending = sending.then(send, send))
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && want) void flush()
  })
  return {
    server,
    account,
    onAccount: (fn) => {
      accountFn = fn
    },
    onSettings: (fn) => {
      settingsFn = fn
    },
    settingsChanged: (s) => {
      if (same(s, want ?? base)) return
      want = s
      window.clearTimeout(timer)
      timer = window.setTimeout(() => void flush(), 1500)
    },
    flush,
  }
}
