// 게임 규칙(packages/defense)을 서버 함수가 쓸 파일 하나로 묶음: npm run server:engine
// 규칙을 고치면 꼭 다시 돌려 같이 커밋 (안 하면 test/server-engine.test.ts 가 실패 — 화면과 서버 판정이 달라지는 걸 막음)
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
export const OUT = `${root}supabase/functions/_shared/engine.js`
/** 화면이 가진 규칙 번호: 서버와 다르면 서버가 "새 버전"이라고 알려 줌 */
export const ID_OUT = `${root}apps/web/src/api/engineId.ts`

export async function bundleEngine() {
  const r = await build({ entryPoints: [`${root}packages/defense/src/index.ts`], absWorkingDir: root, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', charset: 'utf8', legalComments: 'none', minifyWhitespace: true, write: false })
  const code = r.outputFiles[0].text
  const id = createHash('sha256').update(code).digest('hex').slice(0, 12)
  const head = '// 자동 생성 — 고치지 말 것 (npm run server:engine)\n'
  return { engine: `${head}${code}export const ENGINE_ID=${JSON.stringify(id)};\n`, id: `${head}export const ENGINE_ID = '${id}'\n` }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const made = await bundleEngine()
  writeFileSync(OUT, made.engine)
  writeFileSync(ID_OUT, made.id)
  console.log('만듦:', OUT)
}
