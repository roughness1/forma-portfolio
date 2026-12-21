import { DatabaseSync } from 'node:sqlite'
import { readFileSync, openSync, closeSync } from 'node:fs'
import assert from 'node:assert/strict'
const [dump, target] = process.argv.slice(2)
if (!dump) throw Error('Укажите путь к SQL-экспорту')
if (target) closeSync(openSync(target, 'wx', 0o600))
const db = new DatabaseSync(target || ':memory:')
db.exec(readFileSync(dump, 'utf8'))
assert.equal(db.prepare('pragma integrity_check').get().integrity_check, 'ok')
const has = (name) => !!db.prepare('select 1 from sqlite_master where name=?').get(name)
const tables = [
  'diaries',
  'exercises',
  'history',
  'members',
  'receipts',
  'shares',
  'activity',
  'import_keys',
]
assert.ok(has('commit_diary'))
if (has('meals')) {
  tables.push('meals', 'water', 'usage_log', 'last_inputs')
  for (const name of ['save_entry', 'usage_saved', 'index_inputs', 'inputs']) assert.ok(has(name), name)
}
for (const table of tables) console.log(table, db.prepare('select count(*) n from ' + table).get().n)
db.close()
