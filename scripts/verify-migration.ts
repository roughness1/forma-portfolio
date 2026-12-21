import { DatabaseSync } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'
import assert from 'node:assert/strict'
import { dayStats, type Meal } from '../src/nutrition'
import type { State, WaterEntry } from '../src/model'
export function verify(before: string, after: string) {
  const src = new DatabaseSync(before, { readOnly: true }),
    dst = new DatabaseSync(after, { readOnly: true })
  const initial = src.prepare('SELECT owner,state FROM diaries ORDER BY owner').all()
  assert.equal(initial.length, dst.prepare('SELECT count(*) n FROM diaries').get()?.n)
  let meals = 0,
    water = 0,
    days = 0
  for (const entry of initial) {
    const owner = entry.owner,
      old = JSON.parse(String(entry.state)) as State
    const rows = dst
      .prepare('SELECT payload FROM meals WHERE owner=? ORDER BY rowid')
      .all(owner)
      .map((r) => JSON.parse(String(r.payload)) as Meal)
    const amounts = dst
      .prepare('SELECT id,ml,day FROM water WHERE owner=? ORDER BY rowid DESC')
      .all(owner)
      .map((r) => ({ ...r }) as WaterEntry)
    assert.deepEqual(rows, old.meals)
    assert.deepEqual(amounts, old.water || [])
    const core = JSON.parse(
      String(dst.prepare('SELECT state FROM diaries WHERE owner=?').get(owner)?.state),
    )
    const { meals: _, water: __, ...rest } = old
    assert.deepEqual(core, rest)
    const sum = (records: WaterEntry[], day: string) =>
      records.reduce((n, x) => n + (day === x.day ? x.ml : 0), 0)
    for (const day of new Set([...rows, ...amounts].map((x) => x.day))) {
      assert.deepEqual(dayStats(old.meals, day), dayStats(rows, day))
      assert.equal(sum(old.water || [], day), sum(amounts, day))
      days++
    }
    meals += rows.length
    water += amounts.length
  }
  for (const table of ['history', 'shares', 'members', 'receipts', 'activity', 'import_keys']) {
    const q = 'SELECT * FROM ' + table + ' ORDER BY rowid'
    assert.deepEqual(dst.prepare(q).all(), src.prepare(q).all())
  }
  assert.equal(dst.prepare('PRAGMA integrity_check').get()?.integrity_check, 'ok')
  src.close()
  dst.close()
  return { diaries: initial.length, meals, water, days }
}
export function upgradeCopy(before: string, after: string) {
  const db = new DatabaseSync(before, { readOnly: true })
  db.prepare('VACUUM INTO ?').run(after)
  db.close()
  const dest = new DatabaseSync(after)
  for (const name of readdirSync('migrations')
    .filter((x) => /^000[56789]_.*sql$/.test(x))
    .sort()) {
    dest.exec('BEGIN')
    dest.exec(readFileSync('migrations/' + name, 'utf8'))
    dest.exec('COMMIT')
  }
  dest.close()
  return verify(before, after)
}
