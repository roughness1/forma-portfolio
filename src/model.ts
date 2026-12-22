import { gtin } from './barcode'
import { mealSchema, productSchema, dayStats, mealSnapshot, type Meal, type Product } from './nutrition'
export type { Meal } from './nutrition'
import { z } from 'zod'
export const muscles = {
  chest: 'Грудь',
  shoulders: 'Плечи',
  frontDelt: 'Передняя дельта',
  middleDelt: 'Средняя дельта',
  rearDelt: 'Задняя дельта',
  biceps: 'Бицепсы',
  triceps: 'Трицепсы',
  forearms: 'Предплечья',
  abdominals: 'Пресс',
  quadriceps: 'Квадрицепсы',
  adductors: 'Приводящие',
  abductors: 'Отводящие',
  calves: 'Икры',
  hamstrings: 'Задняя поверхность бедра',
  glutes: 'Ягодицы',
  lats: 'Широчайшие',
  'middle back': 'Середина спины',
  'lower back': 'Поясница',
  traps: 'Трапеции',
  neck: 'Шея',
}
export const equipment = {
  'body only': 'Свой вес',
  machine: 'Тренажёр',
  dumbbell: 'Гантели',
  barbell: 'Штанга',
  cable: 'Блок',
  lowCable: 'Нижний блок',
  kettlebells: 'Гири',
  bands: 'Резинки',
  'foam roll': 'Ролл',
  'medicine ball': 'Медбол',
  'exercise ball': 'Фитбол',
  'e-z curl bar': 'EZ-гриф',
  other: 'Другое',
}
export type Muscle = keyof typeof muscles
const id = z.string().min(1).max(200)
const title = z.string().trim().min(1).max(140)
const uuid = z.string().uuid()
const zone = z
  .string()
  .max(80)
  .refine((v) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: v })
      return true
    } catch {
      return false
    }
  })
export const dateSchema = z.iso.date()
export const exerciseSchema = z.object({
  id,
  name: title,
  primary: z
    .array(z.enum(Object.keys(muscles) as Muscle[]))
    .min(1)
    .max(20),
  secondary: z.array(z.enum(Object.keys(muscles) as Muscle[])).max(20),
  equipment: z.enum(Object.keys(equipment) as (keyof typeof equipment)[]),
  aliases: z.array(title).max(20),
})
// Relationships come only from the public catalog, never from user input.
export type Exercise = z.infer<typeof exerciseSchema> & {
  unilateral?: string
  perSide?: boolean
  movement?: string
}
const positive = z.int().min(1).max(9999)
export const maxSets = 50
const base = z.object({
  ex: id,
  count: z.int().min(1).max(maxSets),
  kind: z.enum(['reps', 'time', 'side']),
  min: positive.optional(),
  max: positive.optional(),
  note: z.string().max(1000),
})
const alternative = base.refine((v) => (v.min ? !v.max || v.max >= v.min : v.ex === 'bird' && !v.max))
export const planSchema = base
  .extend({ alt: alternative.optional() })
  .refine((v) => (v.min ? !v.max || v.max >= v.min : v.ex === 'bird' && !v.max))
export type Plan = z.infer<typeof planSchema>
export const programSchema = z
  .object({
    id,
    name: title,
    days: z
      .array(z.object({ id, name: title, plans: z.array(planSchema).max(120) }))
      .min(1)
      .max(200),
  })
  .refine((p) => new Set(p.days.map((d) => d.id)).size === p.days.length)
export type Program = z.infer<typeof programSchema>
const waterSchema = z.object({ id: uuid, day: dateSchema, ml: z.int().positive().max(100000) })
export type WaterEntry = z.infer<typeof waterSchema>
const sectionSchema = z.enum(['work', 'warmup', 'drop'])
export type SectionKind = z.infer<typeof sectionSchema>
export const setLabels = { work: 'Рабочий', warmup: 'Разминка', drop: 'Дроп-сет' }
const markSchema = z.object({
  techniqueIssue: z.boolean().optional(),
  rpe: z.number().min(1).max(10).multipleOf(0.5).optional(),
  rir: z.int().min(0).max(20).optional(),
  done: z.boolean(),
  weight: z.number().min(0).max(9999).optional(),
  value: positive.optional(),
})
export type Mark = z.infer<typeof markSchema> & { entered?: number }
export const sides = ['left', 'right'] as const
export type Side = (typeof sides)[number]
// Only an override needs a snapshot. Older sets inherit the workout's original plan.
export type SetMode = 'side' | 'reps'
export type SetResult = Mark &
  Partial<Record<Side, Mark>> & {
    section?: SectionKind
    variant?: { kind: SetMode; exercise: Exercise }
  }
export function sideMark(m: SetResult, side: Side): Mark {
  // An earlier client saved both sides as a single joint mark.
  if (!m.left && !m.right && m.done)
    return { done: true, weight: m.weight, value: m.value, entered: m.entered }
  return m[side] ?? { done: false }
}
export const partial = (m: SetResult) => !m.done && !!(m.left?.done || m.right?.done)
export const recorded = (m: SetResult) => m.done || partial(m)
const filled = (m?: Mark) => !!m && (m.done || m.weight != null || m.value != null)
export const hasResult = (m: SetResult) => filled(m) || filled(m.left) || filled(m.right)
export type Item = {
  superset?: string
  sourceIndex?: number
  switchedFrom?: Plan
  plan: Plan
  exercise: Exercise
  marks: SetResult[]
  skipped?: boolean
  retired?: boolean
}
export function setPlan(i: Item, m: SetResult): Plan {
  const { variant } = m
  if (!variant) return i.plan
  const ex = variant.exercise.id
  const base = i.plan.alt?.ex === ex ? i.plan.alt : i.plan
  return { ...base, ex, kind: variant.kind, count: i.plan.count }
}
export const setExercise = (i: Item, m: SetResult) => m.variant?.exercise ?? i.exercise
export function pairedExercise(i: Item, catalog: Exercise[]) {
  const { ex, kind } = i.plan
  if (kind === 'time') return
  const base = catalog.find((e) => e.id === ex)
  if (!base) return
  if (kind === 'reps') return catalog.find((e) => e.id === base.unilateral)
  // A plan may also specify per-side reps on the bilateral exercise itself.
  if (base.unilateral) return base
  const sources = catalog.filter((e) => e.unilateral === ex)
  // Some one-sided exercises are shared by more than one two-sided exercise.
  return (
    sources.find((e) => e.id === i.switchedFrom?.ex || e.id === i.plan.alt?.ex) ??
    sources.find((e) => e.id === 'Leg_Press' || e.id === 'Wide-Grip_Lat_Pulldown') ??
    sources[0]
  )
}
export type Session = {
  id: string
  program: string
  programName: string
  day: string
  name: string
  start: number
  paused?: number
  breaks: number
  restStarted?: number
  restingFor?: string
  items: Item[]
}
export const defaultRest = 90
export function restRemaining(session: Session, seconds: number, now: number) {
  if (session.restStarted == null) return 0
  return Math.max(0, Math.min(seconds, Math.ceil((session.restStarted + seconds * 1000 - now) / 1000)))
}
export function translateExercises(sessions: (Session | undefined)[], catalog: Exercise[]) {
  const names = new Map(catalog.map((e) => [e.id, e.name]))
  for (const session of sessions)
    for (const item of session?.items ?? []) {
      item.exercise.name = names.get(item.exercise.id) ?? item.exercise.name
      for (const { variant } of item.marks)
        if (variant) variant.exercise.name = names.get(variant.exercise.id) ?? variant.exercise.name
    }
}
export const historyPageSize = 20
export type History = Session & {
  date: string
  end: number
  ms: number
  met: number
  kg?: number
  kcal?: number
}
const measureNumber = z.number().positive().max(999).optional()
export const measurementSchema = z
  .object({
    day: dateSchema,
    kg: measureNumber,
    chest: measureNumber,
    waist: measureNumber,
    arm: measureNumber,
    thigh: measureNumber,
  })
  .refine((m) => Object.values(m).some((v) => typeof v === 'number'))
export type Measurement = z.infer<typeof measurementSchema>
const exercisePref = z.object({
  ex: id,
  note: z.string().max(500),
  seconds: z.int().min(1).max(3600).optional(),
  step: z.number().min(0.01).max(100).optional(),
})
const goal = z.number().positive().max(100000).optional()
const goals = z.object({ kcal: goal, p: goal, f: goal, c: goal })
const look = z.object({
  theme: z.enum(['light', 'dark', 'system']),
  accent: z.enum(['violet', 'mint', 'ocean', 'rose']),
  sound: z.boolean(),
  vibrate: z.boolean(),
})
export type Appearance = z.infer<typeof look>
export const defaultLook: Appearance = { theme: 'light', accent: 'violet', sound: false, vibrate: true }
const bundleSchema = z.object({
  id: uuid,
  name: title,
  meal: mealSchema.refine((m) => !!m.items?.length),
})
export type State = {
  appearance?: Appearance
  measurements?: Measurement[]
  exercisePrefs?: z.infer<typeof exercisePref>[]
  goals?: z.infer<typeof goals>
  favourites?: string[]
  bundles?: z.infer<typeof bundleSchema>[]
  programs: Program[]
  active: string | null
  next: Record<string, string>
  custom: Exercise[]
  kg?: number
  zone: string
  session?: Session
  restSeconds?: number
  meals: Meal[]
  products?: Product[]
  water?: WaterEntry[]
  waterGoal?: number
}
export type Activity = {
  day: string
  steps: number | null
  kcal: number | null
  updated: number
  zone: string
}
export type Hint = { ex: string; side: string; kind: string; weight: number | null; reps: number | null }
export type Snapshot = {
  next?: number
  days: string[]
  hints: Hint[]
  state: State
  rev: number
  history: History[]
  catalog: Exercise[]
  activity: Activity[]
  hasKey: boolean
  user: string
  owner: string
}
export type Template = { program: Program; custom: Exercise[] }
export const activitySchema = z
  .object({
    day: dateSchema,
    zone,
    steps: z.int().min(0).max(1000000).nullish(),
    kcal: z.number().min(0).max(100000).nullish(),
  })
  .strict()
const index = z.int().min(0)
const edit = { session: uuid, index }
const setEdit = { ...edit, set: index, confirmed: z.boolean().optional() }
export const commandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('appearance'), appearance: look }),
  z.object({ type: z.literal('measurement'), entry: measurementSchema }),
  z.object({ type: z.literal('unmeasure'), day: dateSchema }),
  z.object({ type: z.literal('preference'), pref: exercisePref }),
  z.object({ type: z.literal('goals'), goals }),
  z.object({ type: z.literal('favourite'), id: z.string().min(1).max(250), on: z.boolean() }),
  z.object({ type: z.literal('bundle'), bundle: bundleSchema }),
  z.object({ type: z.literal('unbundle'), id: uuid }),
  z.object({ type: z.literal('section'), ...edit, set: index, section: sectionSchema }),
  z.object({ type: z.literal('superset'), ...edit, partner: index.optional() }),
  z.object({ type: z.literal('profile'), kg: z.number().positive().max(999).optional(), zone }),
  z.object({ type: z.literal('exercise'), exercise: exerciseSchema }),
  z.object({ type: z.literal('program'), program: programSchema }),
  z.object({ type: z.literal('deleteProgram'), id }),
  z.object({ type: z.literal('activate'), id }),
  z.object({ type: z.literal('copy'), code: uuid }),
  z.object({ type: z.literal('product'), product: productSchema }),
  z.object({ type: z.literal('water'), entry: waterSchema }),
  z.object({ type: z.literal('deleteWater'), id: uuid }),
  z.object({ type: z.literal('waterGoal'), ml: z.int().positive().max(100000).optional() }),
  z.object({ type: z.literal('meal'), meal: mealSchema }),
  z.object({ type: z.literal('deleteMeal'), id: uuid }),
  z.object({ type: z.literal('deleteWorkout'), id: uuid }),
  z.object({ type: z.literal('start'), day: id, session: uuid }),
  z.object({ type: z.literal('pause'), session: uuid, paused: z.boolean() }),
  z.object({ type: z.literal('restDuration'), session: uuid, seconds: z.int().min(1).max(3600) }),
  z.object({ type: z.literal('skipRest'), session: uuid }),
  z.object({
    type: z.literal('mark'),
    ...edit,
    set: index,
    side: z.enum(sides).optional(),
    mark: markSchema,
  }),
  z.object({ type: z.literal('addSet'), ...edit }),
  z.object({ type: z.literal('removeSet'), ...setEdit }),
  z.object({ type: z.literal('setMode'), ...setEdit, kind: z.enum(['reps', 'side']) }),
  z.object({ type: z.literal('unilateral'), ...edit }),
  z.object({ type: z.literal('saveVariant'), ...edit }),
  z.object({ type: z.literal('move'), ...edit, to: index }),
  z.object({ type: z.literal('skip'), ...edit }),
  z.object({ type: z.literal('remove'), ...edit }),
  z.object({ type: z.literal('replace'), ...edit, plan: planSchema }),
  z.object({ type: z.literal('append'), session: uuid, plan: planSchema }),
  z.object({ type: z.literal('transfer'), session: uuid }),
  z.object({ type: z.literal('finish'), session: uuid, discard: z.boolean() }),
])
export type Command = z.infer<typeof commandSchema>
export const mutationSchema = z.object({
  rev: index,
  id: uuid,
  at: z.int().positive(),
  command: commandSchema,
})
export type Mutation = z.infer<typeof mutationSchema>
export function plan(ex: string, min = 10, max?: number, count = 3, kind: Plan['kind'] = 'reps'): Plan {
  return { ex, min, max, count, kind, note: '' }
}
export function initial(tz: string): State {
  const face = () => plan('Face_Pull', 15)
  const starter: Program = {
    id: 'full',
    name: 'Фулл бади A/B/C',
    days: [
      {
        id: 'A',
        name: 'День A',
        plans: [
          plan('Leg_Press', 10, 12),
          plan('Dumbbell_Bench_Press', 8, 10),
          plan('Wide-Grip_Lat_Pulldown', 10, 12),
          plan('chest_row', 10, 12),
          face(),
          plan('Plank', 30, 45, 3, 'time'),
        ],
      },
      {
        id: 'B',
        name: 'День B',
        plans: [
          plan('high_press', 10, 12),
          plan('Seated_Leg_Curl', 12, 15),
          plan('Machine_Bench_Press'),
          plan('Seated_Cable_Rows', 10, 12),
          plan('Reverse_Machine_Flyes', 15),
          {
            ...plan('Hyperextensions_Back_Extensions', 10, 12, 2),
            alt: {
              ex: 'bird',
              count: 1,
              kind: 'side',
              note: 'Один дополнительный подход. Число повторов уточнить по PDF.',
            },
          },
        ],
      },
      {
        id: 'C',
        name: 'День C',
        plans: [
          { ...plan('belt'), alt: plan('single_press', 10, undefined, 3, 'side') },
          plan('incline30', 8, 10),
          plan('Butterfly', 12, 15),
          plan('Close-Grip_Front_Lat_Pulldown', 10, 12),
          plan('Leg_Extensions', 12),
          face(),
        ],
      },
    ],
  }
  return {
    programs: [starter],
    active: 'full',
    next: { full: 'A' },
    zone: zone.safeParse(tz).success ? tz : 'Europe/Moscow',
    custom: [],
    meals: [],
  }
}
export const localDay = (t: number, zone: string) =>
  new Intl.DateTimeFormat('sv-SE', {
    timeZone: zone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(t)
export const elapsed = (s: Session, t: number) => Math.max(0, (s.paused ?? t) - s.start - s.breaks)
export const performed = (s: Session) => s.items.filter((i) => i.marks.some(recorded))
// Keep one item for counting exercises. Split by actual variant only for the map and past results.
export function performedVariants(s: Session) {
  const groups = new Map<string, Item>()
  for (const i of s.items)
    for (const m of i.marks) {
      if (!recorded(m)) continue
      const plan = setPlan(i, m)
      const key = JSON.stringify([plan.kind, plan.ex, setExercise(i, m).equipment])
      let group = groups.get(key)
      if (!group) {
        group = { exercise: setExercise(i, m), plan, marks: [] }
        groups.set(key, group)
      }
      group.marks.push(m)
    }
  return [...groups.values()]
}
export const partialCount = (s: Session) =>
  s.items.reduce((n, i) => n + i.marks.filter(partial).length, 0)
export const completed = (s: Session) => s.items.filter((i) => i.marks.some((m) => m.done))
export const setCount = (s: Session) =>
  s.items.reduce((n, i) => n + i.marks.filter((m) => m.done).length, 0)
export function eaten(meals: Meal[], day: string) {
  return dayStats(meals, day).kcal ?? 0
}
export function waterOn(s: State, day: string) {
  return (s.water || []).filter((v) => v.day === day)
}
export function ensure<T>(
  v: T,
  msg = 'Данные изменились. Обновите страницу.',
): asserts v is NonNullable<T> {
  if (!v) throw new Error(msg)
}
export const refs = (p: Program) =>
  new Set(p.days.flatMap((d) => d.plans.flatMap((x) => (x.alt ? [x.ex, x.alt.ex] : [x.ex]))))
export function share(s: State, id: string): Template {
  const p = s.programs.find((p) => p.id === id)
  ensure(p)
  const ids = refs(p)
  return {
    program: programSchema.parse(p),
    custom: s.custom
      .filter((e) => ids.has(e.id))
      .map((e) => ({ ...exerciseSchema.parse(e), aliases: [] })),
  }
}
export function apply(
  state: State,
  catalog: Exercise[],
  mutation: Mutation,
  copy?: Template,
): { state: State; finished?: History } {
  const s = structuredClone(state),
    { command: c, at, id: op } = mutation
  const library = new Map([...catalog, ...s.custom].map((e) => [e.id, e]))
  const item = (plan: Plan): Item => {
    const exercise = library.get(plan.ex)
    ensure(exercise, 'Упражнение не найдено')
    if (plan.alt) ensure(library.has(plan.alt.ex))
    return { plan, exercise, marks: Array.from({ length: plan.count }, () => ({ done: false })) }
  }
  switch (c.type) {
    case 'appearance':
      s.appearance = c.appearance
      break
    case 'goals':
      s.goals = c.goals
      break
    case 'favourite': {
      const ids = (s.favourites || []).filter((x) => x !== c.id)
      s.favourites = c.on ? [c.id, ...ids] : ids
      ensure(s.favourites.length <= 500, 'Лимит избранного — 500')
      break
    }
    case 'bundle':
      s.bundles = [c.bundle, ...(s.bundles || []).filter((x) => x.id !== c.bundle.id)]
      ensure(
        s.bundles.length <= 50 && JSON.stringify(s.bundles).length <= 120000,
        'Удалите ненужные наборы или сократите состав',
      )
      break
    case 'unbundle':
      s.bundles = s.bundles?.filter((x) => x.id !== c.id)
      break
    case 'measurement':
    case 'unmeasure': {
      const day = c.type === 'measurement' ? c.entry.day : c.day
      ensure(day <= localDay(at, s.zone), 'Выберите прошедший день или сегодня')
      const previous = s.measurements || []
      const latest = previous.find((x) => x.kg != null)
      const rows = previous.filter((x) => x.day !== day)
      if (c.type === 'measurement') rows.push(c.entry)
      s.measurements = rows.sort((a, b) => b.day.localeCompare(a.day))
      const weight = s.measurements.find((x) => x.kg != null)
      if (weight?.day === day || (latest?.day === day && latest.kg === s.kg)) s.kg = weight?.kg
      break
    }
    case 'preference':
      if (s.session?.restingFor === c.pref.ex && !restRemaining(s.session, restTime(s, c.pref.ex), at)) {
        delete s.session.restStarted
        delete s.session.restingFor
      }
      s.exercisePrefs = [c.pref, ...(s.exercisePrefs || []).filter((x) => x.ex !== c.pref.ex)]
      ensure(JSON.stringify(s.exercisePrefs).length < 120000, 'Слишком много заметок')
      break
    case 'profile':
      if (c.kg && c.kg !== s.kg) {
        const day = localDay(at, c.zone)
        const rows = s.measurements || []
        s.measurements = [
          { ...rows.find((r) => r.day === day), day, kg: c.kg },
          ...rows.filter((r) => r.day !== day),
        ]
      }
      s.kg = c.kg
      s.zone = c.zone
      break
    case 'exercise': {
      const x = c.exercise
      ensure(uuid.safeParse(x.id).success && !catalog.some((e) => e.id === x.id))
      const idx = s.custom.findIndex((e) => e.id === x.id)
      if (idx < 0) s.custom.push(x)
      else s.custom[idx] = x
      break
    }
    case 'copy': {
      ensure(copy, 'Шаблон не найден')
      const p = structuredClone(copy.program)
      p.id = op
      for (const [index, e] of copy.custom.entries()) {
        const newId = op.slice(0, 24) + (index + 1).toString(16).padStart(12, '0')
        s.custom.push({ ...e, id: newId })
        for (const d of p.days)
          for (const x of d.plans) {
            if (x.ex === e.id) x.ex = newId
            if (x.alt?.ex === e.id) x.alt.ex = newId
          }
      }
      s.programs.push(p)
      s.active ??= p.id
      s.next[p.id] = p.days[0].id
      break
    }
    case 'program': {
      const p = c.program
      ensure(p.id === 'full' || uuid.safeParse(p.id).success)
      for (const key of refs(p)) ensure(library.has(key), 'Упражнение недоступно')
      const idx = s.programs.findIndex((v) => v.id === p.id)
      if (idx < 0) s.programs.push(p)
      else s.programs[idx] = p
      s.active ??= p.id
      if (!p.days.some((d) => d.id === s.next[p.id])) s.next[p.id] = p.days[0].id
      break
    }
    case 'deleteProgram': {
      const index = s.programs.findIndex((p) => p.id === c.id)
      ensure(index >= 0, 'Программа не найдена')
      ensure(s.session?.program !== c.id, 'Сначала завершите тренировку по этой программе')
      s.programs.splice(index, 1)
      delete s.next[c.id]
      if (s.active === c.id) s.active = s.programs[0]?.id ?? null
      break
    }
    case 'activate':
      ensure(s.programs.some((p) => p.id === c.id))
      s.active = c.id
      break
    case 'product':
      if (c.product.barcode)
        ensure(
          !s.products?.some(
            (p) => p.id !== c.product.id && p.barcode && gtin(p.barcode) === gtin(c.product.barcode!),
          ),
          'Этот штрихкод уже есть в ваших продуктах',
        )
      s.products = [c.product, ...(s.products || []).filter((v) => v.id !== c.product.id)]
      break
    case 'waterGoal':
      s.waterGoal = c.ml
      break
    case 'water':
      s.water = [c.entry, ...(s.water || []).filter((v) => v.id !== c.entry.id)]
      break
    case 'deleteWater':
      s.water = (s.water || []).filter((v) => v.id !== c.id)
      break
    case 'meal': {
      const m = mealSnapshot(c.meal)
      s.meals = s.meals.filter((v) => v.id !== m.id && !(m.total && v.day === m.day && v.total))
      s.meals.push(m)
      break
    }
    case 'deleteWorkout':
      // Only the history table changes. Keep the current program day and session.
      break
    case 'deleteMeal':
      s.meals = s.meals.filter((v) => v.id !== c.id)
      break
    case 'start': {
      ensure(!s.session)
      const p = s.programs.find((p) => p.id === s.active)
      ensure(p)
      const d = p.days.find((d) => d.id === c.day)
      ensure(d)
      s.session = {
        program: p.id,
        programName: p.name,
        day: d.id,
        name: d.name,
        id: c.session,
        start: at,
        breaks: 0,
        items: d.plans.map((plan, sourceIndex) => ({ ...item(plan), sourceIndex })),
      }
      break
    }
    default: {
      const w = s.session
      ensure(w)
      ensure(w.id === c.session)
      const p = s.programs.find((p) => p.id === w.program)
      ensure(p)
      const di = p.days.findIndex((d) => d.id === w.day)
      const clearRest = () => {
        delete w.restStarted
        delete w.restingFor
      }
      if (c.type === 'skipRest') {
        clearRest()
      } else if (c.type === 'restDuration') {
        if (!restRemaining(w, restTime(s, w.restingFor), at)) clearRest()
        if (w.restingFor && s.exercisePrefs?.some((x) => x.ex === w.restingFor && x.seconds)) {
          s.exercisePrefs.find((x) => x.ex === w.restingFor)!.seconds = c.seconds
        } else s.restSeconds = c.seconds
        if (!restRemaining(w, c.seconds, at)) clearRest()
      } else if (c.type === 'pause') {
        if (c.paused) w.paused ??= at
        else if (w.paused) {
          w.breaks += Math.max(0, at - w.paused)
          delete w.paused
        }
      } else if (c.type === 'finish') {
        clearRest()
        delete s.session
        if (!performed(w).length) {
          ensure(c.discard, 'Нет выполненных подходов')
          break
        }
        ensure(!c.discard)
        const ms = elapsed(w, at),
          met = 3.5,
          kg = s.kg
        if (di >= 0 && setCount(w) > 0) s.next[p.id] = p.days[(di + 1) % p.days.length].id
        return {
          state: s,
          finished: {
            ...w,
            end: at,
            ms,
            date: localDay(at, s.zone),
            met,
            kg,
            kcal: kg ? Math.round(((met - 1) * kg * ms) / 3600000) : undefined,
          },
        }
      } else if (c.type === 'transfer') {
        ensure(di >= 0, 'Этот день удалён из программы')
        const kept = w.items.filter((i) => !i.retired && !i.skipped && i.marks.length)
        p.days[di].plans = kept.map((i, sourceIndex) => {
          i.sourceIndex = sourceIndex
          delete i.switchedFrom
          i.plan = { ...i.plan, count: i.marks.length }
          return i.plan
        })
        for (const i of w.items) if (!kept.includes(i)) delete i.sourceIndex
        programSchema.parse(p)
      } else if (c.type === 'append') {
        ensure(w.items.length < 120)
        w.items.push(item(c.plan))
      } else {
        const i = w.items[c.index]
        ensure(i)
        switch (c.type) {
          case 'section': {
            const m = i.marks[c.set]
            ensure(m && !i.retired && !i.skipped)
            ensure(c.set !== 0 || c.section !== 'drop')
            if (c.section === 'work') delete m.section
            else m.section = c.section
            if (
              c.section === 'drop' &&
              !m.done &&
              i.marks[c.set - 1]?.done &&
              w.restingFor === setExercise(i, i.marks[c.set - 1]).id
            )
              clearRest()
            break
          }
          case 'superset': {
            ensure(!i.skipped && !i.retired)
            const other = c.partner == null ? undefined : w.items[c.partner]
            if (c.partner != null)
              ensure(
                i.marks.length &&
                  other &&
                  other.marks.length &&
                  other !== i &&
                  !other.skipped &&
                  !other.retired &&
                  (!other.superset || other.superset === i.superset),
              )
            const old = i.superset
            if (old) for (const it of w.items) if (it.superset === old) delete it.superset
            if (other) i.superset = other.superset = op
            break
          }
          case 'skip':
            if (i.superset) {
              const group = i.superset
              for (const it of w.items) if (it.superset === group) delete it.superset
            }
            i.skipped = !i.skipped
            break
          case 'addSet':
            ensure(!i.skipped && !i.retired && i.marks.length < maxSets)
            i.marks.push({ done: false })
            break
          case 'removeSet':
          case 'setMode': {
            const m = i.marks[c.set]
            ensure(m && !i.skipped && !i.retired)
            ensure(!hasResult(m) || c.confirmed, 'Подтвердите удаление результата')
            if (c.type === 'removeSet') {
              i.marks.splice(c.set, 1)
              if (!i.marks.length && i.superset) {
                const group = i.superset
                for (const it of w.items) if (it.superset === group) delete it.superset
              }
              if (i.marks[0]?.section === 'drop') delete i.marks[0].section
              break
            }
            const paired = pairedExercise(i, catalog)
            ensure(paired, 'Нет такого варианта')
            ensure(c.kind !== setPlan(i, m).kind, 'Вариант уже выбран')
            i.marks[c.set] =
              c.kind === i.plan.kind
                ? { done: false }
                : { done: false, variant: { kind: c.kind, exercise: paired } }
            if (m.section) i.marks[c.set].section = m.section
            break
          }
          case 'mark': {
            const m = i.marks[c.set]
            ensure(m)
            const mark = c.mark.done ? { ...c.mark, entered: mutation.rev + 1 } : { done: false }
            if (setPlan(i, m).kind === 'side') {
              ensure(c.side, 'Выберите сторону')
              const pair = { left: sideMark(m, 'left'), right: sideMark(m, 'right') }
              pair[c.side] = mark
              i.marks[c.set] = { ...pair, done: pair.left.done && pair.right.done }
            } else {
              ensure(!c.side)
              i.marks[c.set] = mark
            }
            if (m.section) i.marks[c.set].section = m.section
            if (m.variant) i.marks[c.set].variant = m.variant
            // Use the time of the original tap, even if an offline queue is replayed later.
            if (!m.done && i.marks[c.set].done) {
              if (chainNext(w, c.index, c.set) != null) clearRest()
              else {
                w.restStarted = at
                w.restingFor = setExercise(i, m).id
              }
            }
            if (i.retired && !i.marks.some(recorded)) w.items.splice(c.index, 1)
            break
          }
          case 'saveVariant': {
            ensure(!i.retired && i.switchedFrom && i.sourceIndex != null && di >= 0)
            const plans = p.days[di].plans
            ensure(
              JSON.stringify(plans[i.sourceIndex!]) === JSON.stringify(i.switchedFrom),
              'План дня изменился. Откройте редактор программы.',
            )
            ensure(i.marks.length, 'Сначала добавьте подход')
            plans[i.sourceIndex!] = { ...i.plan, count: i.marks.length }
            delete i.switchedFrom
            break
          }
          case 'move':
            ensure(w.items[c.to])
            w.items.splice(c.to, 0, ...w.items.splice(c.index, 1))
            break
          case 'unilateral':
          case 'replace':
          case 'remove': {
            ensure(!i.retired)
            let replacement: Item | undefined
            if (c.type === 'unilateral') {
              const ex = library.get(i.plan.ex)?.unilateral
              ensure(ex)
              ensure(i.plan.kind === 'reps', 'Нет варианта для этого упражнения')
              const variant =
                i.plan.alt?.ex === ex ? i.plan.alt : { ...i.plan, ex, note: '', alt: undefined }
              replacement = {
                ...item({ ...variant, kind: 'side', count: i.marks.length || variant.count }),
                sourceIndex: i.sourceIndex,
                switchedFrom: i.plan,
              }
            } else if (c.type === 'replace') replacement = item(c.plan)
            if (i.superset) {
              const group = i.superset
              if (replacement) replacement.superset = group
              else for (const it of w.items) if (it.superset === group) delete it.superset
              delete i.superset
            }
            const keep = i.marks.some(recorded)
            if (keep) i.retired = true
            w.items.splice(c.index + Number(keep), keep ? 0 : 1, ...(replacement ? [replacement] : []))
            break
          }
        }
      }
    }
  }
  return { state: s }
}

export function restTime(s: State, ex?: string) {
  return s.exercisePrefs?.find((x) => x.ex === ex)?.seconds ?? s.restSeconds ?? defaultRest
}
// A drop follows immediately. Superset partners share a break after a full round.
export function chainNext(w: Session, index: number, set: number) {
  const item = w.items[index]
  const next = item.marks[set + 1]
  if (next?.section === 'drop' && !next.done) return index
  if (!item.superset || item.marks[set].section === 'warmup') return
  const partner = w.items.findIndex(
    (i, k) => k !== index && i.superset === item.superset && !i.retired && !i.skipped,
  )
  if (partner < 0) return
  const rounds = (i: Item) =>
    i.marks.filter((m) => m.section !== 'warmup' && m.section !== 'drop' && m.done).length
  const other = w.items[partner]
  if (rounds(item) > rounds(other) && other.marks.some((m) => !m.done)) return partner
}

// A timestamp from the device may go backwards. Revision orders the entries even after editing an earlier set.
export function hintFor(data: Snapshot, p: Plan, side?: Side, equipment?: Exercise['equipment']) {
  const pick = (s: Session) =>
    s.items
      .flatMap((x) =>
        x.marks.flatMap((m) => {
          if (m.section) return []
          const actual = setPlan(x, m)
          if (
            actual.ex !== p.ex ||
            actual.kind !== p.kind ||
            (equipment && setExercise(x, m).equipment !== equipment)
          )
            return []
          return [side ? sideMark(m, side) : m]
        }),
      )
      .filter((m) => m.done)
      .reverse()
      .sort((a, b) => (b.entered ?? 0) - (a.entered ?? 0))
  // Older pages can have gaps after loading a specific day. The D1 index covers them all.
  const history = data.next ? data.history.slice(0, historyPageSize) : data.history
  const recent = [...(data.state.session ? pick(data.state.session) : []), ...history.flatMap(pick)]
  // The old index has no equipment column. A personal exercise can change machines under the same ID.
  const prior =
    !data.next || (equipment && data.state.custom.some((e) => e.id === p.ex))
      ? undefined
      : data.hints?.find((h) => h.ex === p.ex && h.kind === p.kind && h.side === (side || ''))
  return {
    weight: recent.find((m) => m.weight != null)?.weight ?? prior?.weight ?? undefined,
    value: recent.find((m) => m.value != null)?.value ?? prior?.reps ?? p.min,
  }
}
