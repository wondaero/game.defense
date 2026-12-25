// 게임 규칙(packages/defense)을 서버 함수가 쓸 파일 하나로 묶음: npm run server:engine
// 규칙을 고치면 꼭 다시 돌려 같이 커밋 (안 하면 test/server-engine.test.ts 가 실패 — 화면과 서버 판정이 달라지는 걸 막음)
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = fileURLToPath(new URL('..', import.meta.url))
export const OUT = `${root}supabase/functions/_shared/engine.js`

export async function bundleEngine() {
  const r = await build({ entryPoints: [`${root}packages/defense/src/index.ts`], absWorkingDir: root, bundle: true, format: 'esm', platform: 'neutral', target: 'es2022', charset: 'utf8', legalComments: 'none', minifyWhitespace: true, write: false })
  const code = r.outputFiles[0].text
  return `// 자동 생성 — 고치지 말 것 (npm run server:engine)\n${code}export const ENGINE_ID=${JSON.stringify(createHash('sha256').update(code).digest('hex').slice(0, 12))};\n`
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  writeFileSync(OUT, await bundleEngine())
  console.log('만듦:', OUT)
}
