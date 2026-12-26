// 로그인 화면 시험: 내 컴퓨터의 Supabase + 개발 서버에서 진짜 브라우저로 눌러 봄 (npm run server:test:ui, 준비는 docs/server-plan.md 5번)
// 구글 · 카카오 화면만 흉내 냄: 다녀온 것처럼 돌려보내고, 로그인 결과는 시험 사용자의 진짜 토큰을 줌
const { chromium } = require('playwright')
const { execFileSync, spawn } = require('node:child_process')
const { randomUUID } = require('node:crypto')
const OUT = process.argv[2]
const st = JSON.parse(execFileSync('npx', ['-y', 'supabase', 'status', '-o', 'json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))
const U = st.API_URL
if (!/^http:\/\/(127\.0\.0\.1|localhost)/.test(U)) throw new Error('내 컴퓨터의 Supabase 에서만 시험')
const T = 'http://localhost:5180/'
const PW = 'ui-test-password'
const sql = (q) => execFileSync('psql', [st.DB_URL, '-At', '-v', 'ON_ERROR_STOP=1', '-c', q], { encoding: 'utf8' }).trim()
const post = async (path, body, key) => (await fetch(U + path, { method: 'POST', headers: { apikey: key, ...(key === st.SERVICE_ROLE_KEY ? { Authorization: `Bearer ${key}` } : {}), 'content-type': 'application/json' }, body: JSON.stringify(body) })).json()
const socialUser = async (provider) => {
  const email = `ui-${randomUUID()}@example.com`
  const { id } = await post('/auth/v1/admin/users', { email, password: PW, email_confirm: true }, st.SERVICE_ROLE_KEY)
  sql(`update auth.users set raw_app_meta_data = raw_app_meta_data || '{"provider":"${provider}"}' where id = '${id}'`)
  return email
}
const fails = []
let pass = 0
const check = (name, ok, info) => {
  if (ok) pass++
  else fails.push(name + (info === undefined ? '' : ` → ${JSON.stringify(info).slice(0, 300)}`))
  console.log(`${ok ? '✓' : '✗'} ${name}`)
}
const LOCAL = () => ({ units: Array.from({ length: 12 }, (_, i) => ({ id: `u${i + 1}`, image: 'hero_0001', atk: 40, range: 3, attackSpeed: 5, agility: 10, resist: 0, ability: null })), nextUnitId: 13, tickets: { draw: 9, statNormal: 3, ability: 1 }, best: 7, stars: { 1: 3, 7: 2 }, gold: 4321, perfectBlocks: [], migrateV: 3 })

async function main() {
  const browser = await chromium.launch()
  /** 새 기기 하나 */
  const device = async (as, home = T) => {
    const ctx = await browser.newContext({ viewport: { width: 360, height: 740 } })
    // 옛 주소 흉내: .app 은 https 로만 열려서 개발 서버 답을 대신 줌
    await ctx.route('https://old-test.vercel.app/**', async (r) => {
      const u = new URL(r.request().url())
      const res = await fetch(new URL(u.pathname + u.search, T), { headers: { accept: r.request().headers().accept ?? '*/*' } })
      await r.fulfill({ status: res.status, contentType: res.headers.get('content-type') ?? '', body: Buffer.from(await res.arrayBuffer()) })
    })
    const p = await ctx.newPage()
    p.setDefaultTimeout(9000)
    const d = { ctx, p, as, errs: [], offline: false }
    p.on('pageerror', (e) => d.errs.push(e.message))
    await p.route('**/auth/v1/authorize**', (r) => r.fulfill({ status: 302, headers: { location: `${T}?code=${d.as ? randomUUID() : ''}` } }))
    await p.route('**/auth/v1/token?grant_type=pkce', async (r) => r.fulfill({ json: await post('/auth/v1/token?grant_type=password', { email: d.as, password: PW }, st.PUBLISHABLE_KEY) }))
    await p.route('**/functions/v1/game', (r) => (d.offline ? r.abort() : r.continue()))
    await p.goto(home)
    await p.evaluate(() => localStorage.setItem('defense.sound.v1', JSON.stringify({ bgm: false, sfx: false })))
    await p.waitForSelector('.title-buttons')
    const off = p.locator('text=소리 끄고 하기')
    if (await off.count()) await off.click()
    return d
  }
  const b = (d, text) => d.p.locator(`button:text-is("${text}")`).last()
  /** 처음 로그인한 창에서 시작 (기기 기록이 있으면 버튼 글이 다름) */
  const begin = (d) => d.p.locator('.account-sheet button.primary:has-text("시작")').click()
  const ok = async (d) => {
    await d.p.waitForSelector('.dialog')
    const t = await d.p.innerText('.dialog')
    await d.p.locator('.dialog button').last().click()
    await d.p.waitForTimeout(200)
    return t
  }
  const look = async (d, name) => {
    for (const w of [280, 360]) {
      await d.p.setViewportSize({ width: w, height: 740 })
      await d.p.waitForTimeout(150)
      const bad = await d.p.evaluate(() => {
        const o = document.querySelector('.ranking-detail') ?? (document.querySelector('.ranking') ? document.querySelector('.app') : null) ?? document.querySelector('.account-sheet') ?? document.querySelector('.gate') ?? document.body
        const r = o.getBoundingClientRect()
        return [...(document.documentElement.scrollWidth > innerWidth ? ['페이지'] : []), ...[...o.querySelectorAll('*')].filter((e) => !e.closest('.face, .face-rainbow') && e.getBoundingClientRect().right > r.right + 0.5 || e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).display !== 'inline' && !e.classList.contains('sr') && !e.closest('.face, .face-rainbow, .ud-title')).map((e) => `${e.tagName}.${e.className}`)]
      })
      check(`${name}: ${w}px 안 넘침`, bad.length === 0, bad)
      if (OUT) await d.p.screenshot({ path: `${OUT}/ui-${name}-${w}.png` })
    }
  }
  const local = (d) => d.p.evaluate((a) => { localStorage.setItem('defense.account.v1', JSON.stringify(a)); localStorage.setItem('defense.save.v1', JSON.stringify({ placementsByMap: { 시험맵: { u1: { x: 1, y: 1 } } } })) }, LOCAL())
  const data = (where) => JSON.parse(sql(`select data from app.game_accounts a join app.login_methods m on m.account_id = a.id where ${where}`))
  const byMail = (mail) => `m.auth_user_id = (select id from auth.users where email = '${mail}')`

  const steps = {
    async '기기 기록 → 구글 새 계정'() {
      const d = await device(await socialUser('google'))
      await local(d)
      // 총사령관 둘 중 높은 레벨을 보여 주는지
      await d.p.evaluate(() => {
        const a = JSON.parse(localStorage['defense.account.v1'])
        a.units[0] = { ...a.units[0], rank: 'legend', commanderLevel: 12, ability: { kind: 'stun', chanceBp: 1000, durationMs: 1000 }, ability2: { kind: 'crit', chanceBp: 1000 } }
        a.units[1] = { ...a.units[1], rank: 'legend', commanderLevel: 3 }
        localStorage['defense.account.v1'] = JSON.stringify(a)
      })
      await d.p.reload()
      await b(d, '로그인').click()
      await look(d, 'login')
      await b(d, 'Google 로그인').click()
      await d.p.waitForSelector('text=이 기록으로 시작할까요?')
      check('옮길 기록을 미리 보여 줌', (await d.p.innerText('.account-sheet')).includes('7탄 · 병사 12명 · 총사령관 Lv.12 · 골드 4,321'))
      await look(d, 'fresh')
      await begin(d)
      check('기기 기록이 자동으로 옮겨짐', (await ok(d)).includes('옮겼어요'))
      const s = data(byMail(d.as))
      check('서버에 그대로', s.gold === 4321 && s.best === 7 && s.units.length === 12, s)
      check('기기 원본은 이름만 바꿔 보관', await d.p.evaluate(() => !localStorage['defense.account.v1'] && !!localStorage['defense.account.v1.moved']))
      check('주소에 로그인 흔적 없음', !d.p.url().includes('code='))
      // 줄이 많을 때 모습
      await d.p.route('**/functions/v1/game', async (r) => {
        if (JSON.parse(r.request().postData()).by !== 'level') return r.fallback()
        const res = await r.fetch()
        const j = await res.json()
        const top = j.list.find((x) => x.me)
        j.list = Array.from({ length: 100 }, (_, i) => (i === 3 ? { ...top, rank: 4 } : { ...top, me: false, rank: i + 1, nickname: `산책하는 고슴도치 ${i + 2}`, best: 163, unit: i % 9 === 8 ? null : top.unit }))
        return r.fulfill({ response: res, json: j })
      })
      await b(d, '게임 시작').click()
      await d.p.waitForTimeout(500)
      if (OUT) await d.p.screenshot({ path: `${OUT}/ui-map-360.png` })
      await d.p.locator('nav button:has-text("랭킹")').click()
      await d.p.waitForSelector('.rk-list')
      const row = await d.p.innerText('.rk-list button.me')
      check('랭킹에 내 줄', row.includes('Lv.12') && row.includes('7탄') && (await d.p.innerText('.rk-mine')).includes('내 순위'), row)
      await look(d, 'ranking')
      await d.p.locator('.rk-list button.me').click()
      const detail = await d.p.innerText('.ranking-detail')
      check('누르면 총사령관 자세히', ['공격력', '특수능력 1', '특수능력 2'].every((x) => detail.includes(x)), detail)
      await look(d, 'ranking-detail')
      await d.p.goBack()
      check('뒤로 가기는 자세히만 닫음', (await d.p.locator('.ranking-detail').count()) === 0 && (await d.p.locator('.ranking').count()) === 1)
      await d.p.locator('.rk-tabs button').last().click()
      await d.p.waitForSelector('.rk-mine:has-text("한 번 깨면")')
      check('한 판도 안 깨면 스테이지 순위 없음', (await d.p.locator('.rk-list button.me').count()) === 0)
      await d.p.locator('nav button:has-text("상점")').click()
      check('상점에 서버 골드', (await d.p.innerText('body')).includes('4,321'))
      await d.p.locator('.shop-row').filter({ hasText: '장 보유' }).locator('.buy:enabled').first().click()
      await d.p.waitForTimeout(800)
      check('사면 서버 골드가 줄어듦', data(byMail(d.as)).gold < 4321)
      await d.p.reload()
      await d.p.waitForSelector('.title-buttons')
      check('다시 켜도 로그인 유지', (await b(d, '내 계정').count()) === 1)
      const e = await device(d.as)
      await b(e, '로그인').click()
      await b(e, 'Google 로그인').click()
      await b(e, '내 계정').waitFor()
      check('다른 기기에서 이어하기', true)
      // 두 기기가 번갈아 씀
      await b(e, '게임 시작').click()
      await e.p.locator('nav button:has-text("상점")').click()
      const before = data(byMail(d.as)).gold
      sql(`update app.game_accounts set data = jsonb_set(data, '{gold}', '9000'), version = version + 1 where id = (select account_id from app.login_methods m where ${byMail(d.as)})`)
      await e.p.locator('.shop-row').filter({ hasText: '장 보유' }).locator('.buy:enabled').first().click()
      const said = await ok(e)
      check('다른 기기가 먼저 바꾸면 알려 주고 최신으로', said.includes('다른 기기') && (await e.p.innerText('body')).includes('9,000'), [said, before])
      return [d, e]
    },
    async '처음 안내'() {
      const d = await device(null)
      const at = async (text, name) => {
        await d.p.waitForSelector(`.coach-say:has-text("${text}")`)
        const w = await d.p.evaluate(() => { const r = document.querySelector('.coach-tip').getBoundingClientRect(); const k = document.querySelector('.coach-ring').getBoundingClientRect(); return [r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight, k.left + k.width / 2, k.top + k.height / 2] })
        check(`안내 "${text}" 화면 안`, w[0], w)
        if (OUT) await d.p.screenshot({ path: `${OUT}/ui-coach-${name}.png` })
        // 가리킨 자리를 실제로 누름
        await d.p.mouse.click(w[1], w[2])
      }
      await d.p.setViewportSize({ width: 280, height: 653 })
      await b(d, '게임 시작').click()
      // 병사 없이 1탄에 들어가도 막사로 데려감
      await d.p.locator('.stage-map .node').filter({ hasText: /^1$/ }).first().click()
      await at('막사에서 먼저 뽑아요', '1-prepare-empty')
      await at('티켓이 5장', '2-draw')
      await at('남은 티켓도', '3-drawall')
      await d.p.locator('.modal button.primary').last().click()
      // 껐다 켜도 맞는 곳
      await d.p.reload()
      await b(d, '게임 시작').click()
      await at('1탄을 눌러요', '4-stage')
      await at('알맞은 자리', '5-auto')
      await at('알아서', '6-autook')
      await at('준비 끝', '7-start')
      await d.p.waitForTimeout(1500)
      check('싸우는 동안엔 안 나옴', (await d.p.locator('.coach').count()) === 0)
      await d.ctx.close()
      const e = await device(null)
      await b(e, '게임 시작').click()
      await e.p.waitForSelector('.coach-say:has-text("먼저 병사를 뽑아요")')
      if (OUT) await e.p.screenshot({ path: `${OUT}/ui-coach-0-map.png` })
      await b(e, '안내 그만 보기').click()
      await e.p.reload()
      await b(e, '게임 시작').click()
      await e.p.waitForTimeout(800)
      check('그만 보기', (await e.p.locator('.coach').count()) === 0)
      await e.p.evaluate((a) => { localStorage.clear(); localStorage.setItem('defense.sound.v1', JSON.stringify({ bgm: false, sfx: false })); localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, best: 477, gift40: true, gift100: true, barracksExpanded: true })) }, LOCAL())
      await e.p.reload()
      await b(e, '게임 시작').click()
      await e.p.locator('nav button:has-text("막사")').click()
      await e.p.waitForTimeout(800)
      check('오래 한 사람에겐 안 나옴', (await e.p.locator('.coach').count()) === 0)
      await e.p.evaluate((a) => localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, tickets: { ...a.tickets, rainbow: 1 } })), LOCAL())
      await e.p.reload()
      await b(e, '게임 시작').click()
      await e.p.locator('nav button:has-text("막사")').click()
      await e.p.waitForSelector('.coach-say:has-text("무지개 병사를 뽑을 수")')
      if (OUT) await e.p.screenshot({ path: `${OUT}/ui-coach-8-rainbow.png` })
      await b(e, '알겠어요').click()
      await e.p.waitForTimeout(500)
      check('한 번만 나오는 안내', (await e.p.locator('.coach').count()) === 0)
      return [e]
    },
    async '친구 초대'() {
      const mail = async () => {
        const m = await socialUser('custom:kakao')
        sql(`update auth.identities set provider = 'custom:kakao', provider_id = '${randomUUID()}' where user_id = (select id from auth.users where email = '${m}')`)
        return m
      }
      const a = await device(await mail())
      await a.p.evaluate(() => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t } } }) })
      await b(a, '게임 시작').click()
      await a.p.locator('nav button:has-text("설정")').click()
      await b(a, '초대하기').click()
      check('로그인 전엔 로그인 안내', (await a.p.innerText('.invite-sheet')).includes('로그인하면 초대할 수 있어요'))
      await a.p.locator('.invite-sheet button.primary').click()
      await b(a, '카카오 로그인').click()
      await begin(a)
      await b(a, '게임 시작').click()
      await a.p.evaluate(() => { navigator.share = undefined; Object.defineProperty(navigator, 'clipboard', { value: { writeText: async (t) => { window.copied = t } } }) })
      await a.p.locator('nav button:has-text("랭킹")').click()
      await a.p.locator('.rk-invite').click()
      await a.p.waitForSelector('text=들어온 친구 0명')
      await look(a, 'invite')
      await b(a, '초대 링크 보내기').click()
      check('공유 창이 없으면 복사', (await ok(a)).includes('복사했어요'))
      const url = await a.p.evaluate(() => window.copied)
      check('초대 링크', url.startsWith(`${T}?invite=`), url)

      const f = await device(await mail(), url)
      await f.p.waitForSelector('text=친구가 초대했어요!')
      check('주소에서 코드가 지워짐', f.p.url() === T, f.p.url())
      await look(f, 'invited')
      await b(f, '선물 받고 시작하기').click()
      await b(f, '카카오 로그인').click()
      await f.p.waitForSelector('text=친구 초대 선물')
      await look(f, 'invited-fresh')
      await begin(f)
      await b(f, '게임 시작').click()
      await f.p.waitForSelector('.iv-get')
      await look(f, 'invite-gift')
      await b(f, '받기').click()
      check('무지개 티켓', (await ok(f)).includes('무지개 티켓 1장') && data(byMail(f.as)).tickets.rainbow === 1)
      await f.p.waitForFunction(() => !document.querySelector('.iv-get'))
      check('받으면 사라짐', true)
      await b(f, '닫기').click()

      sql(`insert into app.stage_records select account_id, 20, false, 1, 0, 1, 1, 1, '{}', '${JSON.stringify(LOCAL().units[0])}', 3 from app.login_methods m where ${byMail(f.as)}`)
      await a.p.reload()
      await b(a, '게임 시작').click()
      await a.p.waitForSelector('.iv-get')
      await look(a, 'invite-box')
      await b(a, '1개 열기').click()
      check('상자 결과', (await ok(a)).length > 0)
      await a.p.waitForSelector('text=20탄 깬 친구 1/10명')
      await a.p.waitForFunction(() => !document.querySelector('.iv-get'))
      check('연 상자는 사라짐', true)
      await a.p.goto(url)
      check('하던 사람이 초대 링크를 열면 안내만', (await ok(a)).includes('처음 시작하는 친구만'))
      return [a, f]
    },
    async '로그인 안 하고 하기 (예전 그대로)'() {
      const d = await device(null)
      const calls = []
      d.p.on('request', (r) => r.url().startsWith(U) && calls.push(r.url()))
      await local(d)
      await d.p.reload()
      await look(d, 'title')
      await b(d, '게임 시작').click()
      await d.p.locator('nav button:has-text("상점")').click()
      await d.p.locator('.shop-row').filter({ hasText: '장 보유' }).locator('.buy:enabled').first().click()
      await d.p.waitForTimeout(500)
      const g = await d.p.evaluate(() => JSON.parse(localStorage['defense.account.v1']).gold)
      check('이 기기에 저장됨', g < 4321, g)
      await d.p.locator('nav button:has-text("설정")').click()
      await d.p.waitForSelector('.settings-account')
      await look(d, 'settings')
      check('서버에 아무것도 안 보냄', calls.length === 0, calls)
      return [d]
    },
    async '옛 주소에서 기록 옮기기'() {
      const OLD = 'https://old-test.vercel.app/'
      const d = await device(null, OLD)
      check('옛 주소: 옮길 기록이 없으면 새 주소만 안내', (await d.p.innerText('.account-sheet')).includes('다시 받아') && !(await d.p.innerText('.account-sheet')).includes('기록도 함께'))
      // 큰 기록(병사 200명 = 막사 최대, 알파벳 병사 2000명)도 되는지
      await d.p.evaluate((a) => {
        const units = Array.from({ length: 200 }, (_, i) => ({ ...a.units[0], id: `u${i + 1}`, atk: 20 + ((i * 7919) % 80), attackSpeed: 1 + ((i * 31) % 9), agility: 1 + ((i * 13) % 20) }))
        localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, units, nextUnitId: 201, structures: Array.from({ length: 2000 }, (_, i) => ({ id: `st${i + 1}`, letter: String.fromCharCode(65 + ((i * 7) % 26)) })), nextStructureId: 2001 }))
        localStorage.setItem('defense.save.v1', JSON.stringify({ placementsByMap: { 시험맵: { u1: { x: 1, y: 1 } } } }))
      }, LOCAL())
      await d.p.reload()
      await d.p.waitForSelector('.ac-get')
      await look(d, 'moveout')
      check('옛 주소에는 로그인 버튼이 없음', (await d.p.locator('button:text-is("로그인")').count()) === 0)
      // 새 주소에는 다른 기록이 이미 있음
      const other = await d.ctx.newPage()
      await other.goto(T)
      await other.evaluate((a) => { localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, best: 1, gold: 5 })); localStorage.setItem('defense.sound.v1', JSON.stringify({ bgm: false, sfx: false })) }, LOCAL())
      await other.close()
      await d.p.locator('.ac-get').click()
      await d.p.waitForURL((u) => u.origin === new URL(T).origin)
      await d.p.waitForSelector('.ac-compare')
      check('새 주소로 가고 주소에 기록이 안 남음', d.p.url() === T, d.p.url())
      await look(d, 'movein')
      const here = () => d.p.evaluate(() => JSON.parse(localStorage['defense.account.v1']))
      check('누르기 전엔 안 바뀜', (await here()).gold === 5)
      await d.p.locator('.account-sheet button.primary').click()
      await d.p.waitForSelector('.dialog')
      const a = await here()
      const kept = await d.p.evaluate(() => [JSON.parse(localStorage['defense.account.v1.before']).gold, !!JSON.parse(localStorage['defense.save.v1']).placementsByMap.시험맵])
      check('기록 · 배치가 그대로 옮겨짐, 있던 기록은 보관', a.gold === 4321 && a.units.length === 200 && a.structures.length === 2000 && a.best === 7 && kept[0] === 5 && kept[1], [a.gold, kept])
      d.as = await socialUser('custom:kakao')
      await ok(d)
      await d.p.waitForSelector('.ac-steps')
      await look(d, 'install')
      check('설치를 못 띄우는 브라우저는 방법 안내', (await d.p.innerText('.ac-steps')).includes('앱 설치]'))
      await d.p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { window.asked = true; setTimeout(() => window.dispatchEvent(new Event('appinstalled'))) }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e) })
      await d.p.waitForSelector('.ac-steps button.primary')
      await look(d, 'install2')
      await d.p.locator('.ac-steps button:text-is("로그인")').click()
      await b(d, '카카오 로그인').click()
      await begin(d)
      const said = await ok(d)
      const got = data(byMail(d.as)).units.length
      check('이어서 로그인하면 계정으로', said.includes('옮겼어요') && got === 200, [said, got])
      await d.p.waitForSelector('.ac-steps')
      check('로그인하고 와도 설치 안내가 이어짐', (await d.p.innerText('.ac-steps')).includes('로그인 ✓'))
      await d.p.evaluate(() => { const e = new Event('beforeinstallprompt'); e.prompt = async () => { setTimeout(() => window.dispatchEvent(new Event('appinstalled'))) }; e.userChoice = Promise.resolve({ outcome: 'accepted' }); window.dispatchEvent(e) })
      await d.p.locator('.ac-steps button.primary').click()
      await d.p.waitForSelector('text=새 앱 설치 ✓')
      check('설치하면 완료 표시', true)
      await b(d, '닫기').click()
      await d.p.reload()
      await b(d, '내 계정').waitFor()
      check('닫으면 다시 안 뜸', (await d.p.locator('.ac-steps').count()) === 0)
      const e = await d.ctx.newPage()
      await e.goto(OLD)
      await e.waitForSelector('.ac-get')
      check('한 번 보낸 뒤엔 기록 없이 새 앱만', (await e.innerText('.account-sheet')).includes('전에 보냈어요'))
      check('옛 주소 기록은 그대로', (await e.evaluate(() => JSON.parse(localStorage['defense.account.v1']).gold)) === 4321)
      await e.close()
      await d.p.goto(`${T}#move=zabc`)
      await d.p.reload()
      check('망가진 기록은 거절', (await ok(d)).includes('읽지 못했어요'))
      return [d]
    },
    async '판 하기 · 끊김'() {
      const d = await device(await socialUser('custom:kakao'))
      await local(d)
      await b(d, '로그인').click()
      await b(d, '카카오 로그인').click()
      await begin(d)
      await ok(d)
      await b(d, '게임 시작').click()
      await d.p.waitForTimeout(500)
      await d.p.locator('.stage-map .node').filter({ hasText: /^1$/ }).first().click()
      await d.p.waitForTimeout(2500)
      await b(d, '자동 배치').click()
      await d.p.locator('.modal button.primary:has-text("자동 배치")').click()
      await d.p.waitForTimeout(2200)
      const maps = sql(`select settings->'placementsByMap' from app.game_accounts a join app.login_methods m on m.account_id = a.id where ${byMail(d.as)}`)
      check('배치가 서버에 저장됨 (옮긴 배치도 그대로)', Object.keys(JSON.parse(maps)).length === 2, maps)
      await d.p.locator('button.primary:has-text("시작")').last().click()
      await d.p.waitForTimeout(1500)
      const x4 = d.p.locator('.speed-controls button').last()
      if (await x4.count()) await x4.click()
      d.offline = true
      const t = await (async () => { await d.p.waitForSelector('.dialog', { timeout: 40000 }); return d.p.innerText('.dialog') })()
      check('끊기면 다시 보낼지 물음', t.includes('다시 보내기'), t)
      d.offline = false
      const gold = data(byMail(d.as)).gold
      await d.p.locator('.dialog button').last().click()
      await d.p.waitForTimeout(1500)
      const g2 = data(byMail(d.as)).gold
      check('다시 보내면 보상을 받음', g2 > gold, [gold, g2])
      check('기록 안 됨 글 없음', !(await d.p.innerText('body')).includes('기록 안 됨'))
      await d.p.reload()
      await b(d, '게임 시작').click()
      await d.p.locator('nav button:has-text("랭킹")').click()
      await d.p.locator('.rk-tabs button').last().click()
      await d.p.waitForSelector('.rk-list button.me')
      const line = await d.p.innerText('.rk-list button.me')
      check('깬 병사로 스테이지 순위', line.includes('1탄') && /총 \d+명/.test(line), line)
      await d.p.locator('.rk-list button.me').click()
      check('깬 병사 자세히', /1탄을 총 \d+명으로 깼어요/.test(await d.p.innerText('.ranking-detail')))
      await look(d, 'ranking-stage-detail')
      await d.p.locator('.ranking-detail .sheet-close').click()
      await look(d, 'ranking-stage')
      return [d]
    },
    async '게임 ID → 카카오 연동 → 통합'() {
      const kakao = await socialUser('custom:kakao')
      const d = await device(kakao)
      await b(d, '로그인').click()
      await b(d, '게임 ID로 로그인').click()
      await look(d, 'idlogin')
      await b(d, '게임 ID 새로 만들기').click()
      await look(d, 'signup')
      const pw = '브라우저시험비밀번호'
      await d.p.fill('[name=pw]', pw)
      await d.p.fill('[name=pw2]', pw + '1')
      await b(d, '만들기').click()
      check('비밀번호가 서로 다르면 막음', (await d.p.innerText('.account-sheet')).includes('서로 달라요'))
      await d.p.fill('[name=pw2]', pw)
      await b(d, '만들기').click()
      await d.p.waitForSelector('.ac-id')
      const gameId = await d.p.innerText('.ac-id')
      await look(d, 'signed')
      await d.p.locator('.account-sheet button:has-text("게임 시작")').click()
      await b(d, '내 계정').click()
      await look(d, 'me')
      check('처음엔 무작위 닉네임', /^[가-힣]+ [가-힣]+/.test(await d.p.innerText('.ac-me dd')))
      await d.p.selectOption('[aria-label="닉네임 앞 단어"]', '용감한')
      await d.p.selectOption('[aria-label="닉네임 뒤 단어"]', '슬라임')
      if (await b(d, '이걸로 정하기').isEnabled()) {
        await b(d, '이걸로 정하기').click()
        check('닉네임', (await ok(d)).includes('용감한 슬라임'))
      }
      check('같은 단어면 더 누를 것 없음', await b(d, '이걸로 정하기').isDisabled())
      await b(d, '계정 연동').click()
      await look(d, 'link')
      await b(d, '카카오 연동').click()
      await d.p.waitForSelector('text=카카오 로그인을 더해요')
      await look(d, 'free')
      await b(d, '연동하기').click()
      check('연동', (await ok(d)).includes('연동했어요'))
      const uid = sql(`select a.uid from app.game_accounts a join app.login_methods m on m.account_id = a.id where m.game_id = '${gameId}'`)
      check('카카오도 같은 계정', uid === sql(`select a.uid from app.game_accounts a join app.login_methods m on m.account_id = a.id where ${byMail(kakao)}`))
      // 기록이 있는 구글 계정과 통합 — 상대 기록을 고름
      const google = await socialUser('google')
      const e = await device(google)
      await local(e)
      await b(e, '로그인').click()
      await b(e, 'Google 로그인').click()
      await begin(e)
      await ok(e)
      sql(`update app.game_accounts set data = jsonb_set(data, '{gold}', '77') where uid = ${uid}`)
      d.as = google
      await b(d, '내 계정').click()
      await b(d, '계정 연동').click()
      check('이미 연동한 카카오 버튼은 없음', (await b(d, '카카오 연동').count()) === 0)
      await b(d, 'Google 연동').click()
      await d.p.waitForSelector('text=남길 기록 고르기')
      await look(d, 'compare')
      await b(d, '연동할 계정').click()
      const warn = await d.p.innerText('.dialog')
      check('사라지는 기록을 알려 줌', warn.includes(uid) && warn.includes('되돌릴 수 없어요'), warn)
      await d.p.locator('.dialog button').last().click()
      await d.p.waitForSelector('.dialog:has-text("연동했어요")')
      await ok(d)
      const s = data(`m.game_id = '${gameId}'`)
      check('고른 기록만 남음 (합산 없음)', s.gold === 4321 && s.best === 7, s.gold)
      // 구글 쪽 기기는 그대로 이어짐 · 로그아웃
      await b(d, '내 계정').click()
      await b(d, '로그아웃').click()
      await ok(d)
      check('로그아웃하면 이 기기 저장으로', (await b(d, '로그인').count()) === 1)
      // 게임 ID 로 다시
      await b(d, '로그인').click()
      await b(d, '게임 ID로 로그인').click()
      await d.p.fill('[name=id]', gameId.toLowerCase())
      await d.p.fill('[name=pw]', '틀린비밀번호입니다요')
      await d.p.locator('.ac-form button').click()
      check('틀린 비밀번호', (await ok(d)).includes('달라요'))
      await d.p.fill('[name=pw]', pw)
      await d.p.locator('.ac-form button').click()
      await b(d, '내 계정').waitFor()
      check('게임 ID 로 다시 로그인', true)
      // 정지
      await b(d, '게임 시작').click()
      await d.p.locator('nav button:has-text("상점")').click()
      sql(`update app.game_accounts set ban_until = now() + interval '3 days', ban_reason = '시험 정지' where id = (select account_id from app.login_methods where game_id = '${gameId}')`)
      await d.p.locator('.shop-row').filter({ hasText: '장 보유' }).locator('.buy:enabled').first().click()
      await d.p.waitForSelector('.gate button')
      check('노는 중 정지되면 까닭을 보여 줌', (await d.p.innerText('.gate')).includes('시험 정지'))
      check('정지 안내가 두 번 안 뜸', (await d.p.locator('.dialog').count()) === 0)
      await look(d, 'banned')
      return [d, e]
    },
    async '기록이 둘 다 있을 때 · 로그인 취소 · 탈퇴'() {
      const mail = await socialUser('google')
      const d = await device(mail)
      await local(d)
      await b(d, '로그인').click()
      await b(d, 'Google 로그인').click()
      await begin(d)
      await ok(d)
      const e = await device(null)
      await e.p.evaluate((a) => localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, best: 2, gold: 5 })), LOCAL())
      await b(e, '로그인').click()
      await b(e, 'Google 로그인').click()
      check('로그인을 취소하고 오면 알려 줌', (await ok(e)).includes('로그인하지 못했어요'))
      e.as = mail
      await b(e, 'Google 로그인').click()
      check('이미 한 번 옮긴 계정이면 알려 줌', (await ok(e)).includes('이미 한 번 옮긴 계정'))
      await b(e, '내 계정').waitFor()
      check('두 기록 모두 그대로', (await e.p.evaluate(() => JSON.parse(localStorage['defense.account.v1']).gold)) === 5 && data(byMail(mail)).gold === 4321)
      // 횟수를 초기화한 다음
      sql(`update app.game_accounts set local_imported_at = null where id = (select account_id from app.login_methods m where ${byMail(mail)})`)
      await e.p.reload()
      await b(e, '내 계정').click()
      await b(e, '이 기기 기록 가져오기').click()
      await e.p.waitForSelector('text=어느 기록으로 할까요?')
      await look(e, 'local')
      await b(e, '계정 기록').click()
      await b(e, '내 계정').waitFor()
      check('계정 기록을 고르면 둘 다 그대로', (await e.p.evaluate(() => JSON.parse(localStorage['defense.account.v1']).gold)) === 5 && data(byMail(mail)).gold === 4321)
      // 로그인된 채로 옛 앱에서 다시 옮겨 오면 바로 고르게
      const again = await e.p.evaluate(() => {
        const a = { ...JSON.parse(localStorage['defense.account.v1']), gold: 99 }
        return btoa(unescape(encodeURIComponent(JSON.stringify({ account: JSON.stringify(a), save: null })))).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
      })
      await e.p.goto(`${T}#move=p${again}`)
      await e.p.reload()
      await b(e, '옮기기').click()
      await e.p.waitForSelector('text=어느 기록으로 할까요?')
      check('새로 옮긴 기록과 비교', (await e.p.innerText('.ac-compare')).includes('99') && (await e.p.innerText('.ac-compare')).includes('4,321'))
      await b(e, '이 기기 기록').click()
      await e.p.locator('.dialog button:has-text("바꾸기")').click()
      check('이 기기 기록으로 바꿈', (await ok(e)).includes('옮겼어요') && data(byMail(mail)).gold === 99)
      // 로그아웃하고 이 기기에서 새로 한 뒤 다시 로그인
      await e.p.waitForSelector('.ac-steps')
      check('고른 뒤에 새 앱 안내', (await e.p.innerText('.account-sheet')).includes('옛 앱 지우기'))
      await e.p.locator('.account-sheet .pause-row button').last().click()
      await b(e, '내 계정').click()
      await b(e, '로그아웃').click()
      await ok(e)
      await e.p.evaluate((a) => localStorage.setItem('defense.account.v1', JSON.stringify({ ...a, gold: 55 })), LOCAL())
      await b(e, '로그인').click()
      await b(e, 'Google 로그인').click()
      check('옮긴 뒤 또 하면 막고 알려 줌', (await ok(e)).includes('이미 한 번 옮긴 계정') && data(byMail(mail)).gold === 99)
      await b(e, '내 계정').waitFor()
      await b(e, '내 계정').click()
      await b(e, '회원 탈퇴').click()
      await b(e, '탈퇴하기').click()
      check('탈퇴', (await ok(e)).includes('로그아웃했어요') && sql(`select count(*) from auth.users where email = '${mail}'`) === '0')
      await d.p.reload()
      await d.p.waitForSelector('.gate button')
      check('다른 기기는 다시 로그인하라고 함', (await d.p.innerText('.gate')).includes('다시 로그인'))
      return [d, e]
    },
  }
  await Promise.all(
    Object.entries(steps).map(async ([name, fn]) => {
      try {
        for (const d of await fn()) check(`${name}: 화면 오류 없음`, d.errs.length === 0, d.errs)
      } catch (e) {
        check(name, false, e.message.split('\n').slice(0, 6).join(' '))
        if (OUT) for (const [i, c] of browser.contexts().entries()) for (const p of c.pages()) await p.screenshot({ path: `${OUT}/fail-${i}.png` }).catch(() => {})
      }
    }),
  )
  await browser.close()
}

const vite = spawn('npx', ['vite', '--port', '5180', '--strictPort'], { cwd: `${__dirname}/../../apps/web`, env: { ...process.env, VITE_SUPABASE_URL: U, VITE_SUPABASE_KEY: st.PUBLISHABLE_KEY, VITE_TURNSTILE_KEY: 'test', VITE_NEW_HOME: 'http://localhost:5180' }, stdio: ['ignore', 'pipe', 'inherit'], detached: true })
const ready = new Promise((r) => vite.stdout.on('data', (x) => /Local/.test(String(x)) && r()))
ready
  .then(main)
  .catch((e) => fails.push(String(e)))
  .finally(() => {
    process.kill(-vite.pid)
    console.log(`\n확인 ${pass}개 통과, ${fails.length}개 실패`)
    for (const f of fails) console.log(' ✗', f)
    process.exit(fails.length ? 1 : 0)
  })
