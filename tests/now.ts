import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'

const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
})
page.setDefaultTimeout(6000)
const errors: string[] = []
page.on('pageerror', (e) => errors.push(e.message))
await page.route('https://telegram.org/js/**', (r) =>
  r.fulfill({ contentType: 'application/javascript', body: '' }),
)
const button = (name: string) => page.getByRole('button', { name, exact: true })
const click = async (name: string) => button(name).click()
const saved = () => page.locator('.sync').waitFor({ state: 'detached' })
const row = /Тяга в тренажёре с упором грудью/
const chooseRow = () => page.locator('.collapsedExercise').filter({ hasText: row }).click()
const timer = page.locator('.restSettings [role=timer]')
const weight = page.getByLabel('Вес, кг')
const reps = page.getByLabel('Повторы', { exact: true })
async function enter(kg: number, n: number, side = false) {
  await click('Записать подход')
  await weight.fill(String(kg))
  await reps.fill(String(n))
  await click(side ? 'Сохранить сторону' : 'Сохранить подход')
}
mkdirSync('test-results', { recursive: true })
try {
  const t = Date.now()
  await page.clock.setFixedTime(t)
  await page.goto(base + '/?demo=now' + t)
  await click('Начать тренировку')
  await chooseRow()
  await click('Прогресс')
  await page.getByText('Пока нет записей').waitFor()
  await click('Закрыть')
  await enter(45, 12)
  await timer.filter({ hasText: '01:30' }).waitFor()
  await saved()
  await page.clock.setFixedTime(t + 30000)
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await timer.filter({ hasText: '01:00' }).waitFor()
  await click('Записать результат · 1')
  await weight.fill('46')
  await click('Сохранить подход')
  await saved()
  assert.equal(await timer.textContent(), '01:00')
  await click('Изменить длительность отдыха')
  await click('120 сек')
  await click('Сохранить')
  await timer.filter({ hasText: '01:30' }).waitFor()
  await saved()
  await page.reload()
  await click('Продолжить тренировку')
  await timer.filter({ hasText: '01:30' }).waitFor()
  await click('Пропустить')
  await chooseRow()
  await click('По одной руке, подход 2')
  await enter(18, 10, true)
  await saved()
  assert.equal(await timer.count(), 0)
  await enter(20, 11, true)
  await timer.filter({ hasText: '02:00' }).waitFor()
  await page.clock.setFixedTime(t + 151000)
  await page.evaluate(() => window.dispatchEvent(new Event('pageshow')))
  await button('Записать подход').waitFor()
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    const box = await button('Записать подход').boundingBox()
    assert.ok(box && box.y + box.height <= 844 && box.y > 500)
  }
  await page.screenshot({ path: 'test-results/now.png', animations: 'disabled' })
  await click('Записать подход')
  assert.equal(await weight.inputValue(), '46')
  assert.equal(await reps.inputValue(), '12')
  await click('Сохранить подход')
  await page.locator('.collapsedExercise.done').filter({ hasText: row }).waitFor()
  await chooseRow()
  assert.equal(await page.locator('.activeExercise .workSet').count(), 3)
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await page.getByRole('heading', { name: '1 упражнение · 3 подхода' }).waitFor()
  await saved()
  await click('К дневнику')
  await page.getByLabel('Другой день').selectOption('A')
  await click('Начать тренировку')
  await chooseRow()
  await click('Прогресс')
  const rows = page.locator('.progressRows')
  await rows.getByText('46 кг × 12 повт. / 46 кг × 12 повт.').waitFor()
  await click('По сторонам')
  await rows.getByText('Левая · 18 кг × 10 повт.').waitFor()
  await rows.getByText('Правая · 20 кг × 11 повт.').waitFor()
  assert.doesNotMatch(await rows.innerText(), /46 кг/)
  const chart = page.locator('.progressChart')
  const plot = chart.locator('.chartPlot')
  assert.equal(await plot.locator('circle').count(), 2)
  assert.equal(await plot.locator('line[stroke-width]').count(), 0)
  await click('Закрыть')
  // Simulate older workout dates without changing the clock used for offline saves.
  await page.route('**/api/progress?*', (route) => {
    const kind = new URL(route.request().url()).searchParams.get('kind')
    const json = [3, 2, 1].map((n) => ({
      date: '2026-12-' + (n * 4 + 8),
      marks:
        kind === 'side'
          ? [
              {
                done: true,
                left: { done: true, weight: 14 + n * 2, value: 8 + n },
                right: { done: true, weight: 16 + n * 2, value: n === 2 ? undefined : 7 + n },
              },
            ]
          : kind === 'time'
            ? [{ done: true, value: 30 * n }]
            : [
                { done: true, weight: 40 + n * 2.5, value: 10 - n },
                { done: true, weight: 35, value: 11 + n },
              ],
    }))
    return route.fulfill({ json })
  })
  await page.locator('.activeExercise h3').getByText(row).click()
  await chart.getByText('47,5 кг').waitFor()
  assert.deepEqual(
    await plot
      .locator('text')
      .allTextContents()
      .then((labels) => labels.slice(-3)),
    ['12.12', '16.12', '20.12'],
  )
  await plot.getByRole('button').first().click()
  await chart.getByText('42,5 кг').waitFor()
  await click('Повторы')
  await chart.getByText('12 повт.').waitFor()
  await click('По сторонам')
  await chart.getByText('22 кг').waitFor()
  assert.equal(await plot.locator('circle').count(), 6)
  assert.equal(await plot.locator('line[stroke-width]').count(), 4)
  for (const width of [320, 390]) {
    await page.setViewportSize({ width, height: 844 })
    assert.equal(
      await page.locator('dialog[open]').evaluate((el) => el.scrollWidth > el.clientWidth),
      false,
    )
    await page.screenshot({ path: 'test-results/chart-' + width + '.png', animations: 'disabled' })
  }
  await click('Повторы')
  await plot.getByRole('button').nth(1).click()
  assert.equal(await plot.locator('circle').count(), 5)
  assert.equal(await plot.locator('line[stroke-width]').count(), 2)
  await chart.getByText('—', { exact: true }).waitFor()
  await click('Закрыть')
  await page.locator('.collapsedExercise').filter({ hasText: 'Планка' }).click()
  await click('Прогресс')
  await chart.getByText('90 сек').waitFor()
  await click('Вес')
  await chart.getByText('Вес не указан').waitFor()
  assert.deepEqual(errors, [])
  console.log('Сейчас, отдых, возврат, подсказки и прогресс по сторонам OK')
} catch (err) {
  await page.screenshot({ path: 'test-results/now-error.png' })
  throw err
} finally {
  await browser.close()
}
