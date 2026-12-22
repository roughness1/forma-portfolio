import { recommendation, records, trainingStats, monthsBefore } from '../src/insights'
import { readLabel } from '../src/readLabel'
import test from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPair, SignJWT, exportJWK } from 'jose'
import { api, type Config } from '../server/api'
import { sqlite } from '../server/sqlite'
import { sign } from './sign'
import { gtin, localProduct } from '../src/barcode'
import { calculate, mealStats } from '../src/nutrition'
import { loadRole } from '../src/BodyMap'
import {
  hintFor,
  localDay,
  setPlan,
  setCount,
  partialCount,
  performedVariants,
  type Snapshot,
  type Command,
} from '../src/model'
import { lookup } from '../server/lookup'
import { gzipSync } from 'node:zlib'
const origin = 'https://unit.example',
  token = '1234:local-only',
  uid = () => crypto.randomUUID()
const config: Config = {
  APP_URL: origin,
  BOT_TOKEN: token,
  CLOSED: '1',
  WEBHOOK_SECRET: 'local',
  INVITE_CODE: 'invite',
  OWNER_ID: '90',
  OIDC_CLIENT_ID: '1234',
  OIDC_CLIENT_SECRET: 'fixture',
}
function fixture() {
  const db = sqlite()
  const call = (path: string, headers: Record<string, string> = {}, body?: object) =>
    api(
      new Request(origin + '/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { Origin: origin, 'Content-Type': 'application/json', ...headers },
        body: body ? JSON.stringify(body) : undefined,
      }),
      config,
      db,
    )
  const bot = async (id: number, text: string) =>
    await (
      await call(
        'bot',
        { 'X-Telegram-Bot-Api-Secret-Token': 'local' },
        {
          message: {
            text,
            chat: { type: 'private', id },
            from: { id, first_name: 'Демо', username: 'demo' },
          },
        },
      )
    ).json()
  const tg = (id: number) => ({ 'X-Telegram-Data': sign(id, 0, token), 'X-Zone': 'Pacific/Honolulu' })
  const profile = async (id: number) => {
    await bot(id, '/start invite')
    return (await (await call('state', tg(id))).json()) as Snapshot
  }
  const change = (h: Record<string, string>, rev: number, command: Command) =>
    call('change', h, { rev, id: uid(), at: Date.now(), command })
  const state = async (h: Record<string, string>) => (await (await call('state', h)).json()) as Snapshot
  return { db, call, bot, tg, profile, change, state }
}
test('Запрет будущей даты для новых и изменённых записей независимо от часов клиента', async () => {
  const { profile, change, tg, state } = fixture()
  const s = await profile(1)
  const day = localDay(Date.now(), s.state.zone),
    tomorrow = localDay(Date.now() + 86400000, s.state.zone)
  const meal = { day, note: '', total: false, id: uid(), kcal: 55 }
  assert.equal((await change(tg(1), 0, { type: 'meal', meal })).status, 200)
  for (const id of [meal.id, uid()])
    assert.equal(
      (await change(tg(1), 1, { type: 'meal', meal: { ...meal, id, day: tomorrow } })).status,
      422,
    )
  assert.equal((await state(tg(1))).state.meals[0].day, day)
})
test('Последний ввод по ревизии и стороне, сохранение тяги, подсказки после пагинации', async () => {
  const { profile, tg, change, state, call } = fixture()
  let s = await profile(2),
    rev = 0
  const send = async (c: Command) => assert.equal((await change(tg(2), rev++, c)).status, 200)
  const session = uid(),
    start = { type: 'start' as const, session, day: 'A' }
  await send(start)
  const mark = {
    type: 'mark' as const,
    session,
    index: 3,
    set: 0,
    mark: { done: true, value: 12, weight: 45 },
  }
  await send(mark)
  s = await state(tg(2))
  const row = s.state.session!.items[3]
  assert.deepEqual(hintFor(s, row.plan), { weight: 45, value: 12 })
  assert.equal(row.marks[1].done, false)
  await send({ ...mark, set: 1, mark: { done: true, value: 8, weight: 55 } })
  await send(mark)
  assert.equal(hintFor(await state(tg(2)), row.plan).weight, 45)
  await send({ type: 'unilateral', session, index: 3 })
  await send({ ...mark, index: 4, side: 'left', mark: { done: true, value: 8, weight: 18 } })
  await send({ ...mark, index: 4, side: 'right', mark: { done: true, value: 9, weight: 20 } })
  s = await state(tg(2))
  const plan = s.state.session!.items[4].plan
  assert.equal(plan.ex, 'single_chest_row')
  assert.equal(hintFor(s, plan, 'left').weight, 18)
  assert.equal(hintFor(s, plan, 'right').weight, 20)
  await send({ type: 'finish', session, discard: false })
  for (let i = 0; i < 20; i++) {
    const id = uid()
    await send({ ...start, session: id })
    await send({ ...mark, index: 0, session: id })
    await send({ type: 'finish', session: id, discard: false })
  }
  s = await state(tg(2))
  assert.equal(s.history.length, 20)
  assert.equal(hintFor(s, plan, 'left').weight, 18)
  assert.equal(hintFor(s, row.plan).weight, 45)
  const older = (await (await call('history?before=' + s.next, tg(2))).json()) as Snapshot
  assert.equal(older.history.length, 1)
  assert.equal(older.history[0].items[3].marks[0].weight, 45)
  assert.equal(older.history[0].items[4].marks[0].right?.weight, 20)
  assert.equal((await profile(3)).history.length, 0)
  await send({ type: 'deleteWorkout', id: session })
  const refreshed = await state(tg(2))
  assert.equal(refreshed.next, undefined)
  assert.equal(refreshed.history.length, 20)
  assert.equal(hintFor(refreshed, plan, 'left').weight, undefined)
  assert.equal(hintFor(refreshed, plan, 'right').weight, undefined)
  assert.equal(hintFor(refreshed, row.plan).weight, undefined)
})
test('Личный штрихкод, общий каталог, кеш OFF и повтор после отказа', async (t) => {
  const db = sqlite(),
    env = { OFF_CONTACT: 'test@example.com' }
  assert.equal(gtin('036000291452'), gtin('0036000291452'))
  assert.equal(gtin('036000291451'), '')
  const personal = {
    name: 'Мой напиток',
    id: uid(),
    barcode: '5449000000996',
    kcal: 41,
    measure: 'ml' as const,
  }
  assert.equal((localProduct(personal.barcode, []) as any).source, 'forma')
  assert.equal((localProduct(personal.barcode, [personal]) as any).source, 'personal')
  let requests = 0
  t.mock.method(globalThis, 'fetch', async (url: string, opts: RequestInit) => {
    requests++
    assert.match(new Headers(opts.headers).get('User-Agent')!, /Forma/)
    if (requests === 1) return new Response('retry', { status: 503 })
    if (url.includes('96385074'))
      return Response.json({ result: { id: 'product_not_found' } }, { status: 404 })
    return Response.json({
      product: {
        code: '0036000291452',
        product_name: 'Сок',
        quantity: '0.5 l',
        nutriments: { 'energy-kcal_100g': 46, carbohydrates_100g: 11 },
      },
    })
  })
  const get = (code = '036000291452') => lookup(db, env, [], code, true)
  assert.equal((await get()).status, 'offline')
  const r = await get()
  assert.ok(r.status === 'found')
  assert.equal(r.unit.pack, 500)
  assert.equal(r.unit.grams, undefined)
  assert.equal(calculate({ unit: r.unit, quantity: 1, volume: 250 }).kcal, 115)
  assert.equal(calculate({ unit: r.unit, quantity: 1, volume: 250 }).incomplete, true)
  assert.equal((await get('0036000291452')).status, 'found')
  assert.equal(requests, 2)
  assert.equal((await get('96385074')).status, 'missing')
  assert.equal((await get('96385074')).status, 'missing')
  assert.equal(requests, 3)
  assert.equal(
    ((await lookup(db, env, [{ ...personal, barcode: '036000291452' }], '0036000291452', true)) as any)
      .source,
    'personal',
  )
})
test('OIDC в Workers не следует редиректам с секретом и кодом входа', async (t) => {
  const { call, db } = fixture()
  const start = await call('auth/start')
  const params = new URL(start.headers.get('location')!).searchParams
  const cookie = start.headers.get('set-cookie')!.split(';')[0]
  const callback = 'auth/callback?code=example&state=' + params.get('state')
  let request: Request | undefined
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    request = new Request(url, init)
    return Response.redirect('https://other.invalid/', 307)
  })
  assert.equal((await call(callback)).headers.get('location'), '/?login=expired')
  assert.equal((await call(callback, { cookie })).headers.get('location'), '/?login=exchange')
  assert.ok(request)
  assert.equal(request.url, 'https://oauth.telegram.org/token')
  assert.equal(request.redirect, 'manual')
  assert.equal(request.method, 'POST')
  assert.equal(request.headers.get('content-type'), 'application/x-www-form-urlencoded')
  const body = new URLSearchParams(await request.text())
  assert.equal(body.get('code'), 'example')
  assert.equal(body.get('code_verifier'), cookie.split('=')[1])
  assert.equal((await db.all('select * from browser_sessions')).length, 0)
})
test('Вход OIDC с другим sub, та же D1, однократный state, выход и срок сессии', async (t) => {
  const { profile, call, state, tg, change, db } = fixture()
  await profile(5)
  const session = uid()
  await change(tg(5), 0, { type: 'start', day: 'A', session })
  await change(tg(5), 1, { type: 'mark', session, index: 0, set: 0, mark: { done: true, weight: 32 } })
  const { privateKey, publicKey } = await generateKeyPair('RS256')
  const jwk = await exportJWK(publicKey)
  let nonce = '',
    id: number | undefined = 5,
    aud = '1234'
  t.mock.method(globalThis, 'fetch', async (url: URL | string) => {
    if (String(url).includes('jwks'))
      return Response.json({ keys: [{ ...jwk, kid: 'demo', alg: 'RS256' }] })
    assert.equal(String(url), 'https://oauth.telegram.org/token')
    const jwt = await new SignJWT({ id, nonce, name: 'Демо', preferred_username: 'demo' })
      .setProtectedHeader({ alg: 'RS256', kid: 'demo' })
      .setIssuedAt()
      .setExpirationTime('5m')
      .setSubject('999999999')
      .setAudience(aud)
      .setIssuer('https://oauth.telegram.org')
      .sign(privateKey)
    return Response.json({ id_token: jwt })
  })
  async function login() {
    const start = await call('auth/start'),
      q = new URL(start.headers.get('location')!).searchParams
    assert.equal(q.get('scope'), 'openid profile')
    nonce = q.get('nonce')!
    const h = { cookie: start.headers.get('set-cookie')!.split(';')[0] }
    const url = 'auth/callback?code=test&state=' + q.get('state')
    const r = await call(url, h)
    assert.equal((await call(url, h)).headers.get('location'), '/?login=expired')
    return r
  }
  const callback = await login()
  assert.equal(callback.headers.get('location'), '/')
  const raw = callback.headers.getSetCookie().find((c) => c.startsWith('__Host-forma='))!
  assert.match(raw, /Secure; SameSite=Lax/)
  const web = { cookie: raw.split(';')[0], 'X-Forma-Owner': '5' }
  const browser = await state(web)
  assert.equal(browser.owner, '5')
  assert.equal(browser.state.session?.items[0].marks[0].weight, 32)
  assert.equal(
    (await change({ ...web, Origin: 'https://other.invalid' }, 2, { type: 'waterGoal', ml: 100 }))
      .status,
    401,
  )
  await change(web, 2, { type: 'mark', session, index: 0, set: 1, mark: { done: true, weight: 44 } })
  await change(web, 3, { type: 'finish', session, discard: false })
  const day = '2025-01-01'
  await change(web, 4, { type: 'water', entry: { day, id: uid(), ml: 250 } })
  await change(tg(5), 5, { type: 'meal', meal: { day, note: '', total: false, id: uid(), kcal: 310 } })
  const a = await state(tg(5)),
    b = await state(web)
  assert.equal(a.history[0].items[0].marks[1].weight, 44)
  assert.deepEqual(a.history, b.history)
  assert.equal(a.state.water?.[0].ml, 250)
  assert.equal(mealStats(b.state.meals[0]).kcal, 310)
  assert.equal((await call('state', { ...web, 'X-Forma-Owner': '7' })).status, 401)
  await call('auth/logout', web, {})
  assert.equal((await call('state', web)).status, 401)
  const again = await login()
  const cookie = again.headers
    .getSetCookie()
    .find((c) => c.startsWith('__Host-forma='))!
    .split(';')[0]
  await db.run('UPDATE browser_sessions SET expires=0')
  assert.equal((await call('state', { cookie })).status, 401)
  id = 7
  assert.equal((await login()).headers.get('location'), '/?login=invite')
  id = undefined
  assert.equal((await login()).headers.get('location'), '/?login=verification')
  id = 5
  aud = 'xxxx'
  assert.equal((await login()).headers.get('location'), '/?login=verification')
  assert.equal((await db.all('select * from diaries')).length, 1)
})
test('/stats видит только владелец, без содержимого дневника', async () => {
  const { bot, profile, change, tg } = fixture()
  await bot(1, '/start invite')
  await profile(2)
  const day = '2025-03-03'
  await change(tg(2), 0, {
    type: 'meal',
    meal: { id: uid(), day, total: false, note: 'СЕКРЕТ', kcal: 99123 },
  })
  await change(tg(2), 1, { type: 'water', entry: { id: uid(), day, ml: 40 } })
  const outsider = await bot(2, '/stats')
  assert.deepEqual(outsider, { ok: true })
  const report = await bot(90, '/stats')
  assert.match(report.text, /ID 1[\s\S]*Последний вход — нет данных/)
  assert.match(report.text, /дней с питанием 1 · с водой 1/)
  assert.doesNotMatch(report.text, /СЕКРЕТ|99123/)
})
test('Размер ответа и публичный каталог', async () => {
  const { call, tg, profile } = fixture()
  await profile(1)
  const first = await call('state?compact=1', tg(1)),
    catalog = await call('catalog?v=6')
  const body = await first.text(),
    items = await catalog.text()
  assert.equal(first.headers.get('cache-control'), 'no-store')
  assert.match(catalog.headers.get('cache-control')!, /public/)
  assert.equal(JSON.parse(items).length, 887)
  assert.ok(Buffer.byteLength(body) < 5000)
  console.log(
    'state, gzip, catalog, gzip',
    Buffer.byteLength(body),
    gzipSync(body).length,
    Buffer.byteLength(items),
    gzipSync(items).length,
  )
})
test('Разделение штрихкодов, приоритет личной карточки и перенос прежней будущей записи', async () => {
  const { profile, change, db, tg, call, state } = fixture()
  await profile(30)
  await profile(31)
  const barcode = '5449000000996'
  const personal = { name: 'Мой продукт', id: uid(), barcode, kcal: 105, p: 3, f: 5, c: 12 }
  await change(tg(30), 0, { type: 'product', product: personal })
  const get = async (user: number) => await (await call('products?code=' + barcode, tg(user))).json()
  const mine = await get(30)
  assert.equal(mine.source, 'personal')
  assert.equal((await get(31)).source, 'forma')
  const day = '2025-03-01'
  const meal = {
    day,
    id: uid(),
    note: '',
    total: false,
    items: [{ kind: 'product' as const, unit: mine.unit, quantity: 1, weight: 150 }],
  }
  await db.run(
    'INSERT INTO meals VALUES(?,?,?,?)',
    '30',
    meal.id,
    '2099-12-01',
    JSON.stringify({ ...meal, day: '2099-12-01' }),
  )
  assert.equal((await state(tg(30))).state.meals[0].day, '2099-12-01')
  assert.equal((await change(tg(30), 1, { type: 'meal', meal })).status, 200)
  await change(tg(30), 2, { type: 'product', product: { ...personal, kcal: 300 } })
  const rows = (await state(tg(30))).state.meals
  assert.equal(rows.length, 1)
  assert.equal(rows[0].day, day)
  assert.equal(mealStats(rows[0]).kcal, 157.5)
  assert.equal((await state(tg(31))).state.meals.length, 0)
})

test('Удаление из истории изолировано, повторяемо и восстанавливает прежние подсказки', async () => {
  const { profile, tg, change, state, call, bot } = fixture()
  const owner = tg(55),
    other = tg(56)
  await profile(55)
  await profile(56)
  let rev = 0
  const send = async (command: Command) =>
    assert.equal((await change(owner, rev++, command)).status, 200)
  const first = uid(),
    second = uid(),
    active = uid()
  for (const [session, weight] of [
    [first, 35],
    [second, 45],
  ] as const) {
    await send({ type: 'start', day: 'A', session })
    await send({ type: 'mark', session, index: 0, set: 0, mark: { done: true, value: 12, weight } })
    await send({ type: 'finish', session, discard: false })
  }
  await send({ type: 'start', day: 'B', session: active })
  await send({ type: 'mark', session: active, index: 1, set: 0, mark: { done: true } })
  const before = await state(owner),
    plan = before.history[0].items[0].plan
  const command = { type: 'deleteWorkout' as const, id: second }
  assert.equal((await change(other, 0, command)).status, 404)
  assert.equal((await change(owner, rev - 1, command)).status, 409)
  assert.equal((await change(owner, rev, { ...command, id: active })).status, 404)
  assert.equal((await state(owner)).history.length, 2)
  const remove = { rev, id: uid(), at: Date.now(), command }
  for (let i = 0; i < 2; i++) {
    const response = await call('change', owner, remove)
    assert.equal(response.status, 200)
    assert.equal((await response.json()).rev, rev + 1)
  }
  const after = await state(owner)
  assert.equal(after.history.length, 1)
  assert.equal(after.history[0].id, first)
  assert.deepEqual(after.state, before.state)
  assert.equal(after.hints.find((h) => h.ex === plan.ex)?.weight, 35)
  assert.match((await bot(90, '/stats')).text, /ID 55[\s\S]*?Тренировок 1/)
  assert.equal((await change(owner, after.rev, { ...command, id: first })).status, 200)
  const empty = await state(owner)
  assert.deepEqual(empty.hints, [])
  assert.deepEqual(empty.history, [])
  assert.deepEqual(empty.state, before.state)
})

test('Режим подхода, защита от сброса, индексы за пределами страницы и удаление истории', async () => {
  const { profile, state, tg, change, db, call } = fixture()
  await profile(41)
  const account = tg(41),
    session = uid(),
    item = { session, index: 3 }
  let rev = 0
  async function send(command: Command, expected = 200) {
    const response = await change(account, rev, command)
    assert.equal(response.status, expected, JSON.stringify(command))
    if (expected === 200) rev++
  }
  const get = async () => (await state(account)).state.session!.items[3]
  await send({ type: 'start', day: 'A', session })
  await send({ type: 'setMode', ...item, index: 5, set: 0, kind: 'side' }, 422)
  await send({ type: 'setMode', ...item, index: 4, set: 0, kind: 'side' }, 422)
  await send({ type: 'removeSet', ...item, set: 3 }, 422)
  await send({ type: 'mark', ...item, set: 0, mark: { done: true, value: 12, weight: 46 } })
  await send({ type: 'removeSet', ...item, set: 0 }, 422)
  await send({ type: 'setMode', ...item, set: 0, kind: 'side' }, 422)
  await send({ type: 'setMode', ...item, set: 1, kind: 'side' })
  await send({ type: 'mark', ...item, set: 1, mark: { done: true } }, 422)
  await send({
    type: 'mark',
    ...item,
    set: 1,
    side: 'left',
    mark: { done: true, value: 11, weight: 19 },
  })
  await send({ type: 'setMode', ...item, set: 1, kind: 'reps' }, 422)
  await send({ type: 'removeSet', ...item, set: 1 }, 422)
  await send({
    type: 'mark',
    ...item,
    set: 1,
    side: 'right',
    mark: { done: true, value: 9, weight: 21 },
  })
  await send({ type: 'mark', ...item, set: 2, mark: { done: true, value: 8, weight: 50 } })
  const row = await get()
  const actual = setPlan(row, row.marks[1])
  assert.equal(actual.ex, 'single_chest_row')
  assert.equal(actual.kind, 'side')
  assert.deepEqual(
    row.marks.map((m) => setPlan(row, m).kind),
    ['reps', 'side', 'reps'],
  )
  await send({ type: 'addSet', ...item })
  await send({ type: 'removeSet', ...item, set: 3 })
  assert.deepEqual(await get(), row)
  await send({ type: 'finish', session, discard: false })
  const snap = await state(account)
  assert.equal(setCount(snap.history[0]), 3)
  assert.equal(partialCount(snap.history[0]), 0)
  assert.equal(snap.history[0].items[3].marks[1].right?.weight, 21)
  assert.deepEqual(snap.hints.map((h) => h.ex).sort(), [
    'chest_row',
    'single_chest_row',
    'single_chest_row',
  ])
  assert.deepEqual((await profile(42)).hints, [])
  for (let i = 0; i < 20; i++) {
    const sid = uid()
    await send({ type: 'start', day: 'A', session: sid })
    await send({ type: 'mark', session: sid, index: 0, set: 0, mark: { done: true } })
    await send({ type: 'finish', session: sid, discard: false })
  }
  const later = await state(account)
  assert.equal(later.history.length, 20)
  assert.deepEqual(hintFor(later, row.plan), { weight: 50, value: 8 })
  assert.deepEqual(hintFor(later, actual, 'left'), { weight: 19, value: 11 })
  assert.deepEqual(hintFor(later, actual, 'right'), { weight: 21, value: 9 })
  const progress = async (ex: string, kind: string, eq: string, id = 41) =>
    (
      await call('progress?' + new URLSearchParams({ ex, kind, equipment: eq }), tg(id))
    ).json() as Promise<
      { marks: { weight?: number; left?: { weight: number }; right?: { weight: number } }[] }[]
    >
  const eq = row.exercise.equipment
  const joint = () => progress('chest_row', 'reps', eq)
  assert.deepEqual(
    (await joint())[0].marks.map((m) => m.weight),
    [46, 50],
  )
  assert.deepEqual(await progress('chest_row', 'reps', eq, 42), [])
  assert.deepEqual(await progress('chest_row', 'reps', 'different'), [])
  const separate = await progress('single_chest_row', 'side', eq)
  assert.equal(separate.length, 1)
  assert.equal(separate[0].marks.length, 1)
  assert.equal(separate[0].marks[0].left?.weight, 19)
  assert.equal(separate[0].marks[0].right?.weight, 21)
  await send({ type: 'deleteWorkout', id: session })
  assert.deepEqual(await joint(), [])
  assert.deepEqual((await state(account)).hints, [])
  assert.deepEqual(await db.all('SELECT * FROM inputs'), [])
})
test('Односторонний план, обратное переключение, перенос количества и фактическая карта', async () => {
  const { profile, state, tg, change } = fixture()
  await profile(43)
  const account = tg(43),
    session = uid(),
    item = { session, index: 0 }
  let rev = 0
  async function send(command: Command) {
    assert.equal((await change(account, rev++, command)).status, 200)
  }
  const current = async () => (await state(account)).state.session!
  await send({ type: 'start', day: 'A', session })
  await send({ type: 'setMode', ...item, set: 1, kind: 'side' })
  await send({ type: 'mark', ...item, set: 1, side: 'left', mark: { done: true, value: 9, weight: 21 } })
  const left = await current()
  assert.equal(setCount(left), 0)
  assert.equal(partialCount(left), 1)
  const worked = performedVariants(left)
  assert.deepEqual(
    worked.map((i) => i.exercise.id),
    ['single_press'],
  )
  assert.equal(loadRole(worked, 'calves'), 'neutral')
  assert.equal(loadRole(worked, 'quadriceps', 'left'), 'primary')
  assert.equal(loadRole(worked, 'quadriceps', 'right'), 'neutral')
  await send({ type: 'setMode', ...item, set: 1, kind: 'reps', confirmed: true })
  assert.deepEqual((await current()).items[0].marks[1], { done: false })
  await send({ type: 'unilateral', ...item })
  await send({ type: 'setMode', ...item, set: 0, kind: 'reps' })
  await send({ type: 'mark', ...item, set: 0, mark: { done: true, weight: 90, value: 7 } })
  await send({ type: 'addSet', ...item })
  const row = (await current()).items[0]
  assert.deepEqual(
    row.marks.map((m) => setPlan(row, m).ex),
    ['Leg_Press', 'single_press', 'single_press', 'single_press'],
  )
  assert.deepEqual(hintFor(await state(account), row.plan, 'left'), { weight: undefined, value: 10 })
  assert.equal(loadRole(performedVariants(await current()), 'calves'), 'secondary')
  const template = async () => (await state(account)).state.programs[0].days[0].plans[0]
  assert.equal((await template()).count, 3)
  assert.equal((await template()).ex, 'Leg_Press')
  await send({ type: 'transfer', session })
  assert.equal((await template()).count, 4)
  assert.equal((await template()).kind, 'side')
  await send({ type: 'removeSet', ...item, set: 0, confirmed: true })
  assert.equal((await template()).count, 4)
  assert.equal((await current()).items[0].marks.length, 3)
})

test('Прогресс содержит только три последние завершённые тренировки с нужным вариантом', async () => {
  const { profile, change, state, call, tg } = fixture()
  await profile(49)
  const account = tg(49)
  let rev = 0
  const send = async (c: Command) => assert.equal((await change(account, rev++, c)).status, 200)
  for (const weight of [30, 35, 40, 45, 50]) {
    const session = uid()
    await send({ type: 'start', day: 'A', session })
    await send({ type: 'mark', session, index: 3, set: 0, mark: { done: true, value: 10, weight } })
    if (weight !== 50) await send({ type: 'finish', session, discard: false })
  }
  const eq = (await state(account)).state.session!.items[3].exercise.equipment
  const url = 'progress?ex=chest_row&kind=reps&equipment=' + encodeURIComponent(eq)
  assert.equal((await call(url)).status, 401)
  const rows = (await (await call(url, account)).json()) as { marks: { weight: number }[] }[]
  assert.deepEqual(
    rows.map((x) => x.marks[0].weight),
    [45, 40, 35],
  )
})

test('Разминка и дроп-сеты, чередование суперсета, усилие и рабочие рекорды', async () => {
  const { profile, change, tg, state } = fixture()
  await profile(31)
  let rev = 0
  const send = async (command: Command) =>
    assert.equal((await change(tg(31), rev++, command)).status, 200)
  for (const weight of [40, 45, 45]) {
    const session = uid()
    await send({ type: 'start', day: 'A', session })
    await send({ type: 'superset', session, index: 0, partner: 1 })
    await send({ type: 'superset', session, index: 0, partner: 1 })
    await send({ type: 'section', session, index: 0, set: 0, section: 'warmup' })
    await send({ type: 'section', session, index: 0, set: 2, section: 'drop' })
    const perform = async (index: number, set: number, kg: number) =>
      send({
        type: 'mark',
        session,
        index,
        set,
        mark: { done: true, value: 12, weight: kg, rpe: 8, rir: 2 },
      })
    const current = async () => (await state(tg(31))).state.session!
    await perform(0, 0, 20)
    assert.ok((await current()).restStarted)
    await perform(0, 1, weight)
    assert.ok(!(await current()).restStarted)
    await perform(0, 2, 30)
    assert.ok(!(await current()).restStarted)
    await perform(1, 0, 15)
    assert.ok((await current()).restStarted)
    await send({ type: 'finish', session, discard: false })
  }
  const s = await state(tg(31)),
    list = s.history
  const { exercise, plan } = list[0].items[0]
  const p = { ...plan, min: 10, max: 12, count: 1 }
  const suggest = () => recommendation(list, p, exercise.equipment, 1.25)
  assert.equal(hintFor(s, p).weight, 45)
  assert.equal(trainingStats([list[0]]).volume, (20 + 45 + 30 + 15) * 12)
  assert.equal(records(list).find((r) => r.name === exercise.name)?.previous, 40)
  assert.deepEqual(suggest(), { weight: 45, target: 12, next: 46.25 })
  assert.equal(recommendation(list.slice(1), p, exercise.equipment, 1), undefined)
  for (const attrs of [{ rir: 0 }, { rpe: 9 }, { techniqueIssue: true }, { value: 11 }]) {
    const orig = list[0].items[0].marks[1]
    list[0].items[0].marks[1] = { ...orig, ...attrs }
    assert.equal(suggest(), undefined)
    list[0].items[0].marks[1] = orig
  }
  assert.equal(monthsBefore('2024-03-31', 1), '2024-02-29')
})
test('Приватные цели, избранное, замеры, предпочтения и запрет будущего дня', async () => {
  const { profile, change, tg, state } = fixture()
  const day = localDay(Date.now(), (await profile(32)).state.zone)
  await profile(33)
  let rev = 0
  const send = async (command: Command) =>
    assert.equal((await change(tg(32), rev++, command)).status, 200)
  await send({ type: 'goals', goals: { kcal: 2000, p: 120 } })
  await send({ type: 'favourite', id: 'rice', on: true })
  await send({ type: 'favourite', id: 'rice', on: true })
  await send({ type: 'measurement', entry: { kg: 70, waist: 80, day } })
  await send({ type: 'preference', pref: { ex: 'chest_row', seconds: 70, note: 'Моя заметка' } })
  const s = (await state(tg(32))).state
  assert.equal(s.kg, 70)
  assert.deepEqual(s.favourites, ['rice'])
  assert.equal(s.goals?.p, 120)
  assert.equal(s.exercisePrefs?.[0].note, 'Моя заметка')
  const other = (await state(tg(33))).state
  for (const value of [other.measurements, other.favourites, other.exercisePrefs, other.goals])
    assert.equal(value, undefined)
  assert.equal(
    (await change(tg(32), rev, { type: 'measurement', entry: { kg: 71, day: '2099-12-01' } })).status,
    422,
  )
  await send({ type: 'unmeasure', day })
  assert.equal((await state(tg(32))).state.measurements?.length, 0)
})
test('Приватная подготовка Stories, срок ссылки, отдельные лимиты, без кеша', async () => {
  const { profile, call, tg } = fixture()
  await profile(34)
  await profile(35)
  const jpeg = btoa('\xff\xd8\xfftest\xff\xd9')
  assert.equal((await call('story', {}, { jpeg })).status, 401)
  assert.equal((await call('story', tg(34), { jpeg: 'abcd' })).status, 400)
  const post = async (id: number) => call('story', tg(id), { jpeg })
  const { path } = (await (await post(34)).json()) as { path: string }
  const r = await call(path.slice(5))
  assert.equal(r.status, 200)
  assert.match(r.headers.get('Cache-Control')!, /no-store/)
  assert.equal(Buffer.from(await r.arrayBuffer()).toString('base64'), jpeg)
  for (let i = 1; i < 5; i++) assert.equal((await post(34)).status, 200)
  assert.equal((await post(34)).status, 429)
  assert.equal((await post(35)).status, 200)
  const original = Date.now
  try {
    Date.now = () => original() + 601000
    assert.equal((await call(path.slice(5))).status, 404)
  } finally {
    Date.now = original
  }
})
test('Этикетки на двух языках, десятичные дроби и неизвестные значения', () => {
  assert.deepEqual(readLabel('На 100 мл\nБелки 3,5 г Жиры 2 г Углеводы 7 г 200 кДж / 48 ккал'), {
    values: { p: 3.5, f: 2, c: 7, kcal: 48 },
    ml: true,
    basis: true,
  })
  assert.deepEqual(readLabel('per 100 g Protein 12.5 g fat 8g 123 kJ').values, { p: 12.5, f: 8 })
  assert.deepEqual(readLabel('Углеводы / г').values, {})
})

test('Удаление программы сохраняет историю, учитывает занятую программу и не затрагивает другого пользователя', async () => {
  const { profile, tg, change, state, call } = fixture()
  const owner = tg(61),
    other = tg(62)
  const starter = (await profile(61)).state.programs[0]
  await profile(62)
  let rev = 0
  const send = async (command: Command) =>
    assert.equal((await change(owner, rev++, command)).status, 200)
  const second = { ...starter, id: uid(), name: 'Вторая программа' }
  await send({ type: 'program', program: second })
  const session = uid()
  await send({ type: 'start', day: 'A', session })
  await send({ type: 'mark', session, index: 0, set: 0, mark: { done: true, value: 10, weight: 47 } })
  await send({ type: 'activate', id: second.id })
  const remove = { type: 'deleteProgram' as const, id: starter.id }
  assert.equal((await change(owner, rev, remove)).status, 422)
  assert.equal((await state(owner)).state.session?.id, session)
  assert.equal((await change(other, 0, { ...remove, id: second.id })).status, 422)
  await send({ type: 'finish', session, discard: false })
  const before = await state(owner)
  await send({ ...remove, id: second.id })
  const next = await state(owner)
  assert.equal(next.state.active, starter.id)
  assert.equal(next.state.next[starter.id], 'B')
  assert.ok(!(second.id in next.state.next))
  const { code } = (await (await call('share', owner, { id: starter.id })).json()) as { code: string }
  await send(remove)
  const empty = await state(owner)
  assert.equal(empty.state.active, null)
  assert.deepEqual(empty.state.programs, [])
  assert.deepEqual(empty.state.next, {})
  assert.deepEqual(empty.history, before.history)
  assert.deepEqual(empty.hints, before.hints)
  assert.equal((await state(other)).state.programs[0].id, starter.id)
  assert.equal((await change(owner, rev, { type: 'start', session: uid(), day: 'A' })).status, 422)
  await send({ type: 'copy', code })
  const copy = (await state(owner)).state
  assert.equal(copy.active, copy.programs[0].id)
  assert.equal(copy.next[copy.programs[0].id], 'A')
})
