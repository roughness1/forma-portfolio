import { plan, type Plan, type Exercise } from './model'
export const norm = (s: string) =>
  s
    .toLowerCase()
    .replaceAll('ё', 'е')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
export function indexCatalog(list: Exercise[]) {
  return list.map((e) => {
    const names = [...new Set([e.name, ...e.aliases].map(norm))]
    return { e, names, words: names.join(' ') }
  })
}
export function search(
  index: ReturnType<typeof indexCatalog>,
  query: string,
  mus = '',
  equipment = '',
  from?: Plan,
) {
  const q = norm(query),
    terms = q.split(' ').filter(Boolean)
  return index
    .flatMap(({ e, names, words }) => {
      if (
        e.id === from?.ex ||
        (mus &&
          ![...e.primary, ...e.secondary].some(
            (m) => m === mus || (mus === 'shoulders' && m.endsWith('Delt')),
          )) ||
        (equipment &&
          e.equipment !== equipment &&
          !(equipment === 'cable' && e.equipment === 'lowCable')) ||
        !terms.every((t) => words.includes(t))
      )
        return []
      const score = q
        ? names.includes(q)
          ? 5
          : names.some((x) => x.startsWith(q))
            ? 3
            : names.some((x) => x.includes(q))
              ? 2
              : 1
        : 0
      return [{ e, score }]
    })
    .sort((a, b) => b.score - a.score || a.e.name.localeCompare(b.e.name, 'ru'))
    .map((x) => x.e)
}
const preferred: Record<string, string[]> = {
  Machine_Bench_Press: ['Dumbbell_Bench_Press', 'Pushups', 'Barbell_Bench_Press_-_Medium_Grip'],
  Dumbbell_Bench_Press: ['Machine_Bench_Press', 'Pushups', 'Barbell_Bench_Press_-_Medium_Grip'],
  'Standing_Low-Pulley_Deltoid_Raise': [
    'Side_Lateral_Raise',
    'One-Arm_Side_Laterals',
    'Cable_Seated_Lateral_Raise',
  ],
  Leg_Press: ['single_press', 'belt', 'Barbell_Squat'],
}
export function alternatives(list: Exercise[], selected: Plan, from?: Plan) {
  const exercise = list.find((e) => e.id === selected.ex)
  if (!exercise) return []
  const plans: Plan[] = []
  const explicit = from?.alt ?? selected.alt
  if (explicit && explicit.ex !== selected.ex && list.some((e) => e.id === explicit.ex))
    plans.push(explicit)
  const rank = (e: Exercise) => {
    const index = preferred[exercise.id]?.indexOf(e.id) ?? -1
    return index >= 0
      ? 100 - index
      : e.unilateral === exercise.id || e.id === exercise.unilateral
        ? 8
        : Number(e.equipment === exercise.equipment) + Number(e.perSide === exercise.perSide)
  }
  if (exercise.movement && exercise.movement !== 'stretch') {
    for (const e of list
      .filter(
        (e) =>
          e.id !== exercise.id &&
          e.id !== from?.ex &&
          e.id !== explicit?.ex &&
          e.movement === exercise.movement &&
          e.primary.some((m) => exercise.primary.includes(m)),
      )
      .sort((a, b) => rank(b) - rank(a))) {
      plans.push(adapt(e, selected))
      if (plans.length === 3) break
    }
  }
  return plans
}
export function adapt(e: Exercise, base?: Plan): Plan {
  if (base?.alt?.ex === e.id) return base.alt
  if (e.id === 'Plank' || e.id === 'Side_Bridge')
    return base?.kind === 'time'
      ? { ...base, ex: e.id, note: '', alt: undefined }
      : plan(e.id, 30, 45, base?.count || 3, 'time')
  return plan(
    e.id,
    base?.kind !== 'time' ? base?.min : 10,
    base?.kind !== 'time' ? base?.max : undefined,
    base?.count || 3,
    e.perSide ? 'side' : 'reps',
  )
}
