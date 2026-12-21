import { useEffect, useRef, useState, type ReactNode } from 'react'
import { reducedMotion } from './motion'
import { ChevronLeft, X, ChevronDown, ChevronUp, Trash2 } from 'lucide-react'
import {
  type Plan,
  type Mark,
  type SetResult,
  type Item,
  partial,
  partialCount,
  recorded,
  sides,
  type Session,
  type Exercise,
  muscles,
  elapsed,
  completed,
  setCount,
} from './model'
import { useDiary } from './store'
export const qty = (n: number, one: string, few: string, many: string) =>
  n +
  ' ' +
  (n % 100 >= 11 && n % 100 <= 14 ? many : n % 10 === 1 ? one : [2, 3, 4].includes(n % 10) ? few : many)
export const sets = (n: number) => qty(n, 'подход', 'подхода', 'подходов')
export const exercises = (n: number) => qty(n, 'упражнение', 'упражнения', 'упражнений')
export const partials = (n: number) =>
  qty(n, 'частичный подход', 'частичных подхода', 'частичных подходов')
export function setStats(full: number, part: number) {
  return [full || !part ? sets(full) : '', part ? partials(part) : ''].filter(Boolean).join(' · ')
}
export const stats = (s: Session) =>
  (completed(s).length ? exercises(completed(s).length) + ' · ' : '') +
  setStats(setCount(s), partialCount(s))
export const sideNames = { left: 'Левая', right: 'Правая' }
export function resultLabel(m: SetResult, p: Plan) {
  if (!m.left && !m.right) return actual(m, p)
  return sides
    .filter((k) => m[k]?.done)
    .map((k) => sideNames[k] + ' · ' + actual(m[k]!, { ...p, kind: 'reps' }))
    .join(' / ')
}
export function lastResults(i: Item) {
  return i.marks
    .filter(recorded)
    .map((m) => resultLabel(m, i.plan) + (partial(m) ? ' (частичный)' : ''))
    .join(' / ')
}
export const target = (p: Plan) =>
  !p.min
    ? sets(p.count)
    : p.count +
      ' × ' +
      p.min +
      (p.max ? '–' + p.max : '') +
      (p.kind === 'time' ? ' сек' : p.kind === 'side' ? ' на сторону' : '')
export const actual = (m: Mark, p: Plan) =>
  ([
    m.weight != null ? m.weight + ' кг' : '',
    m.value ? m.value + (p.kind === 'time' ? ' сек' : p.kind === 'side' ? ' на сторону' : ' повт.') : '',
  ]
    .filter(Boolean)
    .join(' × ') || 'Выполнено') +
  (m.rpe ? ' · RPE ' + m.rpe : '') +
  (m.rir != null ? ' · RIR ' + m.rir : '') +
  (m.techniqueIssue ? ' · сбой техники' : '')
export const groups = (e: Exercise) => e.primary.map((m) => muscles[m]).join(', ')
export const duration = (ms: number) =>
  ms < 60000 ? Math.floor(ms / 1000) + ' сек' : Math.floor(ms / 60000) + ' мин'
export function totalTime(ms: number) {
  const min = Math.floor(ms / 60000)
  return min >= 60 ? Math.floor(min / 60) + ' ч ' + (min % 60 ? (min % 60) + ' мин' : '') : duration(ms)
}
export const dateLabel = (day: string, year = false) =>
  new Date(day + 'T12:00:00').toLocaleDateString('ru', {
    day: 'numeric',
    month: 'long',
    year: year ? 'numeric' : undefined,
  })
export const timeLabel = (at: number, zone: string) =>
  new Date(at).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit', timeZone: zone })
export function useLibrary() {
  const { data } = useDiary()
  const list = [...data.state.custom, ...data.catalog]
  const byId = new Map(list.map((e) => [e.id, e]))
  return { list, get: (id: string) => byId.get(id)! }
}
export function Timer({ s }: { s: Session }) {
  const [, tick] = useState(0)
  useEffect(() => {
    if (!s.paused) {
      const id = setInterval(() => tick((x) => x + 1), 1000)
      return () => clearInterval(id)
    }
  }, [s.paused])
  const sec = Math.floor(elapsed(s, Date.now()) / 1000)
  return (
    <>
      {[Math.floor(sec / 3600), Math.floor(sec / 60) % 60, sec % 60]
        .map((n) => String(n).padStart(2, '0'))
        .join(':')}
    </>
  )
}
// Only borrow Telegram's vertical gesture while a sheet is on top.
// Nested dialogs share the same lock, preserving the host's previous preference.
let restoreSwipe: (() => void) | undefined
function lockSwipe() {
  const app = window.Telegram?.WebApp
  if (restoreSwipe || !app?.initData || !app.isVerticalSwipesEnabled || !app.isVersionAtLeast?.('7.7'))
    return
  app.disableVerticalSwipes?.()
  restoreSwipe = () => app.enableVerticalSwipes?.()
}
export function Sheet({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  const drag = useRef<{ id: number; start: number } | null>(null)
  const { message } = useDiary()
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    lockSwipe()
    return () => {
      el.close()
      if (!document.querySelector('dialog[open]')) {
        restoreSwipe?.()
        restoreSwipe = undefined
      }
    }
  }, [])
  function dismiss() {
    const el = ref.current!
    if (el.dataset.closing) return
    if (reducedMotion() || !el.animate) return close()
    el.dataset.closing = 'true'
    el.inert = true
    const mobile = matchMedia('(max-width: 540px)').matches
    const exit = el.animate(
      [
        { transform: getComputedStyle(el).transform },
        { transform: mobile ? 'translateY(100%)' : 'translateY(14px) scale(.98)', opacity: 0 },
      ],
      { duration: 160, easing: 'ease-in', fill: 'forwards' },
    )
    exit.onfinish = () => {
      if (el.isConnected) close()
    }
  }
  function release() {
    drag.current = null
    const el = ref.current!
    el.removeAttribute('data-dragging')
    el.style.removeProperty('transform')
  }
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        e.stopPropagation()
        dismiss()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) dismiss()
      }}
    >
      <section>
        <header
          className="row sheetHeader"
          onPointerDown={(e) => {
            if (
              !e.isPrimary ||
              e.button !== 0 ||
              (e.target as Element).closest('button') ||
              !matchMedia('(max-width: 540px)').matches
            )
              return
            drag.current = { id: e.pointerId, start: e.clientY }
            e.currentTarget.setPointerCapture(e.pointerId)
          }}
          onPointerMove={(e) => {
            if (drag.current?.id !== e.pointerId || reducedMotion()) return
            const dy = Math.max(0, e.clientY - drag.current.start)
            const el = ref.current!
            el.dataset.dragging = 'true'
            el.style.transform = 'translateY(' + dy + 'px)'
          }}
          onPointerUp={(e) => {
            if (drag.current?.id !== e.pointerId) return
            if (e.clientY - drag.current.start >= Math.min(92, ref.current!.offsetHeight * 0.25))
              dismiss()
            release()
          }}
          onLostPointerCapture={release}
          onPointerCancel={release}
        >
          <h2>{title}</h2>
          <button className="icon" onClick={dismiss} aria-label="Закрыть">
            <X />
          </button>
        </header>
        {children}
        {message && <div className="toast">{message}</div>}
      </section>
    </dialog>
  )
}
export function Back({ onClick, children = 'Назад' }: { onClick: () => void; children?: ReactNode }) {
  return (
    <button className="link" onClick={onClick}>
      <ChevronLeft />
      {children}
    </button>
  )
}
export function Order({
  i,
  n,
  move,
  remove,
}: {
  i: number
  n: number
  move: (to: number) => void
  remove: () => void
}) {
  return (
    <div className="flex">
      <button aria-label="Выше" className="icon" disabled={!i} onClick={() => move(i - 1)}>
        <ChevronUp />
      </button>
      <button aria-label="Ниже" className="icon" disabled={i === n - 1} onClick={() => move(i + 1)}>
        <ChevronDown />
      </button>
      <button className="icon danger" onClick={remove} aria-label="Удалить">
        <Trash2 />
      </button>
    </div>
  )
}
export function reorder<T>(a: T[], i: number, to: number) {
  const b = [...a]
  b.splice(to, 0, ...b.splice(i, 1))
  return b
}
export function Info({ e, plan }: { e: Exercise; plan?: Plan }) {
  const { get } = useLibrary()
  return (
    <div className="stack">
      <b>{e.name}</b>
      <span>{groups(e)}</span>
      {!!e.secondary.length && (
        <small>Также работают · {e.secondary.map((k) => muscles[k]).join(', ')}</small>
      )}
      {plan && (
        <>
          <b>{target(plan)}</b>
          {plan.note && <p>{plan.note}</p>}
          {plan.alt && (
            <p>
              Альтернатива · {get(plan.alt.ex).name} · {target(plan.alt)} {plan.alt.note}
            </p>
          )}
        </>
      )}
    </div>
  )
}
export type Page =
  'analytics' | 'home' | 'programs' | 'food' | 'history' | 'profile' | 'workout' | 'summary'
export type Go = (page: Page, id?: string) => void
