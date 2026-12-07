import { spawn, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { resolve } from 'node:path'
import { testEnv } from './test-services.mjs'

const host = process.platform === 'linux' ? '127.0.0.1' : 'host.docker.internal'
const port = '3180'
const email = 'release-load-' + randomUUID() + '@example.test'
const fixture = (mode) =>
  spawnSync(
    process.execPath,
    ['apps/api/test/browser-shop-fixture.mjs', mode, email],
    {
      stdio: 'inherit',
      env: { ...process.env, ...testEnv },
    },
  )
if (fixture('create').status !== 0)
  throw new Error('Could not create load fixture')
const child = spawn(process.execPath, ['apps/api/dist/main.js'], {
  stdio: ['ignore', 'ignore', 'inherit'],
  env: {
    ...process.env,
    ...testEnv,
    PORT: port,
    REDIS_URL: new URL('/12', testEnv.REDIS_URL).href,
  },
})
try {
  for (let i = 0; i < 120; i++) {
    if (
      await fetch('http://127.0.0.1:' + port + '/api/v1/health/ready', {
        signal: AbortSignal.timeout(1000),
      }).then(
        (res) => res.ok,
        () => false,
      )
    )
      break
    if (i === 119) throw new Error('Load test API could not start')
    await new Promise((done) => setTimeout(done, 100))
  }
  const result = spawnSync(
    'docker',
    [
      'run',
      '--rm',
      ...(process.platform === 'linux' ? ['--network=host'] : []),
      '--mount',
      'type=bind,source=' +
        resolve('scripts/release-search.k6.js') +
        ',target=/qa.js,readonly',
      '-e',
      'QA_API=http://' + host + ':' + port,
      '-e',
      'QA_EMAIL',
      '-e',
      'QA_PASSWORD',
      'grafana/k6:1.2.3',
      'run',
      '/qa.js',
    ],
    {
      stdio: 'inherit',
      env: { ...process.env, QA_EMAIL: email, QA_PASSWORD: 'BrowserShops123!' },
    },
  )
  process.exitCode = result.status ?? 1
} finally {
  child.kill()
  if (fixture('delete').status !== 0) process.exitCode = 1
}
