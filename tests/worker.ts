import { sign } from './sign'
import assert from 'node:assert/strict'
const headers = { 'X-Telegram-Data': sign(Date.now()), 'Content-Type': 'application/json' }
const base = 'http://127.0.0.1:8791/api/'
const state = async () => {
  const r = await fetch(base + 'state', { headers })
  assert.equal(r.status, 200)
  return await r.json()
}
assert.equal((await fetch(base + 'state', { headers: { 'X-Demo': 'me' } })).status, 401)
assert.equal((await state()).catalog.length, 887)
const session = crypto.randomUUID()
let rev = 0
for (const command of [
  { type: 'start', day: 'A', session },
  { type: 'mark', session, index: 0, set: 0, mark: { done: true, weight: 21, value: 10 } },
  { type: 'addSet', session, index: 3 },
  { type: 'setMode', session, index: 3, set: 1, kind: 'side' },
  { type: 'mark', session, index: 3, set: 1, side: 'left', mark: { done: true, weight: 14, value: 8 } },
  { type: 'removeSet', session, index: 3, set: 3 },
  { type: 'finish', session, discard: false },
  { type: 'deleteWorkout', id: session },
]) {
  if (command.type === 'deleteWorkout') {
    const saved = await state()
    assert.equal(saved.history.length, 1)
    assert.equal(saved.hints.length, 2)
    assert.ok(saved.hints.some((h: { weight: number }) => h.weight === 21))
    assert.deepEqual(
      saved.hints.find((h: { side: string }) => h.side === 'left'),
      { ex: 'single_chest_row', kind: 'side', side: 'left', weight: 14, reps: 8 },
    )
    const item = saved.history[0].items[3]
    assert.equal(item.marks.length, 3)
    const query = new URLSearchParams({
      ex: 'single_chest_row',
      kind: 'side',
      equipment: item.marks[1].variant.exercise.equipment,
    })
    const response = await fetch(base + 'progress?' + query, { headers })
    assert.equal(response.status, 200)
    const rows = (await response.json()) as {
      marks: { left: { weight: number }; right: { done: boolean } }[]
    }[]
    assert.equal(rows.length, 1)
    assert.equal(rows[0].marks.length, 1)
    assert.equal(rows[0].marks[0].left.weight, 14)
    assert.equal(rows[0].marks[0].right.done, false)
  }
  const body = JSON.stringify({ command, rev: rev++, id: crypto.randomUUID(), at: Date.now() })
  for (let n = 0; n < 2; n++) {
    const r = await fetch(base + 'change', { headers, method: 'POST', body })
    const result = await r.json()
    assert.equal(result.rev, rev, JSON.stringify(result))
  }
}
assert.equal((await state()).history.length, 0)
assert.deepEqual((await state()).hints, [])
console.log('Worker + D1 OK')
