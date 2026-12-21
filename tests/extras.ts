import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const executablePath =
  process.env.CHROMIUM ||
  (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined)
const browser = await chromium.launch({ executablePath })
const base = process.env.BASE_URL || 'http://127.0.0.1:5173'
const url = base + '/?demo=extras' + Date.now()
const page = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
})
page.setDefaultTimeout(9000)
const errors: string[] = []
page.on('pageerror', (e) => errors.push(String(e)))
const btn = (name: string) => page.getByRole('button', { name, exact: true }).first()
const click = (s: string) => btn(s).click()
const text = (s: string) => page.getByText(s, { exact: true }).first().waitFor()
const saved = () => page.locator('.sync').waitFor({ state: 'detached' })
mkdirSync('test-results', { recursive: true })
await page.addInitScript('window.__name=fn=>fn')
const dialog = page.locator('dialog[open]').last()
const shot = async (name: string) => {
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
  await page.screenshot({ path: 'test-results/' + name + '.png' })
}
const posts: string[] = []
page.on('request', (req) => {
  if (req.method() === 'POST') posts.push(req.postData() || '')
})
try {
  await page.goto(url)
  await click('Питание')
  await click('Задать цели КБЖУ')
  await dialog.locator('.macroInputs input').first().fill('2100')
  await click('Сохранить цели')
  await click('Предыдущий день')
  await click('Добавить приём пищи')
  await click('Продукты')
  await click('Избранное · Рис сухой')
  await text('Избранное')
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await page.evaluate(() => document.fonts.ready.then(() => true))
  const fixture = async (dish = false) => ({
    name: 'demo.png',
    mimeType: 'image/png',
    buffer: Buffer.from(
      await page.evaluate((dish) => {
        const c = document.createElement('canvas')
        c.width = 950
        c.height = 620
        const ctx = c.getContext('2d')!
        ctx.fillStyle = 'white'
        ctx.fillRect(0, 0, c.width, c.height)
        if (dish) {
          ctx.fillStyle = '#edb359'
          ctx.beginPath()
          ctx.arc(475, 310, 264, 0, Math.PI * 2)
          ctx.fill()
          ctx.fillStyle = '#c13b16'
          for (let i = 0; i < 8; i++) {
            ctx.beginPath()
            ctx.arc(475 + 160 * Math.sin(i * 0.785), 310 + 160 * Math.cos(i * 0.785), 39, 0, Math.PI * 2)
            ctx.fill()
          }
        } else {
          ctx.fillStyle = 'black'
          ctx.font = '64px "Adwaita Sans"'
          ;['На 100 г', 'Белки 12 г', 'Жиры 8 г', 'Углеводы 7 г', 'Энергия 148 ккал'].forEach(
            (line, i) => ctx.fillText(line, 55, 100 + i * 108),
          )
        }
        return c.toDataURL().split(',')[1]
      }, dish),
      'base64',
    ),
  })
  await click('Фото этикетки')
  await dialog.locator('input[type=file]').setInputFiles(await fixture())
  await dialog.locator('.macroInputs').waitFor({ timeout: 60000 })
  await shot('label')
  const numbers = await dialog
    .locator('.macroInputs input')
    .evaluateAll((nodes) => nodes.map((el) => (el as HTMLInputElement).value))
  assert.equal(numbers[0], '148')
  await dialog.locator('.macroInputs input').last().fill('7')
  await page.getByPlaceholder('Введите или уточните название').fill('Демо')
  await page.getByLabel('Порция, г').fill('150')
  await dialog
    .locator('.values')
    .filter({ hasText: /222 ккал.*У 10,5 г/ })
    .waitFor()
  await click('Добавить позицию')
  await click('Фото блюда')
  await dialog.locator('input[type=file]').setInputFiles(await fixture(true))
  await dialog.locator('.macroInputs').waitFor({ timeout: 60000 })
  await shot('dish')
  assert.equal(await dialog.locator('.chips button').count(), 3)
  await dialog.locator('.chips button').first().click()
  await page.getByPlaceholder('Введите или уточните название').fill('Рис варёный')
  await dialog.locator('.line').first().click()
  await click('Добавить позицию')
  await click('Сохранить как набор')
  await page.getByLabel('Название набора').fill('Перекус')
  await click('Сохранить набор')
  await click('Сохранить')
  await saved()
  await click('Сегодня')
  await page.getByRole('button', { name: /Скопировать за/ }).click()
  await click('Скопировать выбранное')
  await saved()
  await page
    .locator('.goalTable')
    .filter({ hasText: /Осталось.*1\s?748/ })
    .waitFor()
  await click('Добавить приём пищи')
  await dialog.locator('summary').filter({ hasText: 'Мои наборы' }).click()
  await dialog.getByRole('button', { name: /^Перекус/ }).click()
  await dialog.locator('.values').filter({ hasText: '352 ккал' }).last().waitFor()
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await click('Аналитика')
  await click('Тело')
  await click('Замер')
  await dialog.getByLabel('Вес, кг').fill('75')
  await click('Сохранить замер')
  await saved()
  await page.locator('.trend').filter({ hasText: '75 кг' }).waitFor()
  const photo = page.locator('input[type=file]')
  await photo.setInputFiles(await fixture(true))
  await page.locator('.comparison img').waitFor()
  await page.getByLabel('Дата фото').fill('2025-01-03')
  await photo.setInputFiles(await fixture())
  await page.getByLabel('Сравнить фотографии').fill('71')
  await shot('body')
  assert.ok(!posts.some((body) => body.length > 20000 || /data:image|iVBOR/.test(body)))
  await click('Дневник')
  await click('Начать тренировку')
  await click('Действия')
  await click('Отдых, заметка и суперсет')
  await page.getByLabel('Моя заметка').fill('Сиденье на делении 4')
  await page.getByLabel('Отдых, сек').fill('73')
  await dialog.locator('summary').click()
  await dialog.getByLabel('Подход 2').selectOption('drop')
  await shot('options')
  await click('Сохранить настройки')
  await text('Сиденье на делении 4')
  await click('Записать подход')
  await page.getByLabel('Вес, кг').fill('50')
  await page.getByLabel('Повторы', { exact: true }).fill('10')
  await dialog.locator('summary').click()
  await page.getByLabel('RPE · усилие').selectOption('8')
  await shot('effort')
  await click('Сохранить подход')
  await saved()
  assert.equal(await page.locator('.restSettings [role=timer]').count(), 0)
  await click('Записать подход')
  await page.getByLabel('Вес, кг').fill('40')
  await page.getByLabel('Повторы', { exact: true }).fill('8')
  await click('Сохранить подход')
  await page.locator('.restSettings [role=timer]').filter({ hasText: /01:1/ }).waitFor()
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await saved()
  await click('Карточка для истории')
  await page.locator('.storyPreview').waitFor()
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await click('Аналитика')
  await page.locator('.heat').waitFor()
  await shot('analytics')
  await click('Итоги месяца')
  await page.locator('.storyPreview').waitFor()
  await shot('report')
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await click('Профиль')
  await click('Тёмная')
  await click('Мятный')
  await saved()
  await page.reload()
  await click('Аналитика')
  await page.locator('html[data-theme=dark][data-accent=mint] .heat').waitFor()
  await shot('analytics-dark')
  await click('Рекорды')
  await page.getByText('50 кг', { exact: true }).first().waitFor()
  await click('Прогресс')
  for (const value of ['1', '3', '12', 'all']) {
    await page.getByLabel('Период прогресса').selectOption(value)
    await page.locator('.chartValues').filter({ hasText: '50 кг' }).waitFor()
  }
  await dialog.getByRole('button', { name: 'Закрыть' }).click()
  await click('Тело')
  await page.getByLabel('Сравнить фотографии').waitFor()
  await click('Дневник')
  await shot('dark-home')
  await page.setViewportSize({ width: 320, height: 680 })
  await shot('narrow-home')
  await page.goto(url + 'new')
  await click('Аналитика')
  await click('Тело')
  await text('До и после')
  assert.equal(await page.locator('.comparison').count(), 0)
  assert.equal(await page.locator('.trend').count(), 0)
  assert.deepEqual(errors, [])
  console.log('OK · OCR, классификация и правка, набор, замеры, таймер, дроп-сет, рекорды, отчёты, тема')
} catch (error) {
  console.error(errors, (await page.locator('body').innerText()).slice(-450))
  await page.screenshot({ path: 'test-results/extras-error.png' })
  throw error
} finally {
  await browser.close()
}
