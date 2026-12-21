import { execFileSync } from 'node:child_process'
import { existsSync } from 'node:fs'
const args = process.argv.slice(2)
if (args.length !== 1 || !['check', 'production'].includes(args[0])) {
  console.error(
    'Укажите окружение. pnpm deploy check для локальной проверки или pnpm deploy production для публикации.',
  )
  process.exit(2)
}
const production = args[0] === 'production'
if (production && !existsSync('wrangler.jsonc')) throw Error('Не найден рабочий wrangler.jsonc')
const run = (...args) =>
  execFileSync(process.execPath, [process.env.npm_execpath, ...args], { stdio: 'inherit' })
run('run', 'check')
run('run', 'test:ui')
if (production) {
  // Schema changes always require a separate, deliberate migration after a backup.
  run('exec', 'wrangler', 'deploy', '--config', 'wrangler.jsonc')
} else
  run(
    'exec',
    'wrangler',
    'deploy',
    '--dry-run',
    '--config',
    'wrangler.example.jsonc',
    '--outdir',
    '.local/worker-check',
  )
