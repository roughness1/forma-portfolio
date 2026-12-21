import { useState } from 'react'
import { type Unit, type Product, type Nutrition, keys, titles, productSchema } from './nutrition'
import { asUnit, gtin } from './barcode'
import { num } from './Journal'
import { Sheet } from './ui'
import { send, toast } from './store'
export const decimal = (v: string) => Number(v.trim().replace(',', '.'))
export const fmt = (n?: number, unit = ' г') =>
  n == null ? '—' : n.toLocaleString('ru', { maximumFractionDigits: 1 }) + unit
export const calories = (v: Nutrition) => (v.kcal == null ? 'Ккал неизвестны' : num(v.kcal) + ' ккал')
export function Values({ v }: { v: Nutrition & { incomplete?: boolean } }) {
  return (
    <small className="values">
      {keys.every((k) => v[k] == null) ? (
        'КБЖУ не указано' + (v.incomplete ? ' · Неполные данные' : '')
      ) : (
        <>
          {calories(v)} · Б {fmt(v.p)} · Ж {fmt(v.f)} · У {fmt(v.c)}
          {v.incomplete ? ' · Неполные данные' : ''}
        </>
      )}
    </small>
  )
}
export function Inputs({ v, onChange }: { v: Nutrition; onChange: (next: Nutrition) => void }) {
  return (
    <div className="grid2 macroInputs">
      {keys.map((k) => (
        <label key={k}>
          {titles[k]}, {k === 'kcal' ? 'ккал' : 'г'}
          <input
            inputMode="decimal"
            placeholder="Неизвестно"
            defaultValue={v[k]?.toString().replace('.', ',')}
            onChange={(e) =>
              onChange({ ...v, [k]: e.target.value.trim() ? decimal(e.target.value) : undefined })
            }
          />
        </label>
      ))}
    </div>
  )
}
export function Attribution({ unit }: { unit: Unit }) {
  if (!unit.source) return null
  const off = unit.source.startsWith('https://world.openfoodfacts.org/')
  const usda = unit.source.startsWith('https://fdc.nal.usda.gov/')
  return (
    <small className="source">
      {usda && 'Готовое мясо без кожи и костей. Количество масла в источнике не уточняется. '}
      <a href={unit.source} target="_blank" rel="noreferrer">
        {off ? 'Open Food Facts' : usda ? 'USDA SR Legacy' : 'Источник'}
      </a>
      {off && (
        <>
          {' '}
          ·{' '}
          <a href="https://opendatacommons.org/licenses/odbl/1-0/" target="_blank" rel="noreferrer">
            ODbL
          </a>{' '}
          · Сверьте с этикеткой
        </>
      )}
    </small>
  )
}
export function ProductForm({
  close,
  chosen,
  original,
  seed,
  barcode,
}: {
  close: () => void
  chosen: (x: Unit) => void
  original?: Product
  seed?: Unit
  barcode?: string
}) {
  const base = original ?? seed
  const [name, set] = useState(base?.name || ''),
    [v, change] = useState<Nutrition>(base || {})
  const [code, write] = useState(barcode || base?.barcode || ''),
    [brand, setBrand] = useState(base?.brand || ''),
    [pack, size] = useState(String(base?.pack || '')),
    [measure, select] = useState(original?.measure || (seed?.ml ? 'ml' : 'g'))
  const label = measure === 'ml' ? 'мл' : 'г'
  function save() {
    if (code && !gtin(code)) return toast('Проверьте цифры штрихкода')
    const checked = productSchema.safeParse({
      ...v,
      name,
      id: original?.id || crypto.randomUUID(),
      barcode: code || undefined,
      brand,
      measure,
      pack: pack ? decimal(pack) : undefined,
      source: base?.source,
    })
    if (!checked.success) return toast('Укажите название и известные значения с этикетки')
    if (send({ type: 'product', product: checked.data })) {
      if (original && !barcode) close()
      else chosen(asUnit(checked.data))
    }
  }
  return (
    <Sheet title={original || seed ? 'Исправить данные' : 'Свой продукт'} close={close}>
      <div className="stack">
        <label>
          Название продукта
          <input value={name} onChange={(e) => set(e.target.value)} />
        </label>
        <div className="grid2">
          <label>
            Бренд
            <input value={brand} onChange={(e) => setBrand(e.target.value)} />
          </label>
          <label>
            Штрихкод
            <input
              inputMode="numeric"
              readOnly={!!barcode}
              value={code}
              onChange={(e) => write(e.target.value.replace(/[ -]/g, ''))}
            />
          </label>
        </div>
        <div className="grid2">
          <label>
            Единицы
            <select
              value={measure}
              onChange={(e) => {
                select(e.target.value as 'ml' | 'g')
                size('')
              }}
            >
              <option value="g">Граммы</option>
              <option value="ml">Миллилитры</option>
            </select>
          </label>
          <label>
            Упаковка, {label}
            <input inputMode="decimal" value={pack} onChange={(e) => size(e.target.value)} />
          </label>
        </div>
        <b>По этикетке на 100 {label}</b>
        <Inputs v={v} onChange={change} />
        <small>Пропущенные значения останутся неизвестными. Изменения видны только вам.</small>
        <button className="primary" onClick={save}>
          Сохранить продукт
        </button>
      </div>
    </Sheet>
  )
}
