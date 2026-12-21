import { chromium } from 'playwright'
import { existsSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import bwipjs from 'bwip-js/node'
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
p.setDefaultTimeout(6000)
const errors: string[] = [],
  uploads: string[] = []
p.on('pageerror', (e) => errors.push(e.message))
p.on('request', (r) => {
  if (r.postData()?.includes('image/') || r.postData()?.includes('base64')) uploads.push(r.url())
})
const sheet = () => p.locator('dialog[open]').last()
const click = (s: string) => p.getByRole('button', { name: s, exact: true }).last().click()
const input = (s: string, t: string) => sheet().getByLabel(s, { exact: true }).fill(t)
const start = async () => {
  await click('Добавить приём пищи')
  await click('Сканировать штрихкод')
}
const png = (bcid: string, text: string) =>
  bwipjs.toBuffer({ bcid, text, scale: 4, height: 17, padding: 12, backgroundcolor: 'FFFFFF' })
const sendImage = async (bcid: string, text: string) =>
  p
    .locator('input[type=file]')
    .setInputFiles({ name: 'code.png', mimeType: 'image/png', buffer: await png(bcid, text) })
async function capture(name: string) {
  await p.evaluate(() => document.fonts.ready)
  await p.locator('.toast').first().waitFor({ state: 'detached' })
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
  await p.locator('.counter [data-frame]').first().waitFor({ state: 'detached' })
  await p.screenshot({ animations: 'disabled', path: 'test-results/' + name + '.png' })
}
mkdirSync('test-results', { recursive: true })
try {
  await p.addInitScript('window.__name = (fn) => fn')
  await p.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          throw new Error('denied')
        },
      },
    })
  })
  await p.goto((process.env.BASE_URL || 'http://127.0.0.1:5173') + '/?demo=photo' + Date.now())
  await click('Питание')
  await start()
  await p.getByText('Камера недоступна.', { exact: false }).waitFor()
  await sendImage('ean13', '5449000000996')
  await click('½ упаковки')
  await sheet()
    .getByText(/69 ккал/)
    .waitFor()
  await capture('scanned')
  await click('Добавить и сканировать следующий')
  await sendImage('upca', '036000291452')
  await sheet()
    .getByText(/036000291452/)
    .waitFor()
  await click('Создать свой продукт')
  assert.equal(
    await sheet()
      .getByLabel('Штрихкод', { exact: true })
      .inputValue()
      .then((v) => v.slice(-12)),
    '036000291452',
  )
  await input('Название продукта', 'Йогурт с вишней')
  await input('Калории, ккал', '90')
  await input('Белки, г', '6')
  await input('Жиры, г', '2')
  await input('Углеводы, г', '12')
  await input('Упаковка, г', '200')
  await click('Сохранить продукт')
  await click('½ упаковки')
  await click('Добавить в приём пищи')
  await click('Сохранить')
  await p.locator('.sync').waitFor({ state: 'detached' })
  assert.equal(await p.locator('.ring strong').innerText(), '159')
  await p.reload()
  await click('Питание')
  await start()
  await input('Цифры штрихкода', '0036000291452')
  await click('Найти по коду')
  await sheet().getByText('Йогурт с вишней', { exact: true }).waitFor()
  await click('Исправить данные')
  await input('Калории, ккал', '60')
  await click('Сохранить продукт')
  await click('Другой штрихкод')
  await sendImage('ean8', '96385074')
  await sheet()
    .getByText(/96385074/)
    .waitFor()
  await click('Закрыть')
  await click('Закрыть')
  assert.equal(await p.locator('.ring strong').innerText(), '159')
  const base64 = (await png('ean13', '5449000000996')).toString('base64')
  await p.evaluate(async (base64) => {
    const image = new Image()
    image.src = 'data:image/png;base64,' + base64
    await image.decode()
    const canvas = document.createElement('canvas')
    canvas.width = image.width
    canvas.height = image.height
    const ctx = canvas.getContext('2d')!
    const tracks: MediaStreamTrack[] = []
    Object.assign(window, { tracks })
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia: async () => {
          const stream = canvas.captureStream(10)
          tracks.push(...stream.getTracks())
          // captureStream may drop a single draw between sampled frames.
          // Keep the barcode in view until the scanner releases the track.
          let showing = false
          Object.assign(window, {
            showCode: () => {
              showing = true
            },
          })
          const timer = setInterval(() => {
            if (!stream.active) return clearInterval(timer)
            if (showing) ctx.drawImage(image, 0, 0)
            else ctx.fillRect(0, 0, canvas.width, canvas.height)
          }, 80)
          return stream
        },
      },
    })
  }, base64)
  await start()
  await sheet().locator('.scanBeam').waitFor()
  await p.evaluate(() => (window as any).showCode())
  await sheet().getByText('Кола Оригинальная').waitFor()
  assert.equal(await p.locator('dialog[open]').count(), 2)
  assert.deepEqual(
    await p.evaluate(() => (window as any).tracks.map((t: MediaStreamTrack) => t.readyState)),
    ['ended'],
  )
  await click('Добавить в приём пищи')
  await click('Сохранить')
  await p.locator('.sync').waitFor({ state: 'detached' })
  assert.equal(await p.locator('.ring strong').innerText(), '298')
  await click('Добавить приём пищи')
  await input('Калории, ккал', '560')
  await input('Белки, г', '35')
  await input('Жиры, г', '20')
  await input('Углеводы, г', '60')
  await input('Заметка', 'Обед')
  await click('Сохранить')
  await p.locator('.sync').waitFor({ state: 'detached' })
  await capture('mint-food')
  await click('Дневник')
  await click('Задать цель')
  await input('Цель, мл', '2000')
  await click('Сохранить')
  await click('+250 мл')
  await click('+500 мл')
  await p.locator('.sync').waitFor({ state: 'detached' })
  await capture('mint-home')
  await click('Начать тренировку')
  await p.locator('section .mark .row').first().click()
  await input('Вес, кг', '45')
  await input('Повторы', '12')
  await click('Сохранить подход')
  await p.locator('section .mark .row').nth(1).click()
  assert.equal(await sheet().getByLabel('Вес, кг').getAttribute('placeholder'), '45')
  assert.equal(await sheet().getByLabel('Повторы').getAttribute('placeholder'), '12')
  await p.setViewportSize({ width: 375, height: 425 })
  await sheet().getByLabel('Повторы').focus()
  await capture('keyboard')
  await click('Закрыть')
  await p.setViewportSize({ width: 390, height: 844 })
  await capture('mint-workout')
  const cdp = await p.context().newCDPSession(p)
  await cdp.send('DOM.enable')
  await cdp.send('CSS.enable')
  const { root } = await cdp.send('DOM.getDocument')
  const { nodeId } = await cdp.send('DOM.querySelector', {
    nodeId: root.nodeId,
    selector: '.activeExercise h3 .sessionProgress > span:first-child',
  })
  const { fonts } = await cdp.send('CSS.getPlatformFontsForNode', { nodeId })
  assert.ok(fonts.some((f) => f.isCustomFont && f.familyName.includes('Adwaita')))
  assert.deepEqual(uploads, [])
  assert.deepEqual(errors, [])
  console.log('EAN-13, UPC-A, EAN-8, video, denied permission, hints, Cyrillic font OK', fonts)
} catch (e) {
  console.log((await p.locator('body').innerText()).slice(-660), errors)
  throw e
} finally {
  await browser.close()
}
