import { gtin } from './barcode'
import { z } from 'zod'
export const keys = ['kcal', 'p', 'f', 'c'] as const
export const titles = { kcal: 'Калории', p: 'Белки', f: 'Жиры', c: 'Углеводы' }
const number = z.number().min(0).max(100000)
const nutrients = z.object({
  kcal: number.optional(),
  p: number.optional(),
  f: number.optional(),
  c: number.optional(),
})
export type Nutrition = z.infer<typeof nutrients>
const label = {
  barcode: z
    .string()
    .regex(/^\d{8,14}$/)
    .refine((v) => !!gtin(v))
    .optional(),
  brand: z.string().max(120).optional(),
  pack: z.number().positive().max(50000).optional(),
  source: z
    .string()
    .url()
    .regex(/^https:\/\//)
    .max(400)
    .optional(),
  measure: z.enum(['g', 'ml']).optional(),
}
export const productSchema = nutrients
  .extend({ ...label, id: z.string().uuid(), name: z.string().trim().min(1).max(150) })
  .refine((x) => keys.some((k) => x[k] != null))
export type Product = z.infer<typeof productSchema>
const unit = nutrients.extend({
  ...label,
  id: z.string().min(1).max(250),
  name: z.string().min(1).max(250),
  size: z.string().max(120).optional(),
  grams: z.number().positive().optional(),
  ml: z.number().positive().optional(),
})
export type Unit = z.infer<typeof unit>
const portion = z.object({
  unit,
  quantity: z.number().positive().max(10000),
  volume: z.number().positive().max(50000).optional(),
  weight: z.number().positive().max(50000).optional(),
})
const line = portion.extend({
  kind: z.enum(['product', 'menu']),
  parts: z.array(portion).max(50).optional(),
})
export type Line = z.infer<typeof line>
export type Portion = z.infer<typeof portion>
export const mealSchema = nutrients
  .extend({
    id: z.string().uuid(),
    day: z.iso.date(),
    total: z.boolean(),
    note: z.string().max(500),
    items: z.array(line).min(1).max(100).optional(),
  })
  .refine((m) => (m.items?.length ? !m.total : m.kcal != null))
export type Meal = z.infer<typeof mealSchema>
export type Summary = Nutrition & { incomplete: boolean }
export function sum(rows: (Nutrition & { incomplete?: boolean })[]): Summary {
  const out: Summary = { incomplete: false }
  for (const row of rows) {
    if (row.incomplete) out.incomplete = true
    for (const k of keys) {
      const x = row[k]
      if (x == null) out.incomplete = true
      else out[k] = (out[k] ?? 0) + x
    }
  }
  return out
}
export function calculate(line: Portion & { parts?: Portion[] }): Summary {
  const base = line.parts?.length ? sum(line.parts.map(calculate)) : sum([line.unit])
  const scale =
    line.volume && line.unit.ml
      ? line.volume / line.unit.ml
      : line.weight && line.unit.grams
        ? line.weight / line.unit.grams
        : line.quantity
  for (const key of keys) if (base[key] != null) base[key] *= scale
  return base
}
export function mealStats(m: Meal) {
  return m.items ? sum(m.items.map(calculate)) : sum([m])
}
export function dayStats(meals: Meal[], day: string) {
  const rows = meals.filter((m) => m.day === day)
  const total = rows.find((m) => m.total)
  return sum((total ? [total] : rows).map(mealStats))
}
export function energy(v: Nutrition) {
  return [(v.p ?? 0) * 4, (v.f ?? 0) * 9, (v.c ?? 0) * 4]
}
export function mealSnapshot(m: Meal): Meal {
  if (!m.items) return m
  const { kcal, p, f, c } = mealStats(m)
  return { ...m, kcal, p, f, c }
}
