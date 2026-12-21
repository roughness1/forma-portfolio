import { readFileSync, writeFileSync, mkdirSync } from 'node:fs'
import assert from 'node:assert/strict'
const data = JSON.parse(readFileSync('data/menu.json', 'utf8'))
assert(data.city === 'Москва' && data.source === 'https://vkusnoitochka.ru/menu' && data.offerCount > 0)
assert(data.coverage.onlyInSitemap.length === 0 && data.coverage.onlyInMenu.length === 0)
const quote = (x) => "'" + x.replaceAll("'", "''") + "'"
const sql =
  'INSERT INTO regional_menu VALUES(' +
  [data.city, data.updated, JSON.stringify(data)].map(quote).join(',') +
  ') ON CONFLICT(city) DO UPDATE SET updated=excluded.updated,payload=excluded.payload WHERE excluded.updated>regional_menu.updated;'
assert(Buffer.byteLength(sql) < 100000, 'Снимок слишком большой для одной команды D1')
mkdirSync('.local', { recursive: true })
writeFileSync('.local/menu.sql', sql)
