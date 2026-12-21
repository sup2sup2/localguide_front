// vitest 실행 래퍼.
// Windows에서 드라이브 문자가 소문자인 경로(c:/...)를 cwd로 vitest를 띄우면 vitest 모듈이
// file:///c: 와 file:///C: 두 벌로 올라가 모든 테스트가 "Vitest failed to find the runner"로 실패한다.
// 그래서 cwd와 vitest 실행 파일 경로를 실제 경로(fs.realpathSync.native)로 바로잡은 뒤
// 새 node 프로세스로 vitest를 실행한다. 인자는 그대로 넘긴다. 예) node scripts/run-vitest.mjs run
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import process from 'node:process'
import { fileURLToPath } from 'node:url'

const projectRoot = fs.realpathSync.native(path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'))
const cwd = fs.realpathSync.native(process.cwd())
const vitestBin = fs.realpathSync.native(path.join(projectRoot, 'node_modules', 'vitest', 'vitest.mjs'))

const result = spawnSync(process.execPath, [vitestBin, ...process.argv.slice(2)], {
  cwd,
  stdio: 'inherit',
})

if (result.error) {
  console.error('[run-vitest] vitest를 실행하지 못했어요:', result.error.message)
  process.exit(1)
}
if (result.signal) {
  console.error(`[run-vitest] vitest가 신호(${result.signal})로 멈췄어요.`)
  process.exit(1)
}
process.exit(result.status ?? 1)
