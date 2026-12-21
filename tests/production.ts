import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import { sign } from './sign'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
try {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true })
  const initData = sign(Date.now())
  await page.route('https://telegram.org/js/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.Telegram={WebApp:{ready(){},expand(){},initData:' + JSON.stringify(initData) + '}}',
    }),
  )
  await page.goto('http://127.0.0.1:8791/?demo=ignored')
  await page.getByText('Начать тренировку').click({ timeout: 5000 })
  await page.getByRole('button', { name: 'Отметить подход 1' }).first().click()
  await page.locator('.sync').waitFor({ state: 'detached' })
  await page.reload()
  await page.getByText('Продолжить тренировку').click({ timeout: 5000 })
  await page.getByRole('button', { name: 'Снять отметку 1' }).first().waitFor({ timeout: 5000 })
  const web = await browser.newPage({ viewport: { width: 1366, height: 900 } })
  await web.route('https://telegram.org/js/**', (route) =>
    route.fulfill({ contentType: 'application/javascript', body: '' }),
  )
  await web.goto('http://127.0.0.1:8791/?demo=ignored')
  await web.getByText('Войти через Telegram').waitFor({ timeout: 5000 })
  await web.locator('.counter [data-frame]').first().waitFor({ state: 'detached' })
  await web.screenshot({ animations: 'disabled', path: 'test-results/signin.png' })
  await web.getByText('Войти через Telegram').click()
  await web.getByText('Вход через Telegram ещё не настроен.').waitFor({ timeout: 5000 })
  await web.goto('http://127.0.0.1:8791/?login=out')
  await web.getByText('Вы вышли из дневника.').waitFor({ timeout: 5000 })
  const manifest = await (await web.request.get('http://127.0.0.1:8791/manifest.webmanifest')).json()
  if (manifest.display !== 'standalone') throw Error('PWA mode')
  for (const entry of manifest.icons) {
    if (
      !(await web.request.get('http://127.0.0.1:8791' + entry.src))
        .headers()
        ['content-type'].startsWith('image/png')
    )
      throw Error('PWA icon')
  }
  console.log('Production UI + SDK mock + local D1 OK')
} finally {
  await browser.close()
}
