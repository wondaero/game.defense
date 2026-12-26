import { restoreAccount, type Account } from '@def/defense'

/**
 * 옛 주소(vercel.app) → 새 주소로 기기 기록 옮기기 (2026-12-26 사용자).
 * 기록(localStorage)은 주소마다 따로라, 옛 주소에서 새 주소를 열 때 주소의 # 뒤에 담아 보냄 (# 뒤는 서버로 안 감).
 * 옛 주소에서는 로그인도 안 되므로(로그인하면 새 주소로 감) 로그인 대신 이걸 보여 줌
 */
const env = import.meta.env as Record<string, string | undefined>
export const NEW_HOME = env.VITE_NEW_HOME ?? 'https://defenslime.wondaero.app'
export const OLD_ADDRESS = location.hostname.endsWith('.vercel.app')

const ACCOUNT = 'defense.account.v1'
const SAVE = 'defense.save.v1'
const SENT = 'defense.moved.v1'
const MARK = '#move='
const INSTALL = '#install'
const WANT = 'defense.install.v1'
/** 크롬 주소 한도(2MB)보다 넉넉히 작게 */
const MAX_URL = 1_500_000

export interface Moved {
  account: string
  save: string | null
}
export interface MoveSummary {
  best: number
  stars: number
  gold: number
  tickets: number
  units: number
  structures: number
  topCommanderLevel: number
}

const parse = (raw: string | null): Partial<Account> | null => {
  try {
    const a = raw ? (JSON.parse(raw) as Partial<Account>) : null
    return a && Array.isArray(a.units) && typeof a.tickets === 'object' ? a : null
  } catch {
    return null
  }
}
/** 논 기록이면 요약, 없거나 못 읽으면 null */
export function summaryOf(raw: string | null): MoveSummary | null {
  const p = parse(raw)
  if (!p) return null
  try {
    const a = restoreAccount(p)
    if (!a.best && !a.units.length) return null
    const sum = (o: object) => Object.values(o).reduce((n: number, v) => n + (Number(v) || 0), 0)
    return {
      best: a.best,
      stars: sum(a.stars),
      gold: a.gold ?? 0,
      tickets: sum(a.tickets),
      units: a.units.length,
      structures: a.structures?.length ?? 0,
      topCommanderLevel: a.units.reduce((n, u) => (u.rank === 'legend' ? Math.max(n, u.commanderLevel ?? 1) : n), 0),
    }
  } catch {
    return null
  }
}
/** 기록 한 줄: 총사령관이 있으면 가장 높은 레벨도 (2026-12-26 사용자) */
export const recordLine = (s: MoveSummary) => [`${s.best}탄`, `병사 ${s.units}명`, s.topCommanderLevel ? `총사령관 Lv.${s.topCommanderLevel}` : '', `골드 ${s.gold.toLocaleString()}`].filter(Boolean).join(' · ')
export const hereSummary = () => summaryOf(localStorage.getItem(ACCOUNT))
export const alreadySent = () => !!localStorage.getItem(SENT)

const through = async (bytes: Uint8Array<ArrayBuffer>, t: CompressionStream | DecompressionStream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(t)).arrayBuffer())
const toText = (b: Uint8Array) => {
  let s = ''
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192))
  return btoa(s).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}
const fromText = (s: string) => Uint8Array.from(atob(s.replaceAll('-', '+').replaceAll('_', '/')), (c) => c.charCodeAt(0))

/** 옛 주소: 기록을 담아 새 주소를 엶. 이 기기의 기록은 그대로 둠 */
export async function sendToNewHome() {
  const data: Moved = { account: localStorage.getItem(ACCOUNT) ?? '', save: localStorage.getItem(SAVE) }
  const raw = new TextEncoder().encode(JSON.stringify(data))
  // 압축을 못 하는 오래된 브라우저는 그대로 담음
  const zip = typeof CompressionStream !== 'undefined'
  const url = `${NEW_HOME}/${MARK}${zip ? 'z' : 'p'}${toText(zip ? await through(raw, new CompressionStream('gzip')) : raw)}`
  if (url.length > MAX_URL) throw new Error('기록이 너무 커서 옮기지 못했어요. 알려 주시면 도와드릴게요.')
  localStorage.setItem(SENT, new Date().toISOString())
  location.assign(url)
}

/** 옛 주소: 기록 없이 새 앱 받는 화면만 엶 */
export const openNewHome = () => location.assign(`${NEW_HOME}/${INSTALL}`)

/**
 * 새 주소: 새 앱을 깔라는 안내를 보여 줄지. 로그인하러 다녀와도 이어지게 저장해 둠.
 * fromOld = 옛 앱 안에서 열린 화면 (이때는 "앱으로 열림"처럼 보여도 새 앱이 아님)
 */
export const installWanted = () => {
  if (!localStorage.getItem(WANT)) return false
  if (sessionStorage.getItem(WANT) || !matchMedia('(display-mode: standalone)').matches) return true
  installDone() // 새 앱으로 열었음
  return false
}
export const installDone = () => localStorage.removeItem(WANT)
const wantInstall = () => {
  localStorage.setItem(WANT, '1')
  sessionStorage.setItem(WANT, '1')
}

/** 새 주소: 들어온 기록 꺼내기 (주소에서는 바로 지움). 처음 한 번만 부름 */
export function takeMoved(): Promise<Moved | null> | null {
  if (OLD_ADDRESS) return null
  if (location.hash === INSTALL) {
    wantInstall()
    history.replaceState(history.state, '', location.pathname + location.search)
  }
  if (!location.hash.startsWith(MARK)) return null
  wantInstall()
  const body = location.hash.slice(MARK.length)
  history.replaceState(history.state, '', location.pathname + location.search)
  return (async () => {
    try {
      const bytes = fromText(body.slice(1))
      const m = JSON.parse(new TextDecoder().decode(body[0] === 'z' ? await through(bytes, new DecompressionStream('gzip')) : bytes)) as Moved
      return typeof m.account === 'string' && (m.save === null || typeof m.save === 'string') && summaryOf(m.account) ? m : null
    } catch {
      return null
    }
  })()
}
/** 새 주소: 받은 기록 저장. 있던 기록은 이름만 바꿔 둠 */
export function keepMoved(m: Moved) {
  for (const [k, v] of [[ACCOUNT, m.account], [SAVE, m.save]] as const) {
    const old = localStorage.getItem(k)
    if (old) localStorage.setItem(`${k}.before`, old)
    if (v) localStorage.setItem(k, v)
    else localStorage.removeItem(k)
  }
}
