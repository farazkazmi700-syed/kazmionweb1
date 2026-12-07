import { randomUUID } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { setTimeout as delay } from 'node:timers/promises'

const image = process.argv[2] ?? 'kazlytics:standalone'
const name = 'kazlytics-smoke-' + randomUUID()
const volume = name + '-data'
const email = 'standalone@example.test'
const password = 'StandaloneFixture123!'
const docker = (args) =>
  spawnSync('docker', args, {
    encoding: 'utf8',
    timeout: 60_000,
    windowsHide: true,
  })
const run = (...args) => {
  const result = docker(args)
  if (result.status !== 0)
    throw new Error(result.stderr?.trim() || result.error?.message)
  return result.stdout.trim()
}
const runInside = (code) => run('exec', name, 'node', '-e', code)
const waitForHealth = async () => {
  for (let attempt = 0; attempt < 75; attempt++) {
    const status = run(
      'inspect',
      '--format',
      '{{.State.Status}} {{.State.Health.Status}}',
      name,
    )
    if (status === 'running healthy') return
    if (!status.startsWith('running '))
      throw new Error('Container is ' + status)
    await delay(2000)
  }
  throw new Error('Kazlytics did not become healthy')
}
const start = (seed) => {
  run(
    'run',
    '-d',
    '--name',
    name,
    '--mount',
    'source=' + volume + ',target=/var/lib/postgresql/data',
    ...(seed
      ? ['-e', 'DEMO_EMAIL=' + email, '-e', 'DEMO_PASSWORD=' + password]
      : []),
    image,
  )
}
const verify = () =>
  runInside(`
  const base = 'http://127.0.0.1:5173';
  (async () => {
    for (const [path, expected] of [['/',200], ['/app/settings',200], ['/api/v1/health/ready',200], ['/missing-release-page',404], ['/mcp',401]]) {
      const response = await fetch(base + path);
      if (response.status !== expected) throw new Error(path + ': HTTP ' + response.status);
    }
    const session = await fetch(base + '/api/v1/auth/login', {
      method: 'POST',
      headers: {'content-type':'application/json', origin:base},
      body: JSON.stringify(${JSON.stringify({ email, password })}),
    });
    if (!session.ok) throw new Error('Demo sign-in: HTTP ' + session.status);
  })().catch(error => { console.error(error.message); process.exit(1); });
`)

const verifyWorker = () =>
  run(
    'exec',
    '-w',
    '/workspace/apps/worker',
    name,
    'node',
    '--input-type=module',
    '-e',
    `
    import { Queue, QueueEvents } from 'bullmq';
    const connection = {host:'127.0.0.1',port:6379};
    const queue = new Queue('sellerscope-system', {connection});
    const events = new QueueEvents('sellerscope-system', {connection});
    try {
      await events.waitUntilReady();
      const job = await queue.add('standalone-smoke', {kind:'health'}, {removeOnComplete:10});
      const result = await job.waitUntilFinished(events, 10000);
      if (result.status !== 'ok') throw new Error('Worker returned an unexpected health result');
    } finally {
      await Promise.all([queue.close(), events.close()]);
    }
  `,
  )

const verifyRestore = () => {
  const postgres = (...args) => run('exec', '-u', 'postgres', name, ...args)
  const archive = '/tmp/kazlytics-standalone-check.dump'
  postgres('pg_dump', '-d', 'kazlytics', '-Fc', '-f', archive)
  postgres('createdb', 'kazlytics_recovery')
  postgres('pg_restore', '-d', 'kazlytics_recovery', '--exit-on-error', archive)
  const rows = postgres(
    'psql',
    '-d',
    'kazlytics_recovery',
    '-Atc',
    'SELECT count(*) FROM users',
  )
  if (rows !== '1')
    throw new Error('Backup restore did not preserve the fixture account')
}

try {
  start(true)
  await waitForHealth()
  verify()
  verifyWorker()
  run('exec', name, 'redis-cli', 'SET', 'standalone-smoke', 'persisted')
  run('stop', '-t', '40', name)
  run('rm', '-v', name)
  start(false)
  await waitForHealth()
  verify()
  verifyWorker()
  verifyRestore()
  if (run('exec', name, 'redis-cli', 'GET', 'standalone-smoke') !== 'persisted')
    throw new Error('Redis persistence check failed')
  console.log(
    'Single-container smoke passed, including worker jobs, backup restore and persistence after replacement.',
  )
} catch (error) {
  console.error(docker(['logs', '--tail', '65', name]).stderr)
  throw error
} finally {
  docker(['stop', '-t', '40', name])
  docker(['rm', '-fv', name])
  docker(['volume', 'rm', volume])
}
