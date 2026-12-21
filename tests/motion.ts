import { chromium } from 'playwright'
import { existsSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  reducedMotion: 'no-preference',
})
page.setDefaultTimeout(6000)
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
const click = (name: string) => page.getByRole('button', { name, exact: true }).first().click()
const events = () => page.evaluate(() => (window as any).events as string[])
const still = async () => {
  await page.locator('.counter [data-frame]').first().waitFor({ state: 'detached' })
  await page.evaluate(async () => {
    await Promise.all(
      document
        .getAnimations()
        .filter((a) => a.effect?.getTiming().iterations !== Infinity)
        .map((a) => a.finished.catch(() => {})),
    )
  })
}
async function swipe(distance: number) {
  const box = await page.locator('dialog[open] .sheetHeader').last().boundingBox()
  assert.ok(box)
  const x = box.x + box.width / 2,
    y = box.y + 12
  const touch = await page.context().newCDPSession(page)
  try {
    await touch.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x, y }] })
    await touch.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [{ x, y: y + distance }],
    })
    await touch.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
  } finally {
    await touch.detach()
  }
}
async function aligned() {
  await still()
  const active = await page.locator('nav .current').boundingBox()
  const indicator = await page.locator('.tabIndicator').boundingBox()
  assert.ok(
    active &&
      indicator &&
      Math.abs(active.x - indicator.x) <= 1 &&
      Math.abs(active.width - indicator.width) <= 1,
  )
}
try {
  await page.addInitScript('window.__name = fn => fn')
  await page.addInitScript(() => {
    const events: string[] = []
    const log = (name: string) => events.push(name)
    Object.assign(window, {
      events,
      Telegram: {
        WebApp: {
          initData: 'host-simulation',
          isVersionAtLeast: () => true,
          HapticFeedback: {
            impactOccurred: log,
            notificationOccurred: log,
            selectionChanged: () => log('selection'),
          },
          isVerticalSwipesEnabled: true,
          disableVerticalSwipes: () => log('lock'),
          enableVerticalSwipes: () => log('unlock'),
        },
      },
    })
    document.addEventListener('animationstart', (e) => log(e.animationName))
  })
  await page.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + '/?demo=motion' + Date.now())
  await click('Задать цель')
  await page.getByLabel('Цель, мл').fill('750')
  await click('Сохранить')
  await still()
  assert.ok((await events()).includes('floatWeight'))
  const y = await page.locator('.quickWater').evaluate((el) => el.getBoundingClientRect().top)
  await click('+250 мл')
  const sampled = await page.locator('.water').evaluate((el) => ({
    number: el.querySelector('[data-frame]')?.getAttribute('data-frame'),
    y: el.querySelector('.quickWater')!.getBoundingClientRect().top,
  }))
  assert.ok(sampled.number && Number(sampled.number) < 250)
  assert.ok(Math.abs(sampled.y - y) < 1, JSON.stringify({ y, sampled }))
  await click('+500 мл')
  await page.locator('.goalCheck').waitFor()
  await still()
  assert.equal(await page.locator('.water progress').getAttribute('value'), '750')
  assert.equal(await page.locator('.water .counter').textContent(), '750')
  assert.deepEqual(
    (await events()).filter((x) => ['light', 'success'].includes(x)),
    ['light', 'success'],
  )
  await page.screenshot({ path: 'test-results/motion-goal.png' })
  await click('Питание')
  await page.locator('.foodSummary').waitFor()
  await aligned()
  await click('Добавить приём пищи')
  await page.getByLabel('Калории, ккал').fill('381')
  await click('Продукты')
  await still()
  await swipe(22)
  await still()
  assert.equal(await page.locator('dialog[open]').count(), 2)
  await swipe(135)
  await page.locator('dialog[open]').nth(1).waitFor({ state: 'detached' })
  assert.equal(await page.getByLabel('Калории, ккал').inputValue(), '381')
  await page.keyboard.press('Escape')
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(
    (await events()).filter((x) => ['lock', 'unlock'].includes(x)),
    ['lock', 'unlock', 'lock', 'unlock'],
  )
  await click('Дневник')
  await click('Начать тренировку')
  await click('Отметить подход 1')
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await page.locator('.successBadge').waitFor()
  await still()
  await page.screenshot({ path: 'test-results/motion-finish.png' })
  const played = await events()
  for (const effect of ['checkStroke', 'muscle', 'celebrate', 'selection'])
    assert.ok(played.includes(effect), effect)
  await click('История')
  await page.locator('main .historyRow .grow').first().click()
  assert.equal(await page.locator('.successBadge').count(), 0)
  await page.setViewportSize({ width: 1366, height: 900 })
  await click('Программы')
  await aligned()
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await click('Дневник')
  await click('+250 мл')
  assert.equal((await page.locator('.water .counter').textContent())?.replace(/\s/g, ''), '1000')
  assert.equal(await page.locator('[data-frame]').count(), 0)
  assert.equal(await page.evaluate(() => document.getAnimations().length), 0)
  assert.deepEqual(
    (await events()).filter((x) => ['light', 'success'].includes(x)),
    ['light', 'success', 'light', 'success'],
  )
  await page.setViewportSize({ width: 375, height: 720 })
  await click('Ещё')
  await swipe(140)
  await page.locator('dialog').waitFor({ state: 'detached' })
  assert.deepEqual(errors, [])
  console.log('Анимации, быстрые нажатия, жесты, Telegram-отклик и уменьшение движения OK')
} finally {
  await browser.close()
}
