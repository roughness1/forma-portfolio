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
const card = page
  .locator('section.panel')
  .filter({ has: page.getByRole('heading', { name: /Тяга в тренажёре с упором грудью/ }) })
const button = (name: string) => card.getByRole('button', { name, exact: true })
const click = (name: string) => page.getByRole('button', { name, exact: true }).click()
const saved = () => page.locator('.sync').waitFor({ state: 'detached' })
const resume = async () => {
  await saved()
  await page.reload()
  await click('Продолжить тренировку')
  await click('Список')
  await card.waitFor()
}
const input = async (label: string, kg: number, reps: number, hint?: string) => {
  await button('Записать результат · ' + label).click()
  if (hint) await page.getByRole('button', { name: 'Подставить · ' + hint, exact: true }).waitFor()
  await page.getByLabel('Вес, кг').fill(String(kg))
  await page.getByLabel('Повторы', { exact: true }).fill(String(reps))
  await click(label.includes('·') ? 'Сохранить сторону' : 'Сохранить подход')
}
const summary = async (label: string) => {
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await page.getByRole('heading', { name: label, exact: true }).waitFor()
  await saved()
}
const checkLine = (s: string) => page.getByText(s, { exact: true }).waitFor()
mkdirSync('test-results', { recursive: true })
try {
  await page.goto(base + '/?demo=mixed' + Date.now())
  await click('Начать тренировку')
  await click('Список')
  await input('1', 45, 12)
  await button('По одной руке, подход 2').click()
  await input('Левая · 2', 18, 10, '10 на сторону')
  await input('Правая · 2', 20, 11, '10 на сторону')
  await input('3', 50, 8, '45 кг × 12 повт.')
  await card.locator('.addSet').click()
  assert.equal(await button('Двумя руками, подход 4').getAttribute('aria-pressed'), 'true')
  await button('Удалить подход 4').click()
  await resume()
  assert.equal(await card.locator('.workSet').count(), 3)
  for (const [k, label] of ['Двумя руками', 'По одной руке', 'Двумя руками'].entries()) {
    assert.equal(await button(label + ', подход ' + (k + 1)).getAttribute('aria-pressed'), 'true')
  }
  for (const result of ['45 кг × 12 повт.', '18 кг × 10 повт.', '20 кг × 11 повт.', '50 кг × 8 повт.'])
    await card.getByText(result, { exact: true }).waitFor()
  for (const width of [320, 375, 430, 390]) {
    await page.setViewportSize({ width, height: 844 })
    await page.evaluate(() => document.fonts.ready)
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
    assert.equal(
      await card
        .locator('button')
        .evaluateAll((nodes) => nodes.some((n) => n.scrollWidth > n.clientWidth + 1)),
      false,
    )
    await card.screenshot({ path: 'test-results/mixed-' + width + '.png', animations: 'disabled' })
  }
  await button('Двумя руками, подход 2').click()
  await page
    .locator('dialog')
    .getByText(/Левая · 18 кг.*Правая · 20 кг/)
    .waitFor()
  await click('Отмена')
  await button('Удалить подход 1').click()
  await page.locator('dialog').getByText('45 кг × 12 повт.').waitFor()
  await click('Отмена')
  await card.locator('.addSet').click()
  await input('4', 60, 9, '50 кг × 8 повт.')
  await button('По одной руке, подход 4').click()
  await click('Сбросить и сменить режим')
  await input('Левая · 4', 22, 10, '18 кг × 10 на сторону')
  await input('Правая · 4', 23, 11, '20 кг × 11 на сторону')
  await button('Удалить подход 4').click()
  await click('Удалить подход')
  await summary('1 упражнение · 3 подхода')
  const joint = '1. Двумя руками · 45 кг × 12 повт.'
  const paired = '2. По одной руке · Левая · 18 кг × 10 повт. / Правая · 20 кг × 11 повт.'
  await checkLine(joint)
  await checkLine(paired)
  await checkLine('3. Двумя руками · 50 кг × 8 повт.')
  await click('Середина спины')
  await page
    .getByText(/Тяга одной рукой в тренажёре с упором грудью/)
    .first()
    .waitFor()
  await page.reload()
  await click('История')
  await page.locator('.historyRow .grow').first().click()
  await checkLine(joint)
  await checkLine(paired)
  await click('К дневнику')
  await page.getByLabel('Другой день').selectOption('A')
  await click('Начать тренировку')
  await click('Список')
  assert.equal(await card.locator('.workSet').count(), 3)
  assert.equal(await card.locator('.pair').count(), 0)
  await input('1', 46, 11, '50 кг × 8 повт.')
  await button('Отметить подход 2').click()
  await button('По одной руке, подход 3').click()
  await input('Левая · 3', 19, 7, '18 кг × 10 на сторону')
  await resume()
  await summary('1 упражнение · 2 подхода · 1 частичный подход')
  await checkLine('3. По одной руке · Левая · 19 кг × 7 повт. · частичный подход')
  assert.deepEqual(errors, [])
  console.log(
    'Смешанные подходы, добавление, удаление, отмена, подсказки, перезагрузка, история и частичный итог OK',
  )
} catch (e) {
  await page.screenshot({ path: 'test-results/mixed-failed.png' })
  console.log(errors)
  throw e
} finally {
  await browser.close()
}
