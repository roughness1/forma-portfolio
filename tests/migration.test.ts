import { DatabaseSync } from 'node:sqlite'
import { readFileSync, mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial } from '../src/model'
import { upgradeCopy } from '../scripts/verify-migration'
test('Миграция 0004 → 0009 на копии и сверка питания, воды и старой будущей записи', () => {
  const dir = mkdtempSync(tmpdir() + '/forma-test-'),
    before = dir + '/before.db',
    after = dir + '/after.db'
  const db = new DatabaseSync(before)
  db.exec(readFileSync('migrations/0001_schema.sql', 'utf8'))
  const day = '2025-11-11',
    note = '',
    id = crypto.randomUUID()
  for (const owner of ['1', '2']) {
    const state = initial('Europe/Moscow')
    state.meals = [
      { id, day, note, total: false, kcal: 325 },
      { id: crypto.randomUUID(), day, note, total: true, kcal: 2000 },
      {
        id: crypto.randomUUID(),
        day: '2099-12-31',
        note,
        total: false,
        items: [
          {
            kind: 'product',
            unit: { id: 'banana', name: 'Банан', grams: 100, p: 1.1, f: 0.3, c: 22.8, kcal: 89 },
            quantity: 1,
            weight: 75,
          },
        ],
      },
    ]
    state.water = [
      { id, day, ml: 200 },
      { id: crypto.randomUUID(), day, ml: 350 },
    ]
    db.prepare('INSERT INTO diaries(owner,state) VALUES(?,?)').run(owner, JSON.stringify(state))
  }
  db.close()
  assert.deepEqual(upgradeCopy(before, after), { diaries: 2, water: 4, meals: 6, days: 4 })
})

test('0009 сохраняет старые снимки и совместные отметки обеих сторон в подсказках', () => {
  const db = new DatabaseSync(':memory:')
  for (const name of ['0001_schema', '0005_journal', '0008_delete_workout'])
    db.exec(readFileSync('migrations/' + name + '.sql', 'utf8'))
  const row = { plan: { ex: 'chest_row', kind: 'reps' }, marks: [{ done: true, weight: 38, value: 9 }] }
  const side = {
    plan: { ex: 'single_chest_row', kind: 'side' },
    marks: [{ done: true, weight: 18, value: 8 }],
  }
  const snapshot = JSON.stringify({ items: [row, side] })
  db.prepare('INSERT INTO history VALUES(?,?,?,?)').run('1', 'old', 1, snapshot)
  db.exec(readFileSync('migrations/0009_set_modes.sql', 'utf8'))
  assert.equal(db.prepare('SELECT snapshot FROM history').get()?.snapshot, snapshot)
  const rows = db.prepare('SELECT ex,kind,side,weight,reps FROM last_inputs ORDER BY side').all()
  assert.deepEqual(
    rows.map((r) => Object.values(r)),
    [
      ['chest_row', 'reps', '', 38, 9],
      ['single_chest_row', 'side', 'left', 18, 8],
      ['single_chest_row', 'side', 'right', 18, 8],
    ],
  )
  db.close()
})
