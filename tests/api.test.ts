import test from 'node:test'
import assert from 'node:assert/strict'
import { api, type Config, type Store } from '../server/api'
import { sqlite } from '../server/sqlite'
import { sign } from './sign'
import {
  completed,
  performed,
  partialCount,
  eaten,
  elapsed,
  localDay,
  plan,
  setCount,
  type Command,
  type Snapshot,
  type Exercise,
} from '../src/model'
const env = { CLOSED: '0', BOT_TOKEN: 'test-only-fake' }
const uuid = () => crypto.randomUUID()
function client(db: Store, id = 1, config: Config = env) {
  const auth = sign(id)
  async function call(
    path: string,
    body?: object,
    headers: Record<string, string> = { 'X-Telegram-Data': auth },
  ) {
    return api(
      new Request('https://test.local/api/' + path, {
        method: body ? 'POST' : 'GET',
        headers: { 'Content-Type': 'application/json', 'X-Zone': 'Europe/Moscow', ...headers },
        body: body ? JSON.stringify(body) : undefined,
      }),
      config,
      db,
    )
  }
  const state = async () => (await (await call('state')).json()) as Snapshot
  let rev = 0
  async function change(command: Command, at = Date.now()) {
    const body = { rev, id: uuid(), at, command }
    const reply = await call('change', body)
    assert.equal(reply.status, 200, JSON.stringify(command))
    assert.deepEqual(await reply.json(), { rev: ++rev })
    return body
  }
  return { call, state, change }
}
test('Проверка подписи, срока, владельца и приглашения в личном чате', async () => {
  const config = {
    ...env,
    CLOSED: '1',
    INVITE_CODE: 'secret',
    WEBHOOK_SECRET: 'secret2',
    APP_URL: 'https://test.local',
  }
  const db = sqlite(),
    a = client(db, 1, config)
  for (const raw of [sign(1, 43201), sign(1, -1000), sign(1, 0, 'other'), sign(1) + '&user=x', '']) {
    assert.equal(
      (await a.call('state', undefined, { 'X-Telegram-Data': raw, 'X-Demo': 'me' })).status,
      401,
    )
  }
  assert.equal((await a.call('state')).status, 403)
  const body = { message: { from: { id: 1 }, chat: { id: 1, type: 'private' }, text: '/start secret' } }
  assert.equal((await a.call('bot', body)).status, 401)
  const reply = await a.call('bot', body, { 'X-Telegram-Bot-Api-Secret-Token': 'secret2' })
  assert.equal(
    (await reply.json()).reply_markup.inline_keyboard[0][0].web_app.url,
    'https://test.local/',
  )
  assert.equal((await a.state()).owner, '1')
  assert.equal((await client(db, 2, config).call('state')).status, 403)
})
test('Шаблон A/B/C, пауза, замена, восстановление, повторное завершение, неизменная история', async () => {
  const db = sqlite(),
    a = client(db),
    initial = await a.state()
  const starter = initial.state.programs[0]
  assert.equal(initial.catalog.length, 887)
  assert.deepEqual(
    starter.days.map((d) => d.plans.length),
    [6, 6, 6],
  )
  assert.equal(starter.days[0].plans[4].ex, starter.days[2].plans[5].ex)
  const t = Date.now() - 7200000,
    session = uuid()
  await a.change({ type: 'profile', kg: 80, zone: 'Europe/Moscow' }, t)
  await a.change({ type: 'start', day: 'A', session }, t)
  await a.change(
    { type: 'mark', session, index: 0, set: 0, mark: { done: true, weight: 55, value: 11 } },
    t + 10000,
  )
  await a.change({ type: 'pause', session, paused: true }, t + 600000)
  await a.change({ type: 'replace', session, index: 0, plan: plan('Barbell_Squat') }, t + 600000)
  const restored = (await client(db).state()).state.session!
  assert.equal(elapsed(restored, t + 1600000), 600000)
  assert.ok(restored.items[0].retired)
  assert.equal(restored.items[1].plan.ex, 'Barbell_Squat')
  assert.equal(restored.items[0].marks[0].weight, 55)
  await a.change({ type: 'pause', session, paused: false }, t + 1200000)
  await a.change(
    { type: 'mark', session, index: 6, set: 2, mark: { done: true, value: 42 } },
    t + 1250000,
  )
  const finish = await a.change({ type: 'finish', session, discard: false }, t + 4200000)
  assert.equal((await a.call('change', finish)).status, 200)
  assert.equal((await a.call('change', { ...finish, id: uuid() })).status, 409)
  await a.change({ type: 'profile', kg: 55, zone: 'UTC' })
  starter.days[0].name = 'Новое название'
  starter.days[0].plans = []
  await a.change({ type: 'program', program: starter })
  const { history, state } = await a.state()
  assert.equal(history.length, 1)
  const h = history[0]
  assert.equal(h.ms, 3600000)
  assert.equal(h.kcal, 200)
  assert.equal(h.kg, 80)
  assert.equal(h.name, 'День A')
  assert.equal(state.next.full, 'B')
  assert.equal(h.items[6].plan.kind, 'time')
  assert.deepEqual(
    completed(h).flatMap((i) => i.exercise.primary),
    ['quadriceps', 'abdominals'],
  )
  assert.equal(setCount(h), 2)
})
test('Ручной выбор, пустое завершение и одна отметка за пару сторон', async () => {
  const a = client(sqlite()),
    p = (await a.state()).state.programs[0]
  const session = uuid()
  await a.change({ type: 'start', day: 'B', session })
  await a.change({ type: 'finish', session, discard: true })
  assert.equal((await a.state()).state.next.full, 'A')
  const c = uuid()
  await a.change({ type: 'start', day: 'C', session: c })
  await a.change({ type: 'replace', session: c, index: 0, plan: p.days[2].plans[0].alt! })
  for (const side of ['left', 'right'] as const)
    await a.change({ type: 'mark', session: c, index: 0, set: 1, side, mark: { done: true, value: 10 } })
  await a.change({ type: 'finish', session: c, discard: false })
  const { history, state } = await a.state()
  assert.equal(history.length, 1)
  assert.equal(setCount(history[0]), 1)
  assert.equal(state.next.full, 'A')
  assert.equal(history[0].kcal, undefined)
  assert.equal(history[0].items[0].plan.kind, 'side')
  assert.equal(history[0].items[0].plan.count, 3)
})
test('Изоляция данных, копирование личного упражнения и снимок разметки', async () => {
  const db = sqlite(),
    a = client(db),
    b = client(db, 2)
  await a.state()
  await b.state()
  const ex: Exercise = {
    id: uuid(),
    name: 'Тест',
    aliases: ['тайный синоним'],
    equipment: 'bands',
    primary: ['lats'],
    secondary: ['biceps'],
  }
  const program = {
    id: uuid(),
    name: 'План',
    days: [{ id: 'one', name: 'Мой день', plans: [{ ...plan(ex.id), note: 'Заметка' }] }],
  }
  await a.change({ type: 'exercise', exercise: ex })
  await a.change({ type: 'program', program })
  await a.change({ type: 'activate', id: program.id })
  await a.change({ type: 'profile', kg: 71, zone: 'UTC' })
  const session = uuid()
  await a.change({ type: 'start', day: 'one', session })
  await a.change({ type: 'mark', session, index: 0, set: 0, mark: { done: true, weight: 22 } })
  await a.change({ type: 'finish', session, discard: false })
  await a.change({
    type: 'meal',
    meal: { id: uuid(), day: '2026-03-01', total: false, note: 'еда', kcal: 543 },
  })
  assert.equal((await b.call('share', { id: program.id, owner: '1' })).status, 404)
  assert.equal(
    (
      await b.call('change', {
        id: uuid(),
        rev: 0,
        at: Date.now(),
        owner: '1',
        command: { type: 'program', program },
      })
    ).status,
    422,
  )
  const { code } = await (await a.call('share', { id: program.id })).json()
  await b.change({ type: 'copy', code })
  const clone = await b.state()
  assert.equal(clone.history.length + clone.activity.length + clone.state.meals.length, 0)
  assert.equal(clone.state.kg, undefined)
  assert.notEqual(clone.state.custom[0].id, ex.id)
  assert.deepEqual(clone.state.custom[0].aliases, [])
  assert.equal(clone.state.programs[1].days[0].plans[0].note, 'Заметка')
  assert.equal(clone.state.programs[1].days[0].plans[0].ex, clone.state.custom[0].id)
  await a.change({ type: 'exercise', exercise: { ...ex, name: 'Правка', primary: ['abdominals'] } })
  const h = (await a.state()).history[0]
  assert.deepEqual(h.items[0].exercise.primary, ['lats'])
  assert.equal(h.items[0].exercise.name, 'Тест')
  assert.equal((await b.state()).state.custom[0].name, 'Тест')
})
test('Итог дня заменяет сумму. Коррекция, удаление, часовой пояс', async () => {
  const a = client(sqlite())
  await a.state()
  const day = '2026-01-02',
    meal = { day, total: false, kcal: 300, id: uuid(), note: '' }
  const total = async () => eaten((await a.state()).state.meals, day)
  await a.change({ type: 'meal', meal })
  await a.change({ type: 'meal', meal: { ...meal, kcal: 450 } })
  assert.equal(await total(), 450)
  const summary = { ...meal, id: uuid(), total: true, kcal: 2000 }
  await a.change({ type: 'meal', meal: summary })
  assert.equal(await total(), 2000)
  await a.change({ type: 'deleteMeal', id: summary.id })
  assert.equal(await total(), 450)
  await a.change({ type: 'deleteMeal', id: meal.id })
  assert.equal(await total(), 0)
  assert.equal(localDay(Date.parse('2026-01-01T22:30Z'), 'Europe/Moscow'), day)
})
test('Импорт ограничен владельцем и датой, необязательные метрики, ротация ключа', async () => {
  const db = sqlite(),
    a = client(db),
    b = client(db, 2)
  await a.state()
  await b.state()
  const issue = async () => (await (await a.call('key', { revoke: false })).json()).token
  let key = await issue()
  const send = (info: object) =>
    a.call(
      'import',
      { day: '2026-01-01', zone: 'Europe/Moscow', ...info },
      { authorization: 'Bearer ' + key },
    )
  assert.equal((await send({ steps: 6500, kcal: 200 })).status, 200)
  assert.equal((await send({ steps: 7001 })).status, 200)
  const rows = (await a.state()).activity
  assert.equal(rows.length, 1)
  assert.equal(rows[0].steps, 7001)
  assert.equal(rows[0].kcal, null)
  await send({ kcal: 12.5 })
  assert.equal((await a.state()).activity[0].steps, null)
  assert.equal((await send({ owner: '2', steps: 1 })).status, 400)
  assert.equal((await send({ steps: -1 })).status, 400)
  assert.equal((await b.state()).activity.length, 0)
  assert.equal((await a.call('state', undefined, { authorization: 'Bearer ' + key })).status, 401)
  const next = await issue()
  assert.equal((await send({ steps: 1 })).status, 401)
  key = next
  await a.call('key', { revoke: true })
  assert.equal((await send({ steps: 1 })).status, 401)
})
test('Вариант из каталога, рабочие веса двух сторон, отдельное сохранение в программу', async () => {
  const db = sqlite(),
    a = client(db)
  const { catalog } = await a.state()
  const pairs = catalog.filter((e) => e.unilateral)
  assert.equal(pairs.length, 32)
  for (const e of pairs) assert.ok(catalog.some((x) => x.id === e.unilateral && x.perSide))
  const session = uuid()
  await a.change({ type: 'start', day: 'A', session })
  await a.change({
    type: 'mark',
    session,
    index: 0,
    set: 0,
    mark: { done: true, value: 10, weight: 100 },
  })
  await a.change({ type: 'unilateral', session, index: 0 })
  const state = (await a.state()).state
  assert.equal(state.programs[0].days[0].plans[0].ex, 'Leg_Press')
  assert.equal(state.session?.items[1].plan.kind, 'side')
  const update = { type: 'mark' as const, session, index: 1, set: 0 }
  await a.change({ ...update, side: 'left', mark: { done: true, weight: 40, value: 9 } })
  let w = (await client(db).state()).state.session!
  assert.equal(partialCount(w), 1)
  assert.equal(setCount(w), 1)
  await a.change({ ...update, side: 'right', mark: { done: true, weight: 42.5, value: 10 } })
  w = (await client(db).state()).state.session!
  assert.equal(partialCount(w), 0)
  assert.equal(setCount(w), 2)
  await a.change({ ...update, side: 'right', mark: { done: false } })
  assert.equal(partialCount((await a.state()).state.session!), 1)
  await a.change({ ...update, side: 'right', mark: { done: true, weight: 45, value: 11 } })
  await a.change({ type: 'move', session, index: 1, to: 2 })
  await a.change({ type: 'saveVariant', session, index: 2 })
  await a.change({ type: 'finish', session, discard: false })
  const { history, state: after } = await a.state()
  const plans = after.programs[0].days[0].plans
  assert.equal(plans[0].ex, 'single_press')
  assert.equal(plans[1].ex, 'Dumbbell_Bench_Press')
  assert.equal(plans[0].kind, 'side')
  assert.ok(!JSON.stringify(plans).includes('weight'))
  const [before, switched] = performed(history[0])
  assert.equal(before.exercise.id, 'Leg_Press')
  assert.equal(before.marks[0].weight, 100)
  assert.equal(switched.exercise.id, 'single_press')
  assert.equal(switched.marks[0].left?.weight, 40)
  assert.equal(switched.marks[0].right?.weight, 45)
  assert.equal(switched.marks[0].right?.value, 11)
  assert.equal(after.next.full, 'B')
})
test('Одна сторона после замены сохраняется как частичный подход, день не продвигается', async () => {
  const a = client(sqlite())
  await a.state()
  const session = uuid()
  await a.change({ type: 'start', day: 'B', session })
  await a.change({ type: 'unilateral', session, index: 0 })
  await a.change({
    type: 'mark',
    session,
    index: 0,
    set: 2,
    side: 'right',
    mark: { done: true, weight: 18 },
  })
  await a.change({ type: 'replace', session, index: 0, plan: plan('Leg_Press') })
  await a.change({ type: 'finish', session, discard: false })
  const { history, state } = await a.state()
  assert.equal(history.length, 1)
  assert.equal(partialCount(history[0]), 1)
  assert.equal(setCount(history[0]), 0)
  assert.equal(completed(history[0]).length, 0)
  const items = performed(history[0])
  assert.equal(items.length, 1)
  assert.equal(items[0].exercise.id, 'single_press')
  assert.deepEqual(items[0].exercise.primary, ['quadriceps'])
  assert.equal(items[0].marks[2].right?.weight, 18)
  assert.equal(state.next.full, 'A')
  assert.equal(state.programs[0].days[1].plans[0].ex, 'high_press')
})

import { indexCatalog, search, alternatives } from '../src/catalog'
import { dayStats, mealStats, energy, calculate, type Unit, type Meal } from '../src/nutrition'
import { waterOn } from '../src/model'
import { loadRole } from '../src/BodyMap'
import menu from '../data/demo-menu.json'
import { readFileSync } from 'node:fs'

test('Все русские названия, все исходные поисковые имена и точные синонимы', async () => {
  const { catalog } = await client(sqlite()).state()
  const index = indexCatalog(catalog)
  const before = readFileSync('migrations/0002_catalog.sql', 'utf8')
    .trim()
    .split('\n')
    .slice(1)
    .map((s) => JSON.parse(s.slice(s.indexOf('{'), s.lastIndexOf('}') + 1).replaceAll("''", "'")))
  assert.equal(catalog.length, before.length + 1)
  const byId = new Map(catalog.map((e) => [e.id, e]))
  for (const row of before) {
    const e = byId.get(row.id)!
    assert.match(e.name, /[а-яё]/i)
    assert.doesNotMatch(e.name, /[a-z]/i)
    assert.equal(search(index, e.name)[0].id, e.id)
    for (const term of [row.name, ...row.aliases]) assert.ok([e.name, ...e.aliases].includes(term), term)
  }
  for (const q of ['  ChEsT   PRESS ', 'жим от груди', 'ЖИМ-от груди в тренажере']) {
    const r = search(index, q)
    assert.equal(r[0].name, 'Жим от груди в тренажёре')
    assert.equal(r.filter((e) => e.id === 'Machine_Bench_Press').length, 1)
  }
  for (const q of [
    'One-Arm Cable Lateral Raise',
    'Cable One-Arm Lateral Raise',
    'Single Arm Cable Lateral Raise',
    'Cable Lateral Raise',
    'отведение руки в кроссовере',
    'махи в сторону на нижнем блоке',
  ]) {
    const [e] = search(index, q)
    assert.equal(e.id, 'Standing_Low-Pulley_Deltoid_Raise')
    assert.equal(e.perSide, true)
    assert.equal(e.equipment, 'lowCable')
    assert.deepEqual(e.primary, ['middleDelt'])
  }
  const options = alternatives(catalog, plan('Machine_Bench_Press', 8, 12, 4))
  assert.deepEqual(
    options.slice(0, 2).map((p) => p.ex),
    ['Dumbbell_Bench_Press', 'Pushups'],
  )
  assert.ok(!options.some((p) => p.ex === 'Butterfly'))
  assert.equal(options[0].max, 12)
  assert.equal(options[0].count, 4)
  assert.equal(
    alternatives(catalog, { ...plan('Machine_Bench_Press'), alt: plan('Pushups', 18) })[0].min,
    18,
  )
})
test('Старое название переводится при чтении без изменения исходного снимка', async () => {
  const db = sqlite(),
    a = client(db)
  await a.state()
  const session = uuid()
  await a.change({ type: 'start', day: 'B', session })
  await a.change({
    type: 'mark',
    session,
    index: 2,
    set: 0,
    mark: { done: true, value: 11, weight: 25 },
  })
  await a.change({ type: 'finish', session, discard: false })
  await db.run(
    "UPDATE history SET snapshot=json_set(snapshot,'$.items[2].exercise.name','Machine Bench Press')",
  )
  const result = (await a.state()).history[0]
  assert.equal(result.items[2].exercise.name, 'Жим от груди в тренажёре')
  assert.equal(result.items[2].marks[0].weight, 25)
  const [row] = await db.all<{ name: string }>(
    "select json_extract(snapshot,'$.items[2].exercise.name') as name from history",
  )
  assert.equal(row.name, 'Machine Bench Press')
})
test('КБЖУ по граммам, смешанные записи, изменение личного продукта и изоляция', async () => {
  const db = sqlite(),
    a = client(db),
    b = client(db, 2)
  await a.state()
  await b.state()
  const day = '2026-03-03',
    product = { id: uuid(), name: 'Тест', p: 5, f: 10, c: 20, kcal: 199 }
  await a.change({ type: 'product', product })
  const meal: Meal = {
    id: uuid(),
    note: '',
    total: false,
    day,
    items: [{ kind: 'product', quantity: 1, weight: 150, unit: { ...product, grams: 100 } }],
  }
  await a.change({ type: 'meal', meal })
  await a.change({ type: 'product', product: { ...product, kcal: 229 } })
  const stats = async () => dayStats((await a.state()).state.meals, day)
  assert.deepEqual(await stats(), { kcal: 298.5, p: 7.5, f: 15, c: 30, incomplete: false })
  meal.items![0].weight = 200
  await a.change({ type: 'meal', meal })
  const old = { id: uuid(), note: '', total: false, day, kcal: 300 }
  await a.change({ type: 'meal', meal: old })
  const v = await stats()
  assert.deepEqual(v, { kcal: 698, p: 10, f: 20, c: 40, incomplete: true })
  assert.deepEqual(energy(v), [40, 180, 160])
  assert.equal((await b.state()).state.products, undefined)
  await b.change({ type: 'deleteMeal', id: meal.id })
  assert.equal((await stats()).kcal, 698)
  await a.change({ type: 'deleteMeal', id: meal.id })
  assert.deepEqual(await stats(), { incomplete: true, kcal: 300 })
  assert.equal(mealStats(old).p, undefined)
})
test('Сборное комбо и вес, неизвестные БЖУ, смена справочника без пересчёта истории', async () => {
  const a = client(sqlite())
  await a.state()
  const fries: Unit[] = structuredClone(menu.groups.find((g) => g.id === 'demo-wedges')!.sizes)
  const burger: Unit = menu.groups.find((g) => g.id === 'demo-sandwich')!.sizes[0]
  const base = { unit: fries[0], quantity: 0.5 }
  assert.equal(calculate(base).kcal, fries[0].kcal! / 2)
  assert.equal(calculate({ ...base, weight: fries[0].grams! }).kcal, fries[0].kcal)
  const combo = {
    unit: { name: 'Комбо', id: 'combo', kcal: 900 },
    parts: [{ unit: burger, quantity: 1 }, base],
    quantity: 2,
  }
  const expected = burger.kcal! * 2 + fries[0].kcal!
  assert.equal(calculate(combo).kcal, expected)
  assert.equal(
    calculate({
      ...combo,
      parts: [...combo.parts, { unit: { id: 'unknown', name: 'Соус' }, quantity: 1 }],
    }).incomplete,
    true,
  )
  const m: Meal = {
    id: uuid(),
    day: '2026-04-04',
    note: '',
    total: false,
    items: [{ kind: 'menu', ...combo }],
  }
  await a.change({ type: 'meal', meal: m })
  fries[0].kcal = 0
  assert.equal(mealStats((await a.state()).state.meals[0]).kcal, expected)
})
test('Вода переживает перезапуск, новый локальный день, исправление, удаление и чужой профиль', async () => {
  const db = sqlite(),
    a = client(db),
    b = client(db, 2)
  await a.state()
  await b.state()
  const zone = 'Europe/Moscow',
    day = localDay(Date.parse('2026-01-03T20:59Z'), zone)
  const entry = { id: uuid(), day, ml: 250 }
  await a.change({ type: 'waterGoal', ml: 2000 })
  await a.change({ type: 'water', entry })
  await a.change({ type: 'water', entry: { ...entry, ml: 2500 } })
  const s = (await client(db).state()).state
  assert.equal(s.waterGoal, 2000)
  assert.deepEqual(
    waterOn(s, day).map((r) => r.ml),
    [2500],
  )
  assert.equal(waterOn(s, localDay(Date.parse('2026-01-03T21:00Z'), zone)).length, 0)
  await b.change({ type: 'deleteWater', id: entry.id })
  assert.equal((await b.state()).state.waterGoal, undefined)
  assert.equal((await a.state()).state.water?.length, 1)
  await a.change({ type: 'deleteWater', id: entry.id })
  assert.deepEqual((await a.state()).state.water, [])
})
test('Основная роль выше вспомогательной, неотмеченные упражнения не влияют', async () => {
  const a = client(sqlite())
  await a.state()
  const session = uuid()
  await a.change({ type: 'start', day: 'B', session })
  await a.change({ type: 'mark', session, index: 2, set: 0, mark: { done: true } })
  await a.change({ type: 'append', session, plan: plan('Triceps_Pushdown') })
  const roles = async () => performed((await a.state()).state.session!)
  const before = await roles()
  assert.equal(loadRole(before, 'chest'), 'primary')
  assert.equal(loadRole(before, 'frontDelt'), 'secondary')
  assert.equal(loadRole(before, 'middleDelt'), 'neutral')
  assert.equal(loadRole(before, 'triceps'), 'secondary')
  await a.change({ type: 'mark', session, index: 6, set: 0, mark: { done: true } })
  assert.equal(loadRole(await roles(), 'triceps'), 'primary')
})
