import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { api } from '../server/api'
import { sqlite } from '../server/sqlite'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
const origin = 'https://forma.test'
const db = sqlite()
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
})
page.setDefaultTimeout(7500)
const errors: string[] = []
page.on('pageerror', (err) => errors.push(err.message))
await page.route('**/*', async (route) => {
  const req = route.request(),
    url = new URL(req.url())
  if (url.hostname === 'telegram.org')
    return route.fulfill({
      contentType: 'application/javascript',
      body: 'window.Telegram={WebApp:{ready(){},expand(){},initData:"demo"}}',
    })
  if (url.origin !== origin) return route.abort()
  if (!url.pathname.startsWith('/api/'))
    return route.fulfill({ path: 'dist' + (url.pathname === '/' ? '/index.html' : url.pathname) })
  const res = await api(
    new Request(url, { headers: await req.allHeaders(), body: req.postData(), method: req.method() }),
    { CLOSED: '0' },
    db,
    { owner: 'demo', user: '1' },
  )
  return route.fulfill({
    status: res.status,
    headers: Object.fromEntries(res.headers),
    body: await res.text(),
  })
})
const btn = (name: string) => page.getByRole('button', { name, exact: true })
const click = (name: string) => btn(name).click()
const saved = () => page.locator('.sync').waitFor({ state: 'detached' })
const name = 'Фулл бади A/B/C'
const trash = 'Удалить программу · '
const shot = async (label: string) => {
  await page.evaluate(async () => {
    await document.fonts.ready
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
  })
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
  await page.screenshot({ path: 'test-results/programs-' + label + '.png' })
}
const create = async (title: string) => {
  await click('Новая программа')
  await page.getByLabel('Название программы').fill(title)
  await click('Сохранить')
  await saved()
}
mkdirSync('test-results', { recursive: true })
try {
  await page.goto(origin)
  for (const theme of ['light', 'dark']) {
    await page.locator('html[data-theme=' + theme + '] .hero').waitFor()
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 })
      const avatar = page.locator('header .profile')
      assert.equal(await avatar.innerText(), '1')
      assert.equal(await page.locator('header').getByText('1', { exact: true }).count(), 1)
      const circle = await avatar.locator('b').evaluate((el) => {
        const css = getComputedStyle(el)
        return [css.width, css.height, css.borderRadius, css.backgroundImage]
      })
      assert.deepEqual(circle.slice(0, 3), ['34px', '34px', '50%'])
      assert.match(circle[3], /linear-gradient/)
      await shot(theme + '-' + width)
    }
    await click('Профиль')
    await page.getByRole('heading', { name: 'Профиль', exact: true }).waitFor()
    if (theme === 'light') await click('Тёмная')
    await click('Дневник')
  }
  await click('Начать тренировку')
  await btn('Отметить подход 1').first().click()
  await saved()
  await click('Программы')
  await click(trash + name)
  await page.getByText('Сначала завершите тренировку', { exact: true }).waitFor()
  assert.equal(await btn('Удалить').count(), 0)
  await click('Открыть тренировку')
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await saved()
  await click('Программы')
  await create('Силовая')
  await click(trash + name)
  await page.getByRole('dialog').getByText(name, { exact: true }).waitFor()
  await click('Отмена')
  await page.reload()
  await click('Программы')
  await btn(trash + name).waitFor()
  assert.equal(await page.locator('.programActions').count(), 2)
  await page.setViewportSize({ width: 320, height: 740 })
  await shot('cards-320')
  await page.setViewportSize({ width: 390, height: 844 })
  await shot('cards')
  await click(trash + name)
  await shot('confirm')
  await click('Удалить')
  await saved()
  await page.locator('.panel').filter({ hasText: 'Силовая' }).getByText('Активна').waitFor()
  await click(trash + 'Силовая')
  await click('Удалить')
  await saved()
  await page.getByText(/Пока нет программ/).waitFor()
  await page.reload()
  await btn('К программам').waitFor()
  assert.equal(await btn('Начать тренировку').count(), 0)
  await shot('empty')
  await click('История')
  await page.locator('.historyRow .grow').click()
  await page.getByText(/Фулл бади A\/B\/C/).waitFor()
  await page.getByRole('heading', { name: '1 упражнение · 1 подход' }).waitFor()
  await click('К дневнику')
  await click('К программам')
  assert.equal(await page.locator('.programActions').count(), 0)
  await create('Возвращение')
  await page.reload()
  await page.locator('.hero').getByText('Возвращение').waitFor()
  await click('Начать тренировку')
  await btn('Завершить тренировку').waitFor()
  assert.deepEqual(errors, [])
  console.log(
    'Аватар в двух темах, защита, отмена, смена программы, история и пустой список после перезагрузки OK',
  )
} finally {
  await browser.close()
}
