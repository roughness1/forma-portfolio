import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, writeFileSync, readFileSync, renameSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
export const source = 'https://vkusnoitochka.ru/menu'
export function extract(html) {
  const raw = JSON.parse(html.match(/id="__NUXT_DATA__">([\s\S]*?)<\/script>/)[1])
  function read(i, n = 14) {
    if (i < 0 || !n) return null
    const x = raw[i]
    if (Array.isArray(x))
      return typeof x[0] === 'string' ? read(x[1], n - 1) : x.map((j) => read(j, n - 1))
    if (x && typeof x === 'object')
      return Object.fromEntries(Object.entries(x).map(([k, j]) => [k, read(j, n - 1)]))
    return x
  }
  const root = raw[raw[0][1]],
    city = read(root.pinia, 7)['city-store'].state.userCity
  const { categories, products } = read(raw[raw[root.data][1]]['page:menu:catalog'])
  return { city, categories, products }
}
export async function get(url, cache) {
  const path = '.local/vit/' + cache
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(16000) })
      if (!r.ok) throw Error(r.status)
      const text = await r.text()
      writeFileSync(path, text)
      return text
    } catch (e) {
      if (i === 2) throw Error(url + ' ' + e.message)
      await new Promise((r) => setTimeout(r, 1500))
    }
  }
}
export async function pool(ids, job) {
  const queue = [...ids],
    results = {}
  await Promise.all(
    Array.from({ length: 3 }, async () => {
      while (queue.length) {
        const id = queue.shift()
        results[id] = await job(id)
        await new Promise((r) => setTimeout(r, 200))
      }
    }),
  )
  return results
}
export async function pull() {
  mkdirSync('.local/vit', { recursive: true })
  const { city, categories, products } = extract(await get(source, 'menu.html'))
  if (city.name !== 'Москва' || !city.cityId || !categories.length)
    throw Error('Не удалось проверить регион')
  console.log(city.name, categories.length, Object.keys(products).length)
  if (!Object.keys(products).every((id) => /^\d+$/.test(id)))
    throw Error('Неверные идентификаторы карточек')
  const details = await pool(
    Object.keys(products),
    async (id) =>
      JSON.parse(
        await get('https://vkusnoitochka.ru/api/menu/city/' + city.cityId + '/product/' + id, id),
      ).offers,
  )
  return { city, categories, products, details }
}
const breakfastSource = 'https://vkusnoitochka.ru/sostav.pdf'
function number(v) {
  if (v == null || String(v).trim() === '') return undefined
  const n = Number(String(v).replace(',', '.'))
  assert(Number.isFinite(n) && n >= 0, 'Неизвестный формат пищевой ценности')
  return n
}
export function normalize(
  { city, categories, products, details },
  facts,
  breakfast = [],
  now = new Date(),
) {
  const groups = new Map(),
    seen = new Set(),
    sections = {}
  function visit(cat, root) {
    for (const id of cat.products) {
      assert(products[id] && details[id]?.length, 'Нет карточки ' + id)
      const tags = (sections[id] ??= new Set())
      tags.add(root.name)
    }
    cat.subcategories.forEach((c) => visit(c, root))
  }
  categories.forEach((c) => visit(c, c))
  const ids = Object.keys(products).sort((a, b) => details[b].length - details[a].length)
  for (const id of ids) {
    const tags = sections[id]
    assert(tags?.size, 'Нет категории ' + id)
    for (const offer of details[id]) {
      assert(offer.id && offer.name)
      const key = 'vit-' + offer.id
      if (seen.has(key)) {
        for (const group of groups.values())
          if (group.sizes.some((v) => v.id === key))
            group.categories = [...new Set([...group.categories, ...tags])]
        continue
      }
      seen.add(key)
      const { name } = products[id],
        combo = /комбо|сет |сет$|перекус на компанию/i.test(name)
      const fact = facts[offer.id]
      if (offer.nutrition_id)
        assert(
          fact && Math.abs(Number(fact.id)) === offer.nutrition_id,
          'Не совпадает карточка ' + offer.name,
        )
      const value = fact?.nutritionalValue
      const amount = (k) => number(value?.[k]?.amount)
      const isDrink = tags.has('Напитки') || /\bмл/.test(offer.size)
      const weight = number(fact?.weight) || number(offer.size?.match(/^(\d+)\s*г$/i)?.[1])
      const data = {
        id: key,
        name: offer.name,
        size: offer.size || 'Порция',
        grams: isDrink ? undefined : weight,
        ml: isDrink ? weight : undefined,
        ...(combo
          ? {}
          : {
              kcal: amount('energyCal'),
              p: amount('protein'),
              f: amount('fat'),
              c: amount('carbohydrate'),
            }),
      }
      const group = groups.get(id) || { id, name, categories: [...tags], combo, sizes: [] }
      group.sizes.push(data)
      groups.set(id, group)
    }
  }
  assert(groups.size && seen.size && categories.length)
  const live = [...groups.values()]
  const ref = breakfast
    .filter((b) => !live.some((g) => g.name.toLowerCase() === b.name.toLowerCase()))
    .map((b) => ({
      id: 'ref-' + b.name,
      name: b.name,
      combo: false,
      categories: ['Завтраки · справочник'],
      sizes: [{ ...b, id: 'ref-' + b.name, size: b.grams + ' г' }],
    }))
  return {
    city: city.name,
    cityId: city.cityId,
    source,
    breakfastSource,
    updated: now.toISOString(),
    categories: categories.map((c) => c.name),
    productCount: ids.length,
    offerCount: seen.size,
    groups: [...live, ...ref],
  }
}
export async function refresh(load, path = 'data/menu.json') {
  const snapshot = await load()
  assert(snapshot.offerCount && snapshot.groups.length && snapshot.updated)
  const sizes = snapshot.groups.filter((g) => !g.id.startsWith('ref-')).flatMap((g) => g.sizes)
  assert.equal(sizes.length, snapshot.offerCount)
  assert.equal(new Set(sizes.map((x) => x.id)).size, sizes.length)
  if (snapshot.coverage)
    assert(
      sizes.some((x) => x.kcal > 0 && x.p != null && x.c != null && x.f != null),
      'Нет проверенных данных КБЖУ',
    )
  const tmp = path + '.' + process.pid + '.tmp'
  writeFileSync(tmp, JSON.stringify(snapshot, null, 2) + '\n')
  renameSync(tmp, path)
  return snapshot
}
export async function download() {
  const data = await pull()
  const sitemap = 'https://vkusnoitochka.ru/sitemap.xml'
  const xml = await get(sitemap, 'sitemap.xml')
  const slugs = new Set(
    [...xml.matchAll(/<loc>https:\/\/vkusnoitochka\.ru\/menu\/[^/<]+\/([^/<]+)\/?<\/loc>/g)].map(
      (m) => m[1],
    ),
  )
  const listed = new Set(Object.values(data.products).map((p) => p.slug))
  assert(slugs.size && listed.size && !listed.has(undefined), 'Не удалось проверить карту сайта')
  const coverage = {
    sitemap,
    uniquePages: slugs.size,
    onlyInSitemap: [...slugs].filter((x) => !listed.has(x)),
    onlyInMenu: [...listed].filter((x) => !slugs.has(x)),
  }
  console.log(coverage)
  assert(
    !coverage.onlyInSitemap.length && !coverage.onlyInMenu.length,
    'Меню расходится с картой сайта. Проверьте изменения вручную.',
  )
  assert(
    Object.values(data.details)
      .flat()
      .every((o) => /^\d+$/.test(o.id)),
    'Неверный ID размера',
  )
  const offers = Object.values(data.details).flat()
  const facts = await pool(
    [...new Set(offers.filter((o) => o.nutrition_id).map((o) => o.id))],
    async (id) =>
      JSON.parse(await get('https://vkusnoitochka.ru/api/nutrition/product/' + id, 'n' + id)),
  )
  const pdf = await fetch(breakfastSource, { signal: AbortSignal.timeout(30000) })
  if (!pdf.ok) throw Error('Ошибка загрузки таблицы завтраков')
  const hash = createHash('sha256')
    .update(Buffer.from(await pdf.arrayBuffer()))
    .digest('hex')
  const breakfast =
    existsSync('data/breakfast.json') &&
    hash === 'd06ce2f05c69f3c87ac6211018e2723ad7be91dfe674e1b6fc720487839dbaef'
      ? JSON.parse(readFileSync('data/breakfast.json'))
      : []
  if (!breakfast.length) console.warn('Нет сверенной таблицы для текущей версии. Завтраки исключены.')
  const snapshot = { ...normalize(data, facts, breakfast), coverage }
  console.log('Уникальных вариантов:', snapshot.offerCount, 'Справочных завтраков:', breakfast.length)
  return snapshot
}
if (process.argv[1] === fileURLToPath(import.meta.url)) await refresh(download)
