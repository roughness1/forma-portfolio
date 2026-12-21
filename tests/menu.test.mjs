import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { normalize, refresh } from '../scripts/menu.mjs'
test('Повторная загрузка, снятие позиций, ошибка обновления и уникальность предложений демо', async () => {
  const file = mkdtempSync(tmpdir() + '/forma-') + '/menu.json'
  const db = {
    city: { name: 'Москва' },
    products: { 1: { name: 'Блюдо' } },
    categories: [{ name: 'Меню', products: [1], subcategories: [] }],
    details: {
      1: [
        { id: 7, name: 'Блюдо' },
        { id: 8, name: 'Вариант' },
      ],
    },
  }
  const load = () => normalize(db, {})
  await refresh(load, file)
  await refresh(load, file)
  assert.equal(JSON.parse(readFileSync(file)).offerCount, 2)
  db.details[1].pop()
  await refresh(load, file)
  const last = readFileSync(file, 'utf8')
  assert.equal(JSON.parse(last).offerCount, 1)
  db.details[1] = []
  await assert.rejects(refresh(load, file))
  assert.equal(readFileSync(file, 'utf8'), last)
  const menu = JSON.parse(readFileSync('data/demo-menu.json'))
  assert.equal(menu.city, 'Демо')
  assert.ok(menu.groups.every((g) => g.id.startsWith('demo-')))
  const sizes = menu.groups.filter((g) => !g.id.startsWith('ref-')).flatMap((g) => g.sizes)
  assert.equal(sizes.length, menu.offerCount)
  assert.equal(new Set(sizes.map((x) => x.id)).size, sizes.length)
})
