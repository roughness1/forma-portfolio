import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
const dir = mkdtempSync(tmpdir() + '/forma-ci-')
const env = {
  ...process.env,
  PORT: '0',
  FORMA_DB: dir + '/ui.sqlite',
  LOCAL_WORKER: '0',
  OFF_CONTACT: '',
}
const server = spawn(process.execPath, ['--import', 'tsx', 'server/local.ts'], {
  env,
  stdio: ['ignore', 'pipe', 'inherit'],
})
try {
  const port = await new Promise((resolve, reject) => {
    const timeout = setTimeout(() => reject(new Error('Локальный сервер недоступен')), 20000)
    server.once('exit', () => {
      clearTimeout(timeout)
      reject(new Error('Сервер остановлен'))
    })
    server.stdout.on('data', (data) => {
      const port = data.toString().match(/127\.0\.0\.1:(\d+)/)?.[1]
      if (port) {
        clearTimeout(timeout)
        resolve(port)
      }
    })
  })
  for (const file of [
    'browser',
    'features',
    'scanner',
    'web',
    'motion',
    'sets',
    'now',
    'extras',
    'programs',
  ]) {
    const child = spawn(process.execPath, ['--import', 'tsx', 'tests/' + file + '.ts'], {
      stdio: 'inherit',
      env: { ...env, BASE_URL: 'http://127.0.0.1:' + port },
    })
    const [code] = await once(child, 'exit')
    if (code !== 0) throw Error('Не пройден ' + file)
  }
} finally {
  server.kill()
}
