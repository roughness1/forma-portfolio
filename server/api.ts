import { login, browserUser, type Account } from './login'
import { stats } from './stats'
import { lookup } from './lookup'
import { localDay } from '../src/model'
import { z } from 'zod'
import {
  initial,
  apply,
  activitySchema,
  mutationSchema,
  share,
  type State,
  translateExercises,
  historyPageSize,
  performedVariants,
  type History,
  type Exercise,
  type Template,
} from '../src/model'
type Param = string | number | null
export interface Store {
  all<T>(sql: string, ...args: Param[]): Promise<T[]>
  run(sql: string, ...args: Param[]): Promise<number>
}
export type Config = {
  OWNER_ID?: string
  OIDC_CLIENT_ID?: string
  OIDC_CLIENT_SECRET?: string
  OFF_CONTACT?: string
  BOT_TOKEN?: string
  CLOSED?: string
  INVITE_CODE?: string
  WEBHOOK_SECRET?: string
  APP_URL?: string
  BOT_NAME?: string
}
const bytes = (s: string) => new TextEncoder().encode(s)
const hex = (b: ArrayBuffer) =>
  Array.from(new Uint8Array(b), (n) => n.toString(16).padStart(2, '0')).join('')
const digest = async (s: string) => hex(await crypto.subtle.digest('SHA-256', bytes(s)))
const key = (raw: BufferSource) =>
  crypto.subtle.importKey('raw', raw, { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify'])
export async function identity(raw: string, token?: string) {
  if (!token || !raw) return
  const fields = new URLSearchParams(raw)
  if (new Set(fields.keys()).size !== fields.size) return
  const hash = fields.get('hash') || ''
  const age = Date.now() / 1000 - Number(fields.get('auth_date'))
  if (!/^[a-f0-9]{64}$/.test(hash) || !Number.isFinite(age) || age < -60 || age > 43200) return
  fields.delete('hash')
  fields.sort()
  const body = [...fields].map(([k, v]) => k + '=' + v).join('\n')
  const secret = await crypto.subtle.sign('HMAC', await key(bytes('WebAppData')), bytes(token))
  if (
    !(await crypto.subtle.verify(
      'HMAC',
      await key(secret),
      Uint8Array.from(hash.match(/../g)!, (x) => parseInt(x, 16)),
      bytes(body),
    ))
  )
    return
  const user = JSON.parse(fields.get('user') || 'null')
  if (Number.isSafeInteger(user?.id) && user.id > 0)
    return {
      owner: String(user.id),
      user: String(user.first_name || ''),
      username: user.username ? String(user.username) : null,
    }
}
const reply = (data: unknown, status = 200) =>
  Response.json(data, { status, headers: { 'Cache-Control': 'no-store' } })
const fail = (error: string, status = 400) => reply({ error }, status)
const forbidden = () => fail('Вход недоступен. Откройте дневник через бота.', 401)
const isMember = async (db: Store, id: string) =>
  !!(await db.all('SELECT 1 FROM members WHERE owner=?', id)).length
async function bot(r: Request, env: Config, db: Store) {
  if (
    !env.WEBHOOK_SECRET ||
    env.WEBHOOK_SECRET !== r.headers.get('X-Telegram-Bot-Api-Secret-Token') ||
    !env.BOT_TOKEN ||
    !env.APP_URL?.startsWith('https://')
  )
    return forbidden()
  const msg = ((await r.json()) as any).message
  if (
    msg?.chat?.type !== 'private' ||
    msg.from?.id !== msg.chat.id ||
    !Number.isSafeInteger(msg.from?.id) ||
    !/^\/(?:start|stats)(?:@\w+)?(?: |$)/.test(msg.text)
  )
    return reply({ ok: true })
  const arg = msg.text.split(' ')[1],
    owner = String(msg.from.id)
  if (msg.text.startsWith('/stats')) {
    if (!env.OWNER_ID || owner !== env.OWNER_ID) return reply({ ok: true })
    return reply({
      method: 'sendMessage',
      chat_id: msg.chat.id,
      text: await stats(db, /^[1-9]\d{0,6}$/.test(arg) ? Number(arg) : 1),
    })
  }
  if (env.INVITE_CODE && arg === env.INVITE_CODE) {
    const first = await db.run('INSERT OR IGNORE INTO members VALUES(?)', owner)
    await db.run(
      'INSERT INTO usage_log(owner,name,username,invited) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,username=excluded.username,invited=coalesce(usage_log.invited,excluded.invited)',
      owner,
      String(msg.from.first_name || ''),
      msg.from.username || null,
      first ? Date.now() : null,
    )
  }
  const allowed = env.CLOSED === '0' || (await isMember(db, owner))
  const url = new URL(env.APP_URL)
  if (arg?.startsWith('p_') && z.uuid().safeParse(arg.slice(2)).success)
    url.searchParams.set('copy', arg.slice(2))
  // Telegram accepts a Bot API method directly in the webhook response.
  return reply({
    method: 'sendMessage',
    chat_id: msg.chat.id,
    text: allowed
      ? 'Ваш дневник тренировок и питания'
      : 'Нужно приглашение. Откройте ссылку от владельца дневника.',
    reply_markup: allowed
      ? { inline_keyboard: [[{ text: 'Открыть дневник', web_app: { url: url.href } }]] }
      : undefined,
  })
}
const catalogs = new WeakMap<Store, Exercise[]>()
async function catalog(db: Store) {
  let rows = catalogs.get(db)
  if (!rows) {
    rows = (await db.all<{ payload: string }>('SELECT payload FROM exercises')).map((r) =>
      JSON.parse(r.payload),
    )
    catalogs.set(db, rows)
  }
  return rows
}
export async function api(r: Request, env: Config, db: Store, local?: Account) {
  try {
    const { pathname: path, origin } = new URL(r.url)
    const post = r.method === 'POST'
    if (post && !r.headers.get('content-type')?.startsWith('application/json'))
      return fail('Ожидается JSON', 415)
    if (Number(r.headers.get('content-length')) > 500000) return fail('Слишком большой запрос', 413)
    // Telegram fetches only the explicitly shared JPEG, never an authenticated diary or body photo.
    if (path.startsWith('/api/story/') && r.method === 'GET') {
      const id = path.slice('/api/story/'.length)
      const now = Date.now()
      if (!/^\d{13}-[a-f0-9-]{36}\.jpg$/.test(id) || Number(id.slice(0, 13)) <= now)
        return fail('Ссылка недоступна', 404)
      const [row] = await db.all<{ template: string }>(
        'SELECT template FROM shares WHERE code=?',
        'story:' + id,
      )
      if (!row) return fail('Ссылка недоступна', 404)
      const bytes = Uint8Array.from(atob(JSON.parse(row.template).jpeg), (c) => c.charCodeAt(0))
      return new Response(bytes, {
        headers: {
          'Content-Type': 'image/jpeg',
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'private, no-store',
          'X-Robots-Tag': 'noindex',
        },
      })
    }
    if (path.startsWith('/api/auth/')) return await login(r, env, db)
    if (path === '/api/menu' && r.method === 'GET') {
      const [row] = await db.all<{ payload: string }>(
        'SELECT payload FROM regional_menu WHERE city=?',
        'Москва',
      )
      return new Response(row?.payload ?? 'null', {
        headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=900' },
      })
    }
    if (path === '/api/catalog' && r.method === 'GET') {
      return Response.json(await catalog(db), {
        headers: { 'Cache-Control': 'public, max-age=86400', 'X-Content-Type-Options': 'nosniff' },
      })
    }
    if (path === '/api/bot' && post) return await bot(r, env, db)
    if (path === '/api/import' && post) {
      const token = r.headers.get('authorization')?.match(/^Bearer ([a-f0-9]{64})$/)?.[1]
      if (!token) return forbidden()
      const v = activitySchema.parse(await r.json())
      const written = await db.run(
        'INSERT INTO activity(owner,day,zone,steps,kcal,updated) SELECT owner,?,?,?,?,? FROM import_keys WHERE hash=? ON CONFLICT(owner,day) DO UPDATE SET zone=excluded.zone,steps=excluded.steps,kcal=excluded.kcal,updated=excluded.updated',
        v.day,
        v.zone,
        v.steps ?? null,
        v.kcal ?? null,
        Date.now(),
        await digest(token),
      )
      return written ? reply({ ok: true }) : forbidden()
    }
    const telegram = r.headers.get('X-Telegram-Data')
    const auth = local ?? (telegram ? await identity(telegram, env.BOT_TOKEN) : await browserUser(r, db))
    if (auth && !local && !telegram) {
      if (post && r.headers.get('origin') !== origin) return forbidden()
      if ((post || r.headers.has('X-Forma-Owner')) && r.headers.get('X-Forma-Owner') !== auth.owner)
        return forbidden()
    }
    if (!auth) return forbidden()
    const { owner } = auth
    if (env.CLOSED !== '0' && !(await isMember(db, owner)))
      return fail('Сначала активируйте приглашение в боте.', 403)
    const clearStories = (now: number) =>
      db.run("DELETE FROM shares WHERE code>='story:' AND code<?", 'story:' + now + '~')
    const read = async () =>
      (
        await db.all<{ state: string; rev: number }>(
          'SELECT state,rev FROM diaries WHERE owner=?',
          owner,
        )
      )[0]
    const historyInfo = async (includeDays: boolean) => ({
      hints: await db.all('SELECT ex,kind,side,weight,reps FROM last_inputs WHERE owner=?', owner),
      days: includeDays
        ? (
            await db.all<{ day: string }>(
              "SELECT DISTINCT json_extract(snapshot,'$.date') day FROM history WHERE owner=?",
              owner,
            )
          ).map((x) => x.day)
        : [],
    })
    const query = new URL(r.url).searchParams
    if (path === '/api/progress' && r.method === 'GET') {
      const ex = z.string().min(1).max(200).parse(query.get('ex'))
      const kind = z.enum(['reps', 'time', 'side']).parse(query.get('kind'))
      const equipment = z.string().min(1).max(80).parse(query.get('equipment'))
      // Find three distinct workouts even when the exercise is outside the loaded history page.
      const rows = await db.all<{ snapshot: string }>(
        `
        SELECT h.snapshot FROM history h WHERE h.owner=? AND EXISTS (
          SELECT 1 FROM json_each(h.snapshot,'$.items') i, json_each(i.value,'$.marks') m
          WHERE coalesce(m.value->>'$.variant.exercise.id',i.value->>'$.plan.ex')=?
            AND coalesce(m.value->>'$.variant.kind',i.value->>'$.plan.kind')=?
            AND coalesce(m.value->>'$.variant.exercise.equipment',i.value->>'$.exercise.equipment')=?
            AND (m.value->>'done'=1 OR m.value->>'$.left.done'=1 OR m.value->>'$.right.done'=1)
        ) ORDER BY h.rev DESC LIMIT 3`,
        owner,
        ex,
        kind,
        equipment,
      )
      return reply(
        rows.map(({ snapshot }) => {
          const h: History = JSON.parse(snapshot)
          const item = performedVariants(h).find(
            (i) => i.plan.ex === ex && i.plan.kind === kind && i.exercise.equipment === equipment,
          )
          return { date: h.date, marks: item?.marks.map(({ variant, ...mark }) => mark) ?? [] }
        }),
      )
    }
    if (path === '/api/products' && r.method === 'GET') {
      const row = await read()
      if (!row) return forbidden()
      return reply(
        await lookup(db, env, JSON.parse(row.state).products || [], query.get('code') || '', !!local),
      )
    }
    if (path === '/api/revision' && r.method === 'GET') {
      const [current] = await db.all('SELECT rev FROM diaries WHERE owner=?', owner)
      return reply(current)
    }
    if ((path === '/api/state' || path === '/api/history') && r.method === 'GET') {
      const first = path === '/api/state'
      if (first) {
        const { meals, ...empty } = initial(r.headers.get('X-Zone') || '')
        await db.run(
          'INSERT OR IGNORE INTO diaries(owner,state) VALUES(?,?)',
          owner,
          JSON.stringify(empty),
        )
        if (!query.has('refresh')) {
          await clearStories(Date.now())
          await db.run(
            'INSERT INTO usage_log(owner,name,username,opened) VALUES(?,?,?,?) ON CONFLICT(owner) DO UPDATE SET name=excluded.name,username=excluded.username,opened=excluded.opened',
            owner,
            auth.user,
            auth.username || null,
            Date.now(),
          )
        }
      }
      const row = await read()
      if (!row) return forbidden()
      const before = query.has('before')
        ? z.coerce.number().int().positive().parse(query.get('before'))
        : row.rev + 1
      const date = query.get('day')
      const records = await db.all<{ snapshot: string; rev: number }>(
        'SELECT snapshot,rev FROM history WHERE owner=? AND rev<?' +
          (date ? " AND json_extract(snapshot,'$.date')=?" : '') +
          ' ORDER BY rev DESC LIMIT ?',
        owner,
        Math.min(before, row.rev + 1),
        ...(date ? [z.iso.date().parse(date)] : []),
        historyPageSize + 1,
      )
      const history = records.slice(0, historyPageSize).map((x) => JSON.parse(x.snapshot))
      const next = records.length > historyPageSize ? records[historyPageSize - 1].rev : undefined
      const state: State = JSON.parse(row.state)
      // Older clients still request the whole catalogue. The web app caches it separately.
      const compact = query.has('compact')
      const common = compact ? undefined : await catalog(db)
      if (common) translateExercises([state.session, ...history], common)
      if (!first) return reply({ history, next })
      state.meals = (
        await db.all<{ payload: string }>(
          'SELECT payload FROM meals WHERE owner=? ORDER BY rowid',
          owner,
        )
      ).map((m) => JSON.parse(m.payload))
      state.water = await db.all('SELECT id,day,ml FROM water WHERE owner=? ORDER BY rowid DESC', owner)
      const { hints, days } = await historyInfo(!!next)
      // Only reconcile cached older pages on a cross-client refresh.
      const olderIds =
        next && query.has('refresh') && Number(query.get('since')) < row.rev
          ? (
              await db.all<{ id: string }>('SELECT id FROM history WHERE owner=? AND rev<?', owner, next)
            ).map((h) => h.id)
          : undefined
      const activity = await db.all(
        'SELECT day,steps,kcal,zone,updated FROM activity WHERE owner=? ORDER BY day DESC',
        owner,
      )
      const hasKey = !!(await db.all('SELECT 1 FROM import_keys WHERE owner=?', owner)).length
      return reply({
        ...auth,
        rev: row.rev,
        state,
        history,
        olderIds,
        next,
        days,
        hints,
        activity,
        hasKey,
        catalog: common,
      })
    }
    if (!post) return fail('Нет такого адреса', 404)
    const body = await r.json()
    if (path === '/api/key') {
      const { revoke } = z.object({ revoke: z.boolean() }).parse(body)
      if (revoke) {
        await db.run('DELETE FROM import_keys WHERE owner=?', owner)
        return reply({ ok: true })
      }
      const token = hex(crypto.getRandomValues(new Uint8Array(32)).buffer)
      await db.run('INSERT OR REPLACE INTO import_keys VALUES(?,?)', owner, await digest(token))
      return reply({ token })
    }
    const row = await read()
    if (!row) return fail('Откройте дневник заново', 409)
    const state: State = JSON.parse(row.state)
    if (path === '/api/story') {
      const { jpeg } = z
        .object({
          jpeg: z
            .string()
            .max(430000)
            .regex(/^\/9j\/[a-zA-Z0-9+/]+={0,2}$/),
        })
        .strict()
        .parse(body)
      if (jpeg.length % 4 || !atob(jpeg).endsWith('\xff\xd9')) return fail('Некорректная карточка')
      const at = Date.now()
      const key = 'story:' + (at + 600000) + '-' + crypto.randomUUID() + '.jpg'
      // The non-UUID prefix keeps these capabilities disjoint from program shares.
      await clearStories(at)
      const saved = await db.run(
        `INSERT INTO shares(code,template) SELECT ?,?
       WHERE (SELECT count(*) FROM shares WHERE code >= 'story:' AND code < 'story;' AND json_extract(template,'$.owner')=?)<5`,
        key,
        JSON.stringify({ owner, jpeg }),
        owner,
      )
      return saved
        ? reply({ path: '/api/story/' + key.slice(6) })
        : fail('Подождите перед созданием новой карточки', 429)
    }
    if (path === '/api/share') {
      const { id } = z.object({ id: z.string() }).parse(body)
      if (!state.programs.some((p) => p.id === id)) return fail('Нет такой программы', 404)
      const code = crypto.randomUUID()
      await db.run('INSERT INTO shares VALUES(?,?)', code, JSON.stringify(share(state, id)))
      return reply({
        code,
        url: local ? origin + '/?copy=' + code : 'https://t.me/' + env.BOT_NAME + '?start=p_' + code,
      })
    }
    if (path !== '/api/change') return fail('Нет такого адреса', 404)
    const mutation = mutationSchema.parse(body)
    const { id, rev, command } = mutation
    const committed = async (rev: number) =>
      reply(command.type === 'deleteWorkout' ? { rev, ...(await historyInfo(true)) } : { rev })
    const conflict = async () => {
      const done = await db.all<{ rev: number }>(
        'SELECT rev FROM receipts WHERE owner=? AND mutation=?',
        owner,
        id,
      )
      return done.length ? committed(done[0].rev) : fail('Дневник изменён в другом окне.', 409)
    }
    if (rev !== row.rev) return conflict()
    if (mutation.at > Date.now() + 300000) return fail('Проверьте время на телефоне')
    let template: Template | undefined
    if (command.type === 'copy') {
      const [found] = await db.all<{ template: string }>(
        'SELECT template FROM shares WHERE code=?',
        command.code,
      )
      if (!found) return fail('Ссылка на шаблон недействительна', 404)
      template = JSON.parse(found.template)
    }
    if (
      command.type === 'start' &&
      (await db.all('SELECT 1 FROM history WHERE owner=? AND id=?', owner, command.session)).length
    )
      return fail('Тренировка уже завершена')
    if (
      command.type === 'deleteWorkout' &&
      !(await db.all('SELECT 1 FROM history WHERE owner=? AND id=?', owner, command.id)).length
    )
      return fail('Тренировка не найдена.', 404)
    if (command.type === 'measurement' && command.entry.day > localDay(Date.now(), state.zone))
      return fail('Замер не может быть в будущем.', 422)
    if (command.type === 'meal' && command.meal.day > localDay(Date.now(), state.zone))
      return fail('Запись питания не может быть в будущем.', 422)
    // Only commands that resolve exercise references need the shared catalog.
    const exercises = [
      'program',
      'exercise',
      'start',
      'replace',
      'append',
      'unilateral',
      'setMode',
    ].includes(command.type)
      ? await catalog(db)
      : []
    let result
    try {
      result = apply({ ...state, meals: [], water: [] }, exercises, mutation, template)
    } catch {
      return fail('Не удалось применить изменение. Проверьте данные.', 422)
    }
    const { meals, water, ...core } = result.state
    const patch =
      command.type === 'meal'
        ? { type: 'meal', meal: meals[0] }
        : ['water', 'deleteWater', 'deleteMeal', 'deleteWorkout'].includes(command.type)
          ? command
          : null
    const changes = await db.run(
      'UPDATE diaries SET state=?,rev=rev+1,mutation=?,finished=?,patch=? WHERE owner=? AND rev=?',
      JSON.stringify(core),
      id,
      result.finished ? JSON.stringify(result.finished) : null,
      patch ? JSON.stringify(patch) : null,
      owner,
      rev,
    )
    return changes ? committed(rev + 1) : conflict()
  } catch (e) {
    if (e instanceof z.ZodError || e instanceof SyntaxError) return fail('Проверьте формат данных')
    console.error('Diary error', e instanceof Error ? e.name : 'unknown')
    return fail('Ошибка базы данных', 500)
  }
}
