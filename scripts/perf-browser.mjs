/**
 * 화면 성능 시험 (2026-11-29). 실행: npm run perf:browser  [탄=100] [덱=heavy|mixed] [판 수=2] [CPU 몇 배 느리게=4]
 *   예) npm run perf:browser            → 100탄 · 효과가 가장 많은 덱 · 2판 · CPU 4배 느리게(휴대폰 흉내)
 *       npm run perf:browser 50 mixed 3
 *
 * 하는 일: 배포판을 만들어(임시 폴더) 크롬을 화면 없이 띄우고, 휴대폰 크기(360×780 · 배율 3)로
 *   지도 → 배치 → 진행(×4) → 결과 → 다시 … 를 실제로 눌러 가며 잰다.
 * 재는 것:
 *   - 그림 메모리: 살아 있는 캔버스(스프라이트 시트 · 바닥 · 글자 그림 · 판) 장수와 MB — **판을 거듭해도 안 늘어야 함**
 *   - 메인 스레드가 일한 비율(%) — 가만히 있는 화면(지도 · 배치 · 결과)에서 높으면 뭔가 쓸데없이 돌고 있는 것
 *   - 진행 중 프레임: 초당 프레임 수 · 한 프레임 계산 시간(평균 · 가장 긴 것) · 33ms 넘게 벌어진 프레임 수(끊김)
 * 필요: 크롬 (다른 곳에 있으면 환경변수 CHROME 에 경로), Node 20.10 이상
 * 엔진만 재려면: npm run perf
 */
import { execSync, spawn } from 'node:child_process'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const [stageArg = '100', deckArg = 'heavy', roundsArg = '2', throttleArg = '4'] = process.argv.slice(2)
const STAGE = Number(stageArg)
const ROUNDS = Number(roundsArg)
const THROTTLE = Number(throttleArg)
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

if (typeof WebSocket === 'undefined') {
  console.error('Node 의 WebSocket 이 필요해요: npm run perf:browser 로 실행하세요 (node --experimental-websocket)')
  process.exit(1)
}
const chromePath = [process.env.CHROME, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe', 'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe', '/usr/bin/google-chrome', '/usr/bin/chromium'].find((p) => p && fs.existsSync(p))
if (!chromePath) {
  console.error('크롬을 못 찾았어요. 환경변수 CHROME 에 크롬 실행 파일 경로를 넣어 주세요.')
  process.exit(1)
}

// ── 준비: 시험용 계정 · 배포판 ──
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'defense-perf-'))
const stateFile = path.join(tmp, 'state.json')
const dist = path.join(tmp, 'dist')
console.log('준비 중 (시험용 계정 · 배포판 만들기)…')
execSync(`npx vite-node scripts/perf-state.ts ${STAGE} ${deckArg} "${stateFile}"`, { cwd: root, stdio: ['ignore', 'ignore', 'inherit'] })
execSync(`npx vite build --outDir "${dist}" --emptyOutDir${process.env.PROFILE ? ' --minify false' : ''}`, { cwd: path.join(root, 'apps', 'web'), stdio: ['ignore', 'ignore', 'inherit'] })
const state = JSON.parse(fs.readFileSync(stateFile, 'utf8'))

// ── 배포판을 주는 작은 서버 ──
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.svg': 'image/svg+xml', '.json': 'application/json', '.woff2': 'font/woff2', '.webmanifest': 'application/manifest+json' }
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  if (p === '/') p = '/index.html'
  let file = path.join(dist, p)
  if (!file.startsWith(dist) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(dist, 'index.html')
  res.writeHead(200, { 'content-type': TYPES[path.extname(file)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
  fs.createReadStream(file).pipe(res)
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const PORT = server.address().port

// ── 크롬 (화면 없이) + 조종 ──
const DBG = 9300 + Math.floor(Math.random() * 500)
const chrome = spawn(chromePath, ['--headless=new', `--remote-debugging-port=${DBG}`, `--user-data-dir=${path.join(tmp, 'chrome')}`, '--no-first-run', '--no-default-browser-check', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--window-size=360,780', '--disable-extensions', 'about:blank'], { stdio: 'ignore' })
const cleanup = () => {
  try { chrome.kill('SIGKILL') } catch {}
  try { server.close() } catch {}
  try { fs.rmSync(tmp, { recursive: true, force: true }) } catch {}
}
process.on('exit', cleanup)
let target
for (let i = 0; i < 100 && !target; i++) {
  try {
    target = (await (await fetch(`http://127.0.0.1:${DBG}/json`)).json()).find((t) => t.type === 'page')
  } catch {}
  if (!target) await sleep(100)
}
if (!target) throw new Error('크롬이 안 떴어요')
const ws = new WebSocket(target.webSocketDebuggerUrl)
await new Promise((r, j) => { ws.onopen = r; ws.onerror = j })
let seq = 0
const pending = new Map()
const pageErrors = []
ws.onmessage = (m) => {
  const msg = JSON.parse(m.data)
  if (msg.id && pending.has(msg.id)) {
    const { res, rej } = pending.get(msg.id)
    pending.delete(msg.id)
    msg.error ? rej(new Error(msg.error.message)) : res(msg.result)
  } else if (msg.method === 'Runtime.exceptionThrown') pageErrors.push(msg.params.exceptionDetails?.exception?.description ?? msg.params.exceptionDetails?.text)
}
const send = (method, params = {}) => new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params })) })
const ev = async (expression) => {
  const r = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })
  if (r.exceptionDetails) throw new Error('eval: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text))
  return r.result.value
}
const waitFor = async (expr, what, timeout = 20000) => {
  const t0 = Date.now()
  while (Date.now() - t0 < timeout) {
    if (await ev(`!!(${expr})`)) return
    await sleep(100)
  }
  throw new Error(`${what} — 기다리다 그만둠. 페이지 오류: ${pageErrors.join(' | ') || '없음'}`)
}
/** 진짜 누름(마우스 누름·뗌)을 보냄 → 소리 허용 같은 "사용자가 누름" 조건도 채워짐 */
const tap = async (elExpr) => {
  // 지도는 부드럽게 스크롤(scroll-behavior: smooth)이라 그냥 옮기면 누르는 순간 아직 움직이는 중 → 바로 옮기고(instant) 자리를 잼
  const pos = await ev(`(() => { const el = ${elExpr}; if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2] })()`)
  if (!pos) throw new Error('누를 것이 없음: ' + elExpr)
  await sleep(60)
  await send('Input.dispatchMouseEvent', { type: 'mousePressed', x: pos[0], y: pos[1], button: 'left', clickCount: 1 })
  await send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: pos[0], y: pos[1], button: 'left', clickCount: 1 })
}

// 페이지에 심는 계측: 캔버스가 만들어질 때마다 적어 둠(살아 있는 것만 셈) · 프레임마다 계산 시간
const INSTR = `(() => {
  const P = (window.__perf = { canvases: [], frames: [], recording: false })
  const create = Document.prototype.createElement
  Document.prototype.createElement = function (tag, ...rest) {
    const el = create.call(this, tag, ...rest)
    if (String(tag).toLowerCase() === 'canvas') P.canvases.push(new WeakRef(el))
    return el
  }
  P.canvasStats = () => {
    let n = 0, bytes = 0
    P.canvases = P.canvases.filter((r) => { const c = r.deref(); if (!c) return false; if (c.width && c.height) { n++; bytes += c.width * c.height * 4 } return true })
    return { n, mb: Math.round(bytes / 1048576) }
  }
  const raf = window.requestAnimationFrame.bind(window)
  window.requestAnimationFrame = (cb) => raf((t) => { const a = performance.now(); try { cb(t) } finally { if (P.recording) P.frames.push([a, performance.now() - a]) } })
})();`
const STORAGE = `try { ${Object.entries(state.storage).map(([k, v]) => `localStorage.setItem(${JSON.stringify(k)}, ${JSON.stringify(v)})`).join('; ')} } catch (e) {}`
for (const d of ['Page', 'Runtime', 'Performance', 'HeapProfiler', 'Network']) await send(`${d}.enable`)
await send('Network.setBypassServiceWorker', { bypass: true })
await send('Emulation.setDeviceMetricsOverride', { width: 360, height: 780, deviceScaleFactor: 3, mobile: true })
await send('Page.addScriptToEvaluateOnNewDocument', { source: INSTR + STORAGE })
if (THROTTLE > 1) await send('Emulation.setCPUThrottlingRate', { rate: THROTTLE })

const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).metrics.map((m) => [m.name, m.value]))
const canvas = async () => {
  await send('HeapProfiler.collectGarbage')
  await sleep(50)
  return ev('window.__perf.canvasStats()')
}
/** ms 동안(또는 fn 이 끝날 때까지) 메인 스레드가 일한 비율 % */
const busy = async (ms, fn) => {
  const a = await metrics()
  const t0 = Date.now()
  if (fn) await fn()
  else await sleep(ms)
  const b = await metrics()
  return ((b.TaskDuration - a.TaskDuration) / ((Date.now() - t0) / 1000)) * 100
}
const frames = async () => {
  const fr = await ev('(() => { const f = window.__perf.frames; window.__perf.frames = []; return f })()')
  if (fr.length < 2) return null
  const d = fr.map((f) => f[1])
  const gaps = fr.slice(1).map((f, i) => f[0] - fr[i][0])
  return { fps: fr.length / ((fr.at(-1)[0] - fr[0][0]) / 1000), mean: d.reduce((s, x) => s + x, 0) / d.length, max: Math.max(...d), janks: gaps.filter((x) => x > 33.4).length, worstGap: Math.max(...gaps) }
}

const rows = []
/** PROFILE=1 (2026-11-30): 가만히 있는 화면에서 어떤 함수가 시간을 쓰는지 (자기 시간 많은 순 15개) */
const profile = async (label, ms) => {
  if (!process.env.PROFILE) return
  await send('Profiler.enable')
  await send('Profiler.setSamplingInterval', { interval: 200 })
  await send('Profiler.start')
  await sleep(ms)
  const { profile: pr } = await send('Profiler.stop')
  const self = new Map()
  const byId = new Map(pr.nodes.map((n) => [n.id, n]))
  pr.samples.forEach((id, i) => {
    const f = byId.get(id).callFrame
    const key = `${f.functionName || '(익명)'} ${f.url ? f.url.split('/').pop() : ''}:${f.lineNumber + 1}`
    self.set(key, (self.get(key) ?? 0) + (pr.timeDeltas[i] ?? 0))
  })
  const total = [...self.values()].reduce((a, b) => a + b, 0)
  const anims = await ev(`(() => { const m = new Map(); for (const an of document.getAnimations()) { if (an.playState !== 'running') continue; const t = an.effect?.target; const key = (an.animationName || an.transitionProperty || an.constructor.name) + ' @ ' + (t ? (t.tagName.toLowerCase() + '.' + String(t.className?.baseVal ?? t.className).trim().split(/s+/).slice(0, 3).join('.')) : '?') + ' [' + (an.effect?.getKeyframes?.() ?? []).flatMap((k) => Object.keys(k).filter((x) => !['offset', 'easing', 'composite', 'computedOffset'].includes(x))).filter((v, i, a) => a.indexOf(v) === i).join(',') + ']'; m.set(key, (m.get(key) ?? 0) + 1) } return [...m].sort((a, b) => b[1] - a[1]).slice(0, 12) })()`)
  console.log('  돌고 있는 애니메이션:', anims.length ? '' : '없음')
  // 브라우저 내부 일 (스타일 계산 · 칠하기 · 합성 등) 이름별 시간 — 2초
  const events = []
  const onTrace = (m) => {
    const msg = JSON.parse(m.data)
    if (msg.method === 'Tracing.dataCollected') events.push(...msg.params.value)
  }
  ws.addEventListener('message', onTrace)
  await send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline', transferMode: 'ReportEvents' })
  await sleep(2000)
  const done = new Promise((r) => ws.addEventListener('message', (m) => JSON.parse(m.data).method === 'Tracing.tracingComplete' && r(), { once: false }))
  await send('Tracing.end')
  await done
  ws.removeEventListener('message', onTrace)
  const byName = new Map()
  for (const e of events) if (e.ph === 'X' && e.dur) byName.set(e.name, (byName.get(e.name) ?? 0) + e.dur / 1000)
  console.log('  브라우저 일 (2초 동안, ms):')
  for (const [k, v] of [...byName].sort((x, y) => y[1] - x[1]).slice(0, 10)) console.log(`    ${v.toFixed(0).padStart(6)}  ${k}`)
  for (const [k, n] of anims) console.log(`    ${n}개  ${k}`)
  console.log(`\n[프로필] ${label} — 자기 시간 많은 순`)
  for (const [k, v] of [...self].sort((a, b) => b[1] - a[1]).slice(0, 15)) console.log(`  ${((v / total) * 100).toFixed(1).padStart(5)}%  ${k}`)
}
const row = (name, c, busyPct, f) => rows.push({ name, mem: `${c.n}장 ${c.mb}MB`, busy: `${busyPct.toFixed(1)}%`, frame: f ? `${f.fps.toFixed(0)}fps · 평균 ${f.mean.toFixed(1)}ms · 최대 ${f.max.toFixed(0)}ms` : '', jank: f ? `${f.janks}번 (가장 긴 간격 ${f.worstGap.toFixed(0)}ms)` : '' })

console.log(`재는 중… (${STAGE}탄 · 덱 ${state.deck}: ${state.abilities.join(' ')})`)
await send('Page.navigate', { url: `http://127.0.0.1:${PORT}/` })
// 타이틀 화면이 생긴 뒤 (2026-11-30): [게임 시작]을 눌러 지도로
await waitFor(`!!document.querySelector('.title-start') || document.querySelectorAll('.stage-map .node').length > 0`, '앱이 열리길')
if (await ev(`!!document.querySelector('.title-start')`)) await tap(`document.querySelector('.title-start')`)
// NOANIM=1: CSS 애니메이션을 모두 끄고 재 봄 (원인 나누기용)
if (process.env.NOANIM) await ev(`(() => { const st = document.createElement('style'); st.textContent = '*, *::before, *::after { animation: none !important; transition: none !important; }'; document.head.appendChild(st); return 1 })()`)
await waitFor(`document.querySelectorAll('.stage-map .node').length > 0`, '앱이 열리길')
await sleep(4000)
row('지도 (가만히 4초)', await canvas(), await busy(4000))

for (let round = 1; round <= ROUNDS; round++) {
  if (round === 1) await tap(`document.querySelectorAll('.stage-map .node')[${STAGE - 1}]`)
  else await tap(`[...document.querySelectorAll('.result-buttons button')].find((b) => b.textContent.includes('재도전') || b.textContent.includes('다시'))`)
  await waitFor(`document.querySelector('.prep-bar .primary')`, '배치 화면이 열리길')
  // 그림 로딩 화면이 걷힐 때까지 (2026-11-30)
  await waitFor(`!document.querySelector('.stage-loading')`, '그림 로딩이 끝나길', 30000)
  await sleep(2000)
  if (round === 1) row('배치 (가만히 4초)', await canvas(), await busy(4000))
  if (round === 1) await profile('배치 화면', 3000)
  await tap(`document.querySelector('.prep-bar .primary')`)
  await waitFor(`document.querySelector('.controls')`, '진행 화면이 열리길')
  await tap(`[...document.querySelectorAll('.controls button')].find((b) => b.textContent.trim() === '×4')`)
  await ev('window.__perf.frames = []; window.__perf.recording = true')
  const pct = await busy(0, () => waitFor(`document.querySelector('.result-overlay')`, '판이 끝나길', 180000))
  await ev('window.__perf.recording = false')
  const f = await frames()
  const result = await ev(`document.querySelector('.result-banner')?.textContent ?? ''`)
  row(`진행 ×4 · ${round}판 (${result.trim()})`, await canvas(), pct, f)
  await sleep(2500)
  row(`결과 창 · ${round}판 (가만히 3초)`, await canvas(), await busy(3000))
  if (round === 1) await profile('결과 창', 3000)
}

const w = (s, n) => s + ' '.repeat(Math.max(0, n - [...s].reduce((k, ch) => k + (ch.charCodeAt(0) > 0x2e80 ? 2 : 1), 0)))
console.log(`\n화면 성능 — 휴대폰 크기 360×780 · 배율 3${THROTTLE > 1 ? ` · CPU ${THROTTLE}배 느리게` : ''}\n`)
console.log(`${w('구간', 34)}${w('그림 메모리', 16)}${w('메인 스레드', 12)}${w('프레임 (계산 시간)', 38)}끊김(33ms 넘는 간격)`)
for (const r of rows) console.log(`${w(r.name, 34)}${w(r.mem, 16)}${w(r.busy, 12)}${w(r.frame, 38)}${r.jank}`)
console.log('\n보는 법: 그림 메모리가 판을 거듭해도 안 늘어야 함 · 가만히 있는 화면의 메인 스레드는 한 자릿수 % 여야 함')
if (pageErrors.length) console.log('\n페이지 오류:', [...new Set(pageErrors)].slice(0, 5))
ws.close()
process.exit(0)
