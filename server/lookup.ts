import { gtin, localProduct, type Lookup } from '../src/barcode'
import type { Product, Unit } from '../src/nutrition'
import type { Config, Store } from './api'
function amount(value: unknown) {
  const n = value == null || String(value).trim() === '' ? NaN : Number(value)
  return Number.isFinite(n) && n >= 0 && n <= 100000 ? n : undefined
}
export function normalizeOff(code: string, p: Record<string, unknown>): Unit {
  const raw = String(p.quantity || '').trim()
  const match = raw.match(/^(\d+(?:[.,]\d+)?)\s*(ml|cl|l|g|kg|г|кг|мл|л)$/i)
  const unit = String(p.product_quantity_unit || match?.[2] || '').toLowerCase()
  const ml = ['ml', 'cl', 'l', 'мл', 'л'].includes(unit)
  const size =
    amount(p.product_quantity) ??
    (match
      ? Number(match[1].replace(',', '.')) *
        (['kg', 'кг', 'л', 'l'].includes(unit) ? 1000 : unit === 'cl' ? 10 : 1)
      : undefined)
  const n = (p.nutriments ?? {}) as Record<string, unknown>
  return {
    id: 'off-' + gtin(code),
    name: String(p.product_name_ru || p.product_name || 'Продукт ' + code).slice(0, 150),
    barcode: code,
    brand: String(p.brands || '').slice(0, 120),
    size: raw.slice(0, 120),
    pack: size && size <= 50000 && (ml || ['kg', 'кг', 'g', 'г'].includes(unit)) ? size : undefined,
    ...(ml ? { ml: 100 } : { grams: 100 }),
    source: 'https://world.openfoodfacts.org/product/' + code,
    kcal: amount(n['energy-kcal_100g']),
    p: amount(n.proteins_100g),
    f: amount(n.fat_100g),
    c: amount(n.carbohydrates_100g),
  }
}
export async function lookup(
  db: Store,
  env: Config,
  personal: Product[],
  raw: string,
  staging = false,
): Promise<Lookup> {
  const local = localProduct(raw, personal)
  if (local) return local
  const key = gtin(raw),
    now = Date.now()
  const code = key.startsWith('000000') ? key.slice(6) : key.startsWith('0') ? key.slice(1) : key
  const cacheKey = (staging ? 'test:' : '') + key
  const [saved] = await db.all<{ payload: string }>(
    'SELECT payload FROM off_cache WHERE code=? AND expires>?',
    cacheKey,
    now,
  )
  if (saved) return JSON.parse(saved.payload)
  if (!env.OFF_CONTACT?.includes('@')) return { status: 'unconfigured' }
  await db.run('DELETE FROM off_cache WHERE expires<=?', now)
  await db.run('DELETE FROM off_requests WHERE t<=?', now - 60000)
  if (
    !(await db.run(
      'INSERT INTO off_requests SELECT ? WHERE (SELECT count(*) FROM off_requests)<15',
      now,
    ))
  )
    return { status: 'limited' }
  const fields =
    'code,product_name_ru,product_name,brands,quantity,product_quantity,product_quantity_unit,nutriments'
  // API 3.4 pins the version that returns nutriments.*_100g.
  const url =
    'https://world.openfoodfacts.' +
    (staging ? 'net' : 'org') +
    '/api/v3.4/product/' +
    code +
    '.json?fields=' +
    fields
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Forma/1.0 (' + env.OFF_CONTACT + ')',
        ...(staging ? { Authorization: 'Basic ' + btoa('off:off') } : {}),
      },
      signal: AbortSignal.timeout(7500),
      redirect: 'error',
    })
    if (res.status === 429) return { status: 'limited' }
    if (!res.ok && res.status !== 404) return { status: 'offline' }
    const body = (await res.json()) as {
      product?: Record<string, unknown>
      result?: { id: string }
      status?: number
    }
    let result: Lookup
    if (body.result?.id === 'product_not_found' || body.status === 0) result = { status: 'missing' }
    else if (res.ok && body.product && (!body.product.code || gtin(String(body.product.code)) === key))
      result = { status: 'found', unit: normalizeOff(code, body.product), source: 'off' }
    else return { status: 'offline' }
    await db.run(
      'INSERT OR REPLACE INTO off_cache VALUES(?,?,?)',
      cacheKey,
      JSON.stringify(result),
      now + (result.status === 'found' ? 86400000 : 900000),
    )
    return result
  } catch {
    return { status: 'offline' }
  }
}
