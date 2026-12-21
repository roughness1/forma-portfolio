import {
  setPlan,
  setExercise,
  performedVariants,
  sideMark,
  sides,
  setCount,
  partialCount,
  muscles,
  type Plan,
  type Item,
  type Session,
  type History,
  type Mark,
  type Side,
  type Muscle,
} from './model'

export function entries(i: Item, side?: Side, workOnly = false) {
  return i.marks
    .filter((m) => !workOnly || !m.section)
    .flatMap((m) =>
      i.plan.kind === 'side' ? (side ? [sideMark(m, side)] : sides.map((s) => sideMark(m, s))) : [m],
    )
    .filter((m) => m.done)
}
export function matches(i: Item, plan: Plan, equipment: string) {
  return i.plan.ex === plan.ex && i.plan.kind === plan.kind && i.exercise.equipment === equipment
}
export function trainingStats(list: Session[]) {
  let volume = 0,
    loads = 0
  const zones = new Map<Muscle, number>()
  for (const h of list)
    for (const i of performedVariants(h)) {
      for (const zone of i.exercise.primary) zones.set(zone, (zones.get(zone) ?? 0) + i.marks.length)
      if (i.plan.kind !== 'time')
        for (const m of entries(i)) {
          if (m.weight != null && m.value != null) {
            volume += m.weight * m.value
            loads++
          }
        }
    }
  return {
    count: list.length,
    sets: list.reduce((n, h) => n + setCount(h), 0),
    partial: list.reduce((n, h) => n + partialCount(h), 0),
    volume: loads ? Math.round(volume * 100) / 100 : undefined,
    muscles: [...zones].map(([key, n]) => ({ name: muscles[key], n })).sort((a, b) => b.n - a.n),
  }
}
export function records(list: History[]) {
  const best = new Map<
    string,
    {
      name: string
      unit: string
      value: number
      day: string
      session: string
      previous?: number
      side?: Side
    }
  >()
  for (const h of [...list].reverse())
    for (const item of performedVariants(h)) {
      const { exercise: e, plan: p } = item
      for (const side of p.kind === 'side' ? sides : [undefined]) {
        for (const m of entries(item, side, true)) {
          const weighted = p.kind !== 'time' && !!m.weight
          const unit = weighted ? 'кг' : p.kind === 'time' ? 'сек' : 'повт.'
          const value = weighted ? m.weight : m.value
          if (!value) continue
          const id = JSON.stringify([p.ex, p.kind, e.equipment, side, unit])
          const old = best.get(id)
          if (!old || value > old.value)
            best.set(id, {
              name: e.name,
              unit,
              value,
              day: h.date,
              session: h.id,
              previous: old?.session === h.id ? old.previous : old?.value,
              side,
            })
        }
      }
    }
  return [...best.values()].sort((a, b) => b.day.localeCompare(a.day))
}
export function recommendation(history: History[], plan: Plan, equipment: string, step: number) {
  if (!plan.count || plan.kind === 'time' || !plan.min || equipment === 'body only') return
  const target = plan.max ?? plan.min
  const pairs: Mark[][] = []
  for (const h of history) {
    const item = performedVariants(h).find((i) => matches(i, plan, equipment))
    if (!item) continue
    const rows = entries(item, undefined, true)
    if (!rows.length && item.marks.every((m) => m.section)) continue
    if (
      h.items.some(
        (i) =>
          !i.skipped &&
          !i.retired &&
          i.marks.some(
            (m) =>
              !m.section &&
              !m.done &&
              setPlan(i, m).ex === plan.ex &&
              setPlan(i, m).kind === plan.kind &&
              setExercise(i, m).equipment === equipment,
          ),
      )
    )
      return
    if (
      rows.length < plan.count * (plan.kind === 'side' ? 2 : 1) ||
      item.marks.some((m) => !m.section && !m.done)
    )
      return
    if (
      rows.some(
        (m) =>
          !m.weight ||
          !m.value ||
          m.value < target ||
          (m.rpe ?? 0) > 8 ||
          (m.rir ?? 2) < 2 ||
          m.techniqueIssue,
      )
    )
      return
    pairs.push(rows)
    if (pairs.length === 2) break
  }
  if (pairs.length !== 2) return
  const weight = pairs[0][0].weight!
  if (pairs.flat().some((m) => m.weight !== weight)) return
  const next = Number((weight + step).toFixed(2))
  if (next <= weight || next > 9999) return
  return { weight, next, target }
}
export const dateShift = (day: string, n: number) =>
  new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
export function monthsBefore(day: string, months: number) {
  const date = new Date(day)
  const n = date.getUTCDate()
  date.setUTCDate(1)
  date.setUTCMonth(date.getUTCMonth() - months)
  const end = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0))
  date.setUTCDate(Math.min(n, end.getUTCDate()))
  return date.toISOString().slice(0, 10)
}
