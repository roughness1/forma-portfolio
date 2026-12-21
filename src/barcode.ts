import type { Unit, Product } from './nutrition'
export type Lookup =
  | { status: 'found'; unit: Unit; source: 'personal' | 'forma' | 'off' }
  | { status: 'missing' | 'offline' | 'invalid' | 'limited' | 'unconfigured' }
// A GTIN-14 lookup key preserves the check digit and unifies UPC-A and zero-prefixed EAN-13.
export function gtin(raw: string) {
  const code = raw.replace(/[ -]/g, '')
  if (!/^(?:\d{8}|\d{12,14})$/.test(code) || /^0+$/.test(code)) return ''
  const key = code.padStart(14, '0')
  return [...key].reduce((n, c, i) => n + Number(c) * (i % 2 ? 1 : 3), 0) % 10 ? '' : key
}
export const asUnit = (x: Product): Unit => ({
  ...x,
  ...(x.measure === 'ml' ? { ml: 100 } : { grams: 100 }),
})
export const shared: Unit[] = [
  {
    id: 'gtin-5449000000996',
    barcode: '5449000000996',
    name: 'Кола Оригинальная',
    brand: 'Coca-Cola',
    ml: 100,
    pack: 330,
    kcal: 42,
    p: 0,
    f: 0,
    c: 10.6,
    source: 'https://www.htdrinks.co.uk/products/DetailsPortal.asp?product_code=021656',
  },
]
export function localProduct(code: string, personal: Product[]): Lookup | undefined {
  const key = gtin(code)
  if (!key) return { status: 'invalid' }
  const mine = personal.find((p) => p.barcode && gtin(p.barcode) === key)
  if (mine) return { status: 'found', unit: asUnit(mine), source: 'personal' }
  const found = shared.find((p) => gtin(p.barcode!) === key)
  if (found) return { status: 'found', unit: found, source: 'forma' }
}
