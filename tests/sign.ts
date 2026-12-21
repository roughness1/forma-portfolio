import { createHmac } from 'node:crypto'
export function sign(id: number, age = 0, token = 'test-only-fake') {
  const query = new URLSearchParams({
    auth_date: String(Math.floor(Date.now() / 1000) - age),
    query_id: 'test',
    user: JSON.stringify({ id, first_name: 'Тест' }),
  })
  const secret = createHmac('sha256', 'WebAppData').update(token).digest()
  query.set(
    'hash',
    createHmac('sha256', secret)
      .update([...query].map((a) => a.join('=')).join('\n'))
      .digest('hex'),
  )
  return query.toString()
}
