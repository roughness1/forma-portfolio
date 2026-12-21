import { chromium, type Page } from 'playwright'
import { existsSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { api } from '../server/api'
import { sqlite } from '../server/sqlite'
import { sign } from './sign'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
const db = sqlite(),
  origin = 'https://forma.test',
  secret = crypto.randomUUID()
const hash = createHash('sha256').update(secret).digest('base64url')
async function session(owner: string) {
  await db.run(
    'INSERT OR REPLACE INTO browser_sessions VALUES (?,?,?,?,?)',
    hash,
    owner,
    'Демо',
    null,
    Date.now() + 60000,
  )
}
async function client(telegram: boolean) {
  const page = await browser.newPage({
    viewport: telegram ? { width: 390, height: 844 } : { width: 1366, height: 900 },
    locale: 'ru-RU',
  })
  page.setDefaultTimeout(5000)
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url())
    if (url.hostname === 'telegram.org')
      return route.fulfill({
        contentType: 'application/javascript',
        body: telegram
          ? 'window.Telegram={WebApp:{ready(){},expand(){},initData:' + JSON.stringify(sign(7)) + '}}'
          : '',
      })
    if (url.origin !== origin) return route.abort()
    if (!url.pathname.startsWith('/api/'))
      return route.fulfill({ path: 'dist' + (url.pathname === '/' ? '/index.html' : url.pathname) })
    const res = await api(
      new Request(url, { headers: await req.allHeaders(), body: req.postData(), method: req.method() }),
      { CLOSED: '0', BOT_TOKEN: 'test-only-fake' },
      db,
    )
    await route.fulfill({
      status: res.status,
      headers: Object.fromEntries(res.headers),
      body: await res.text(),
    })
  })
  if (!telegram)
    await page.context().addCookies([
      {
        name: '__Host-forma',
        value: secret,
        url: origin,
        secure: true,
        httpOnly: true,
        sameSite: 'Lax',
      },
    ])
  await page.goto(origin)
  return page
}
const click = (p: Page, s: string) => p.getByRole('button', { name: s, exact: true }).first().click()
const saved = (p: Page) => p.locator('.sync').waitFor({ state: 'detached' })
try {
  const tg = await client(true)
  await click(tg, 'Начать тренировку')
  await click(tg, 'Отметить подход 1')
  await click(tg, 'По одной ноге, подход 2')
  await click(tg, 'Левая сторона, подход 2')
  await click(tg, 'Добавить подход')
  await saved(tg)
  await session('7')
  const web = await client(false)
  await click(web, 'Продолжить тренировку')
  await web.getByRole('button', { name: 'Снять отметку 1' }).first().waitFor()
  await web.getByRole('button', { name: 'Отметить подход 4' }).first().waitFor()
  await web.getByText('1 подход · 1 частичный подход', { exact: true }).waitFor()
  await click(web, 'Правая сторона, подход 2')
  await click(web, 'Удалить подход 4')
  await click(web, 'Завершить тренировку')
  await click(web, 'Сохранить результат')
  await saved(web)
  await tg.reload()
  await click(tg, 'История')
  await tg
    .getByText(/2 подхода/)
    .first()
    .waitFor()
  await tg.locator('.historyRow .grow').click()
  await tg.getByText(/2\. По одной ноге · Левая · Выполнено \/ Правая · Выполнено/).waitFor()
  await click(tg, 'История')
  await click(web, 'К дневнику')
  await click(web, '+500 мл')
  await saved(web)
  await web.evaluate(() => document.fonts.ready)
  await web.locator('.counter [data-frame]').first().waitFor({ state: 'detached' })
  await web.screenshot({ animations: 'disabled', path: 'test-results/web.png' })
  await click(web, 'История')
  await web.getByRole('button', { name: /Удалить тренировку ·/ }).click()
  await click(web, 'Отмена')
  await web.locator('.historyRow .grow').click()
  await click(web, 'Удалить тренировку')
  await click(web, 'Удалить из истории')
  await saved(web)
  await web.getByText('Здесь появятся завершённые тренировки').waitFor()
  await tg.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await tg.getByText('Здесь появятся завершённые тренировки').waitFor()
  await tg.reload()
  await click(tg, 'История')
  await tg.getByText('Здесь появятся завершённые тренировки').waitFor()
  await click(web, 'Профиль')
  await click(web, 'Выйти')
  await web.getByText('Вы вышли из дневника.').waitFor()
  assert.equal((await db.all('select * from browser_sessions')).length, 0)
  await session('8')
  await web.context().addCookies([
    {
      name: '__Host-forma',
      value: secret,
      url: origin,
      secure: true,
      httpOnly: true,
      sameSite: 'Lax',
    },
  ])
  await web.goto(origin)
  await click(web, 'История')
  await web.getByText('Здесь появятся завершённые тренировки').waitFor()
  // Legacy snapshot without a set mode, including a joint mark for a one-sided plan.
  const [exercise] = await db.all<{ payload: string }>(
    'SELECT payload FROM exercises WHERE id=?',
    'single_chest_row',
  )
  const id = crypto.randomUUID()
  const old = {
    id,
    name: 'Старая тренировка',
    program: 'full',
    programName: 'Фулл бади A/B/C',
    day: 'A',
    date: '2025-11-11',
    start: 100000,
    end: 220000,
    breaks: 0,
    ms: 120000,
    met: 3.5,
    items: [
      {
        exercise: JSON.parse(exercise.payload),
        plan: { ex: 'single_chest_row', kind: 'side', count: 1, min: 10, note: '' },
        marks: [{ done: true, weight: 16, value: 10 }],
      },
    ],
  }
  await db.run('INSERT INTO history VALUES(?,?,?,?)', '8', id, 0, JSON.stringify(old))
  await web.reload()
  await click(web, 'История')
  await web.locator('.historyRow .grow').click()
  await web.getByText('1. По одной руке · 16 кг × 10 на сторону', { exact: true }).waitFor()
  await db.run('UPDATE browser_sessions SET expires=0')
  await web.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await web.getByText(/Сессия истекла/).waitFor()
  console.log('Два клиента, аккаунты, выход и истечение сессии OK')
} finally {
  await browser.close()
}
