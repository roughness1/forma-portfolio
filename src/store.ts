import { useSyncExternalStore } from 'react'
import {
  type Exercise,
  type History,
  apply,
  setExercise,
  translateExercises,
  mutationSchema,
  type Snapshot,
  type Command,
  type Mutation,
} from './model'
declare global {
  interface Window {
    Telegram?: {
      WebApp: {
        initData: string
        shareToStory?(url: string): void
        ready(): void
        expand(): void
        setHeaderColor(c: string): void
        isVersionAtLeast?(version: string): boolean
        HapticFeedback?: {
          impactOccurred(style: 'light'): void
          notificationOccurred(type: 'success'): void
          selectionChanged(): void
        }
        isVerticalSwipesEnabled?: boolean
        disableVerticalSwipes?(): void
        enableVerticalSwipes?(): void
      }
    }
  }
}
export const params = new URLSearchParams(location.search)
export const demo = import.meta.env.DEV ? params.get('demo') || 'me' : ''
export const browserLogin = !demo && !window.Telegram?.WebApp.initData
let signedOut = '',
  authNeeded = false
const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
export async function request<T>(path: string, body?: unknown): Promise<T> {
  const controller = new AbortController()
  const cancel = window.setTimeout(() => controller.abort(), 15000)
  try {
    const res = await fetch('/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: {
        'Content-Type': 'application/json',
        'X-Zone': zone,
        ...(demo
          ? { 'X-Demo': demo }
          : browserLogin
            ? data
              ? { 'X-Forma-Owner': data.owner }
              : {}
            : { 'X-Telegram-Data': window.Telegram?.WebApp.initData || '' }),
      },
      body: body ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    })
    const result = await res.json()
    if (browserLogin && (res.status === 401 || res.status === 403)) {
      const reasons: Record<string, string> = {
        setup: 'Вход через Telegram ещё не настроен.',
        failed: 'Вход не завершён. Попробуйте ещё раз.',
        cancelled: 'Вход отменён в Telegram.',
        expired: 'Попытка входа устарела. Начните заново и завершите вход в этой же вкладке.',
        exchange: 'Не удалось получить ответ для входа от Telegram. Попробуйте войти снова.',
        verification: 'Не удалось проверить подтверждение Telegram. Повторите вход.',
        session: 'Не удалось сохранить вход в дневник. Попробуйте позже.',
        out: 'Вы вышли из дневника.',
        invite: 'Сначала активируйте приглашение в боте.',
      }
      signedOut = data
        ? 'Сессия истекла или аккаунт изменился. Войдите заново.'
        : reasons[params.get('login') || ''] || (res.status === 403 ? result.error : '')
      authNeeded = true
      emit()
    }
    if (!res.ok) throw Object.assign(new Error(result.error), { status: res.status })
    return result
  } finally {
    clearTimeout(cancel)
  }
}
let data: Snapshot,
  queue: Mutation[] = [],
  busy = false,
  key = '',
  failed = '',
  message = '',
  version = 0
const listeners = new Set<() => void>()
function emit() {
  version++
  listeners.forEach((f) => f())
}
let timeout: number
export function toast(text: string) {
  message = text
  emit()
  clearTimeout(timeout)
  timeout = window.setTimeout(() => {
    message = ''
    emit()
  }, 3400)
}
export function useDiary() {
  useSyncExternalStore(
    (fn) => {
      listeners.add(fn)
      return () => listeners.delete(fn)
    },
    () => version,
  )
  return {
    data,
    failed,
    message,
    signedOut,
    authNeeded,
    pending: queue.length,
    labels: [...new Set(queue.map((m) => label(m.command.type)))].join(', '),
  }
}
function label(t: string) {
  return (
    (
      {
        mark: 'подходы',
        appearance: 'оформление',
        measurement: 'замеры',
        unmeasure: 'замеры',
        favourite: 'избранное',
        goals: 'цели питания',
        bundle: 'наборы',
        unbundle: 'наборы',
        preference: 'настройки упражнения',
        section: 'подходы',
        superset: 'суперсет',
        addSet: 'подходы',
        removeSet: 'подходы',
        setMode: 'подходы',
        profile: 'профиль',
        meal: 'питание',
        product: 'продукты',
        water: 'вода',
        deleteWater: 'вода',
        waterGoal: 'цель воды',
        deleteMeal: 'питание',
        deleteWorkout: 'удаление тренировки',
        pause: 'таймер',
        program: 'программа',
        deleteProgram: 'удаление программы',
        activate: 'программа',
        exercise: 'упражнение',
        finish: 'итог',
        copy: 'копия',
      } as Record<string, string>
    )[t] || 'тренировка'
  )
}
function persist() {
  if (queue.length) localStorage.setItem(key, JSON.stringify(queue))
  else localStorage.removeItem(key)
}
function update(m: Mutation, result = apply(data.state, data.catalog, m)) {
  const command = m.command
  if (command.type === 'deleteWorkout') {
    const deleted = data.history.find((h) => h.id === command.id)
    data = {
      ...data,
      history: data.history.filter((h) => h.id !== command.id),
      days: data.days.filter((day) => day !== deleted?.date),
      // Until the server rebuilds its index, only use surviving local sets for these exercises.
      hints: deleted
        ? data.hints.filter(
            (h) => !deleted.items.some((i) => i.marks.some((m) => setExercise(i, m).id === h.ex)),
          )
        : [],
    }
  }
  data = {
    ...data,
    state: result.state,
    rev: m.rev + 1,
    history: result.finished ? [result.finished, ...data.history] : data.history,
  }
}
function error(e: unknown) {
  return e instanceof Error && 'status' in e ? e.message : 'Нет связи с сервером.'
}
function translated(s: Snapshot, catalog: Exercise[]) {
  translateExercises([s.state.session, ...s.history], catalog)
  return { ...s, catalog }
}
async function snapshotForUser(refresh = false) {
  const { olderIds, ...s } = await request<Snapshot & { olderIds?: string[] }>(
    'state?compact=1' + (refresh ? '&refresh=1&since=' + data.rev : ''),
  )
  if (olderIds && data.owner === s.owner) {
    const keep = new Set(olderIds)
    s.history.push(...data.history.filter((h) => keep.has(h.id)))
  }
  const catalog =
    data?.catalog ??
    (await fetch('/api/catalog?v=6', { credentials: 'omit' }).then((r) => {
      if (!r.ok) throw Error()
      return r.json() as Promise<Exercise[]>
    }))
  return translated(s, catalog)
}
export async function moreHistory(day?: string) {
  const { owner, rev } = data
  const { history, next } = await request<{ history: History[]; next?: number }>(
    'history?compact=1&' + (day ? 'day=' + day : 'before=' + data.next),
  )
  if (data.owner !== owner || data.rev !== rev || authNeeded) return
  const ids = new Set(data.history.map((h) => h.id))
  for (const { command } of queue) if (command.type === 'deleteWorkout') ids.add(command.id)
  data = translated(
    {
      ...data,
      next: day ? data.next : next,
      history: [...data.history, ...history.filter((h) => !ids.has(h.id))].sort((a, b) => b.end - a.end),
    },
    data.catalog,
  )
  emit()
}
export async function logout() {
  if (queue.length) return toast('Сначала сохраните или отмените изменения')
  try {
    await request('auth/logout', {})
    localStorage.setItem('forma.logout', crypto.randomUUID())
    location.replace('/?login=out')
  } catch {
    toast('Не удалось выйти. Проверьте соединение')
  }
}
if (browserLogin) {
  window.addEventListener('storage', (e) => {
    if (e.key === 'forma.logout') location.replace('/?login=out')
  })
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) location.reload()
  })
}
export async function load() {
  try {
    const snapshot = await snapshotForUser()
    key = 'forma.pending.' + snapshot.owner
    queue = JSON.parse(localStorage.getItem(key) || '[]')
    data = snapshot
    failed = ''
    for (const m of queue) {
      if (m.rev < data.rev) continue
      if (m.rev !== data.rev || m.command.type === 'copy') break
      update(m)
    }
    emit()
    void retry()
  } catch (e) {
    failed = error(e)
    emit()
  }
}
export async function retry() {
  if (authNeeded || busy || !queue.length) return
  busy = true
  failed = ''
  emit()
  try {
    while (queue.length) {
      const m = queue[0]
      const response = await request<Pick<Snapshot, 'hints' | 'days'>>('change', m)
      if (
        m.command.type === 'deleteWorkout' &&
        !queue.slice(1).some((x) => x.command.type === 'deleteWorkout')
      ) {
        data = { ...data, hints: response.hints, days: response.days }
      }
      queue.shift()
      persist()
      emit()
    }
  } catch (e) {
    failed = error(e)
  } finally {
    busy = false
    emit()
  }
}
window.addEventListener('online', retry)
export function send(command: Command) {
  try {
    const parsed = mutationSchema.safeParse({
      command,
      id: crypto.randomUUID(),
      rev: data.rev,
      at: Date.now(),
    })
    if (!parsed.success) {
      toast('Проверьте названия, числа и диапазоны')
      return false
    }
    const m = parsed.data
    const result = apply(data.state, data.catalog, m)
    queue.push(m)
    try {
      persist()
    } catch {
      queue.pop()
      toast('Нет места для сохранения. Освободите память.')
      return false
    }
    update(m, result)
    emit()
    void retry()
    return true
  } catch (e) {
    toast(e instanceof Error ? e.message : 'Проверьте данные')
    return false
  }
}
export async function copyProgram(code: string) {
  if (queue.length) return toast('Дождитесь сохранения изменений')
  try {
    const id = localStorage.getItem(key + '.copy.' + code) || crypto.randomUUID()
    localStorage.setItem(key + '.copy.' + code, id)
    await request('change', { id, rev: data.rev, at: Date.now(), command: { type: 'copy', code } })
    localStorage.removeItem(key + '.copy.' + code)
    const url = new URL(location.href)
    url.searchParams.delete('copy')
    history.replaceState(null, '', url)
    await load()
    toast('Копия добавлена в программы')
    return true
  } catch (e) {
    toast(error(e))
  }
}
export function clearPending() {
  if (
    !busy &&
    confirm('Отменить все неотправленные изменения этого устройства и загрузить данные с сервера?')
  ) {
    localStorage.removeItem(key)
    location.reload()
  }
}
export async function refreshActivity(notify = false) {
  if (queue.length) return
  try {
    const fresh = await snapshotForUser(true)
    if (!queue.length && fresh.owner === data.owner) {
      if (fresh.rev > data.rev && !document.querySelector('dialog[open]')) {
        data = fresh
      } else data = { ...data, activity: fresh.activity }
      emit()
      if (notify) toast('Данные обновлены')
    }
  } catch (e) {
    if (notify) toast(error(e))
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && data) void refreshActivity()
})

window.setInterval(async () => {
  if (!data || document.hidden || queue.length || authNeeded || !navigator.onLine) return
  try {
    const { rev } = await request<{ rev: number }>('revision')
    if (rev > data.rev) await refreshActivity()
  } catch {
    /* Mutations retain their own visible retry status. */
  }
}, 60000)
