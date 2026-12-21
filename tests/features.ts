import { sign } from './sign'
import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM ||
    (existsSync('/usr/bin/chromium-browser') ? '/usr/bin/chromium-browser' : undefined),
})
const p = await browser.newPage({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  locale: 'ru-RU',
  timezoneId: 'Europe/Moscow',
})
const worker = process.env.LOCAL_WORKER === '1'
const url = worker
  ? 'http://127.0.0.1:8791/'
  : (process.env.BASE_URL || 'http://127.0.0.1:5173') + '/?demo=feat' + Date.now()
if (worker) {
  const initData = sign(Date.now())
  await p.route('https://telegram.org/js/**', (route) =>
    route.fulfill({
      contentType: 'application/javascript',
      body: 'window.Telegram={WebApp:{ready(){},expand(){},initData:' + JSON.stringify(initData) + '}}',
    }),
  )
}
p.setDefaultTimeout(4500)
const errors: string[] = []
p.on('pageerror', (e) => errors.push(String(e)))
const btn = (name: string) => p.getByRole('button', { name, exact: true }).first()
const click = (s: string) => btn(s).click()
const wait = (s: string) => p.getByText(s, { exact: true }).first().waitFor()
const fill = (s: string, t: string) => p.getByLabel(s, { exact: true }).last().fill(t)
const saved = () => p.locator('.sync').waitFor({ state: 'detached' })
const top = () => p.locator('dialog[open]').last()
const line = (s: string) => top().locator('.line').filter({ hasText: s }).first().click()
const center = async (n: number) =>
  assert.equal((await p.locator('.ring strong').innerText()).replace(/\s/g, ''), String(n))
mkdirSync('test-results', { recursive: true })
async function capture(n: string) {
  await p.evaluate(() => document.fonts.ready)
  await p.locator('.counter [data-frame]').first().waitFor({ state: 'detached' })
  await p.screenshot({ animations: 'disabled', path: 'test-results/' + n + '.png' })
  assert.equal(await p.evaluate(() => document.documentElement.scrollWidth > innerWidth), false)
}
try {
  await p.clock.install()
  await p.goto(url)
  await click('Задать цель')
  await fill('Цель, мл', '2000')
  await click('Сохранить')
  await click('+250 мл')
  await click('+500 мл')
  await saved()
  await p.reload()
  await p.getByText(/750 из 2.000 мл/).waitFor()
  await capture('water')
  const quick = await btn('+500 мл').boundingBox(),
    nav = await p.locator('nav').boundingBox()
  assert.ok(quick && nav && quick.y + quick.height < nav.y)
  await click('Ещё')
  await click('Исправить воду')
  await fill('Объём, мл', '1750')
  await click('Сохранить')
  await click('Ещё')
  await click('Удалить воду')
  await click('Закрыть')
  await saved()
  await p.getByText(/250 из 2.000 мл/).waitFor()
  await click('Питание')
  await click('Добавить приём пищи')
  await fill('Калории, ккал', '400')
  await click('Сохранить')
  await center(400)
  await wait('Нет данных БЖУ для диаграммы')
  assert.equal(await p.locator('.ring circle[stroke-dasharray]').count(), 0)
  assert.deepEqual(await p.locator('.legend b').allTextContents(), ['—', '—', '—'])
  await click('Добавить приём пищи')
  await click('Продукты')
  await line('Рис варёный')
  await fill('Вес, г', '150')
  await click('Продукты')
  await line('Банан')
  await click('Сохранить')
  await center(684)
  await p.getByText(/По записям с БЖУ/).waitFor()
  await p.locator('main .panel.row').filter({ hasText: 'Банан' }).getByRole('button').click()
  await fill('Вес, г', '200')
  await click('Удалить позицию')
  await click('Сохранить')
  await center(578)
  await click('Добавить приём пищи')
  await click('Продукты')
  await click('Свой продукт')
  await fill('Название продукта', 'Мой хлеб')
  for (const [k, v] of [
    ['Калории, ккал', '200'],
    ['Белки, г', '10'],
    ['Жиры, г', '4'],
    ['Углеводы, г', '31'],
  ])
    await fill(k, v)
  await click('Сохранить продукт')
  await fill('Вес, г', '50')
  await click('Сохранить')
  await center(678)
  await saved()
  await capture('food')
  await click('Добавить приём пищи')
  await click('Пища богов')
  const demo = await top().getByText('Демонстрационное меню', { exact: true }).isVisible()
  if (!worker) assert.ok(demo)
  const garnish = demo ? 'Дольки «Луч»' : 'Картофель Фри'
  const main = demo ? 'Сэндвич «Луна»' : 'Биг Хит'
  const comboName = demo ? 'Комбо «Орбита»' : 'Биг Хит Комбо'
  await p
    .getByLabel('Раздел меню')
    .selectOption({ label: demo ? 'Гарниры' : 'Картофель, снеки и салаты' })
  await line(garnish)
  await click('Средний')
  await click('½')
  await wait(demo ? 'Всего · 150 ккал' : 'Всего · 159 ккал')
  await capture('sizes')
  await top().getByRole('button', { name: 'Добавить позицию' }).click()
  await click('Пища богов')
  await line(comboName)
  await click('Добавить в комбо')
  await line(main)
  await top().getByRole('button', { name: 'Добавить позицию' }).click()
  await click('Добавить в комбо')
  await line(garnish)
  await click('Маленький')
  await top().getByRole('button', { name: 'Добавить позицию' }).click()
  await wait(demo ? 'Всего · 640 ккал' : 'Всего · 723 ккал')
  await top().getByRole('button', { name: 'Добавить позицию' }).click()
  await click('Сохранить')
  await saved()
  await center(demo ? 1468 : 1560)
  await p.reload()
  await click('Питание')
  await center(demo ? 1468 : 1560)
  const order = p.locator('main .panel.row').filter({ hasText: comboName })
  const arcs = () =>
    p
      .locator('.ring circle[stroke-dasharray]')
      .evaluateAll((nodes) => nodes.map((el) => el.getAttribute('stroke-dasharray')))
  const before = await arcs()
  assert.equal(before.length, 3)
  await order.getByRole('button').click()
  await click('Удалить позицию')
  await click('Сохранить')
  await center(demo ? 1318 : 1401)
  assert.notDeepEqual(await arcs(), before)
  await order.getByRole('button').click()
  p.once('dialog', (d) => d.accept())
  await click('Удалить запись')
  await center(678)
  await saved()
  await click('Добавить приём пищи')
  await click('Пища богов')
  await line(demo ? 'Десерт «Облако»' : 'Сюрприз и фруктовые пастилки')
  await top().getByText('КБЖУ не указано', { exact: true }).first().waitFor()
  await click('Указать КБЖУ вручную')
  await fill('Калории, ккал', '90')
  await top().getByRole('button', { name: 'Добавить позицию' }).click()
  await click('Сохранить')
  await center(768)
  await saved()
  await click('Программы')
  await click('Новая программа')
  await fill('Название программы', 'Проверка')
  await click('Добавить упражнение')
  await p.getByPlaceholder('Упражнение или синоним').fill('chest press')
  await top().locator('.line').first().click()
  await wait('Жим от груди в тренажёре')
  await fill('Повторы', '12')
  await capture('choices')
  await line('Жим гантелей лёжа')
  await wait('Жим гантелей лёжа')
  assert.equal(await p.getByLabel('Повторы', { exact: true }).inputValue(), '12')
  await click('Добавить')
  await click('Добавить упражнение')
  await p.getByPlaceholder('Упражнение или синоним').fill('Single-Arm Cable Lateral Raise')
  await top().locator('.line').first().click()
  await wait('Отведение одной руки в сторону в кроссовере')
  await capture('long-title')
  await click('Добавить')
  await click('Сохранить')
  await click('Выбрать')
  await saved()
  await click('Дневник')
  await click('Начать тренировку')
  await click('Список')
  await click('Отметить подход 1')
  await click('Действия')
  await click('Заменить')
  await line('Жим от груди в тренажёре')
  await click('Заменить')
  await wait('Сохранено до замены или удаления')
  await click('Отметить подход 1')
  await click('Левая сторона, подход 1')
  await click('Правая сторона, подход 1')
  await click('Завершить тренировку')
  await click('Сохранить результат')
  await saved()
  await p.locator('.toast').waitFor({ state: 'detached' })
  await p.locator('.figures').evaluate((el) => el.scrollIntoView({ block: 'center' }))
  await capture('muscles')
  for (const [zone, role] of Object.entries({
    chest: 'primary',
    triceps: 'secondary',
    frontDelt: 'secondary',
    middleDelt: 'primary',
  }))
    assert.ok(
      (await p.locator('[data-zone="' + zone + '"][data-role="' + role + '"]').count()) > 0,
      zone,
    )
  await click('Средняя дельта')
  await p
    .locator('.panel.stack')
    .getByText('Отведение одной руки в сторону в кроссовере')
    .first()
    .waitFor()
  await click('К дневнику')
  await p.getByText(/250 из 2.000 мл/).waitFor()
  await p.clock.fastForward(86410000)
  await p.getByText(/^0 из 2.000 мл/).waitFor()
  assert.equal(await p.locator('.water progress').getAttribute('value'), '0')
  assert.deepEqual(errors, [])
  console.log('Feature UI OK')
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(-800), errors)
  await capture('debug')
  throw e
} finally {
  await browser.close()
}
