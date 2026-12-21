import { PhotoFood } from './PhotoFood'
import { FoodGoals, SaveBundle, Bundles, CopyYesterday } from './FoodTools'
import { Star } from 'lucide-react'
import { useState, useEffect } from 'react'
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  Trash2,
  Pencil,
  Search,
  ShoppingBag,
  Utensils,
  Check,
} from 'lucide-react'
import {
  type Meal,
  type Product,
  type Unit,
  type Portion,
  type Line,
  keys,
  titles,
  calculate,
  mealStats,
  dayStats,
  energy,
  sum,
} from './nutrition'
import { foods } from './foods'
import { useDiary, send, toast } from './store'
import { Sheet, dateLabel } from './ui'
import { shift } from './Journal'
import { useToday } from './Water'
import { norm } from './catalog'
import fallbackMenu from '../data/demo-menu.json'
type Group = { id: string; name: string; categories: string[]; combo: boolean; sizes: Unit[] }
import { asUnit } from './barcode'
import { Scanner } from './Scanner'
import { ScanBarcode } from 'lucide-react'
import { Values, Inputs, decimal, fmt, calories, Attribution, ProductForm } from './Product'
import { colors, Counter, MacroArcs } from './motion'
function Ring({ v, empty }: { v: ReturnType<typeof dayStats>; empty: boolean }) {
  const parts = energy(v),
    total = parts.reduce((a, b) => a + b, 0)
  return (
    <div className="ringWrap">
      <div className="ring">
        <MacroArcs value={v} />
        <div>
          <strong>{!empty && v.kcal == null ? '—' : <Counter value={v.kcal ?? 0} />}</strong>
          <small>ккал за день</small>
        </div>
      </div>
      <div className="legend">
        {(['p', 'f', 'c'] as const).map((k, i) => (
          <div key={k}>
            <small>
              <i style={{ background: colors[i] }} />
              {titles[k]}
            </small>
            <b>
              {v[k] == null ? (
                '—'
              ) : (
                <>
                  <Counter value={v[k]} fractional /> г
                </>
              )}
            </b>
          </div>
        ))}
      </div>
      {v.incomplete && <small>По записям с БЖУ · Неполные данные</small>}
      {!total && (
        <small>
          {empty
            ? 'За этот день пока нет записей'
            : parts.every((_, i) => v[keys[i + 1]] == null)
              ? 'Нет данных БЖУ для диаграммы'
              : 'Нет известной энергии из БЖУ'}
        </small>
      )}
    </div>
  )
}
function Find({ query, set }: { query: string; set: (v: string) => void }) {
  return (
    <label className="search">
      <Search />
      <input placeholder="Поиск по названию" value={query} onChange={(e) => set(e.target.value)} />
    </label>
  )
}
function Products({ close, choose }: { close: () => void; choose: (x: Unit) => void }) {
  const {
      data: { state: s },
    } = useDiary(),
    [q, set] = useState(''),
    [form, open] = useState<Product | null>()
  const personal = s.products || []
  const all: Unit[] = [...personal.map(asUnit), ...foods]
  const recent = [
    ...new Set(
      [...s.meals]
        .reverse()
        .flatMap((m) => m.items?.filter((x) => x.kind === 'product').map((x) => x.unit.id) || []),
    ),
  ].slice(0, 6)
  const favourites = s.favourites ?? []
  const rows = all.filter((x) => norm(x.name).includes(norm(q)))
  return (
    <Sheet title="Продукты" close={close}>
      <div className="stack">
        <Find query={q} set={set} />
        <button onClick={() => open(null)}>
          <Plus />
          Свой продукт
        </button>
        {!q && favourites.length > 0 && (
          <div>
            <b>Избранное</b>
            <div className="chips">
              {favourites.map((id) => {
                const x = all.find((f) => f.id === id)
                return (
                  x && (
                    <button key={id} onClick={() => choose(x)}>
                      {x.name}
                    </button>
                  )
                )
              })}
            </div>
          </div>
        )}
        {!q && recent.length > 0 && (
          <div>
            <b>Недавние</b>
            <div className="chips">
              {recent.map((id) => {
                const x = all.find((p) => p.id === id)
                return (
                  x && (
                    <button key={id} onClick={() => choose(x)}>
                      {x.name}
                    </button>
                  )
                )
              })}
            </div>
          </div>
        )}
        <small>КБЖУ на 100 г или 100 мл · Справочные значения приблизительны</small>
      </div>
      {rows.map((x) => {
        const mine = personal.find((p) => p.id === x.id)
        return (
          <div key={x.id}>
            <div className="line">
              <button className="plain grow" onClick={() => choose(x)}>
                <span>
                  {x.name}
                  {mine ? ' · Свой' : ''}
                  <Values v={x} />
                  {x.ml && <small>На 100 мл</small>}
                </span>
              </button>
              <button
                className="icon star"
                aria-label={'Избранное · ' + x.name}
                aria-pressed={favourites.includes(x.id)}
                onClick={() => send({ type: 'favourite', id: x.id, on: !favourites.includes(x.id) })}
              >
                <Star />
              </button>
              {mine && (
                <button className="icon" aria-label="Править продукт" onClick={() => open(mine)}>
                  <Pencil />
                </button>
              )}
            </div>
            <Attribution unit={x} />
          </div>
        )
      })}
      {!rows.length && <p>Продукт не найден</p>}
      {form !== undefined && (
        <ProductForm close={() => open(undefined)} chosen={choose} original={form || undefined} />
      )}
    </Sheet>
  )
}
function PortionControls({
  line,
  set,
  product = false,
  combo = false,
}: {
  line: Portion
  set: (x: Portion) => void
  product?: boolean
  combo?: boolean
}) {
  const { unit, quantity } = line
  const weight = line.volume ?? line.weight
  const [grams, write] = useState(String(weight ?? '')),
    [count, qty] = useState(weight == null ? String(quantity) : '')
  useEffect(() => {
    if ((grams === '' ? undefined : decimal(grams)) !== weight) write(String(weight ?? ''))
    if (weight == null && decimal(count) !== quantity) qty(String(quantity))
  }, [weight, quantity])
  function choose(input: string) {
    qty(input)
    write('')
    set({ ...line, quantity: decimal(input), weight: undefined })
  }
  return (
    <>
      {!product && (
        <div className="row">
          <label>
            Порции
            <input inputMode="decimal" value={count} onChange={(e) => choose(e.target.value)} />
          </label>
          <div className="flex">
            {[0.5, 1, 2].map((n) => (
              <button
                key={n}
                className={weight == null && quantity === n ? 'selected' : ''}
                onClick={() => choose(String(n))}
              >
                {n === 0.5 ? '½' : n}
              </button>
            ))}
          </div>
        </div>
      )}
      {(!!unit.grams || (!!unit.ml && product)) && !combo && (
        <label>
          {unit.ml ? 'Объём, мл' : product ? 'Вес, г' : 'Фактический вес, г'}
          <input
            inputMode="decimal"
            placeholder={fmt((unit.grams ?? unit.ml!) * quantity, '')}
            value={grams}
            onChange={(e) => {
              const x = e.target.value
              write(x)
              qty(x ? '' : '1')
              set({ ...line, [unit.ml ? 'volume' : 'weight']: x ? decimal(x) : undefined, quantity: 1 })
            }}
          />
        </label>
      )}
    </>
  )
}
function Dish({
  group,
  close,
  choose,
}: {
  group: Group
  close: () => void
  choose: (line: Line) => void
}) {
  const [line, set] = useState<Line>({ unit: group.sizes[0], quantity: 1, kind: 'menu' }),
    [manual, edit] = useState(false),
    [component, pick] = useState(false)
  const unit = line.unit,
    parts = line.parts || []
  const result = calculate(line)
  const changePart = (i: number, x?: Portion) =>
    set({ ...line, parts: x ? parts.map((p, j) => (j === i ? x : p)) : parts.filter((_, j) => j !== i) })
  return (
    <Sheet title={group.name} close={close}>
      <div className="stack">
        {group.sizes.length > 1 && (
          <div className="chips">
            {group.sizes.map((x) => (
              <button
                key={x.id}
                className={unit.id === x.id ? 'selected' : ''}
                onClick={() => {
                  set({ ...line, unit: x, weight: undefined })
                  edit(false)
                }}
              >
                {x.size}
              </button>
            ))}
          </div>
        )}
        <div>
          <b>{unit.name}</b>
          <small>
            {unit.grams ? unit.grams + ' г' : unit.ml ? unit.ml + ' мл' : unit.size} · за порцию
          </small>
          <Values v={unit} />
        </div>
        {group.combo && (
          <div className="stack">
            <b>Фактический состав одной порции</b>
            <small>
              Добавьте все составляющие, включая основное блюдо, гарнир, напиток и соус. Суммируются
              только выбранные позиции.
            </small>
            {parts.map((p, i) => (
              <div className="row" key={i}>
                <span>
                  {p.unit.name} × {p.weight ? p.weight + ' г' : p.quantity}
                  <Values v={calculate(p)} />
                </span>
                <button aria-label="Убрать из комбо" onClick={() => changePart(i)}>
                  <Trash2 />
                </button>
              </div>
            ))}
            <button onClick={() => pick(true)}>
              <Plus />
              Добавить в комбо
            </button>
          </div>
        )}
        {!parts.length && (
          <>
            <button onClick={() => edit(!manual)}>{manual ? 'Свернуть' : 'Указать КБЖУ вручную'}</button>
            {manual && <Inputs v={unit} onChange={(v) => set({ ...line, unit: { ...unit, ...v } })} />}
          </>
        )}
        <PortionControls
          key={unit.id}
          line={line}
          combo={group.combo}
          set={(x) => set({ ...line, ...x })}
        />
        <div>
          <b>Всего · {calories(result)}</b>
          <Values v={result} />
        </div>
        <button
          className="primary"
          disabled={!(line.quantity > 0) || (line.weight != null && !(line.weight > 0))}
          onClick={() => choose(line)}
        >
          Добавить позицию
        </button>
      </div>
      {component && (
        <Restaurant
          part
          close={() => pick(false)}
          choose={(x) => {
            set({ ...line, parts: [...parts, { quantity: x.quantity, weight: x.weight, unit: x.unit }] })
            pick(false)
          }}
        />
      )}
    </Sheet>
  )
}
function Restaurant({
  close,
  choose,
  part = false,
}: {
  close: () => void
  choose: (line: Line) => void
  part?: boolean
}) {
  const [cat, filter] = useState(''),
    [q, set] = useState(''),
    [dish, open] = useState<Group>()
  const demo = fallbackMenu.city === 'Демо'
  const [menu, updateMenu] = useState(fallbackMenu)
  useEffect(() => {
    if (demo) return
    let active = true
    fetch('/api/menu', { credentials: 'omit' })
      .then((r) => (r.ok ? r.json() : null))
      .then((m) => {
        if (
          active &&
          m?.city === fallbackMenu.city &&
          m?.updated > fallbackMenu.updated &&
          m.groups?.length
        )
          updateMenu(m)
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  const groups: Group[] = menu.groups
  const offers = groups.filter((g) => !g.id.startsWith('ref-')).flatMap((g) => g.sizes)
  const withCalories = offers.filter((o) => o.kcal != null).length,
    withAll = offers.filter((o) => keys.every((k) => o[k] != null)).length
  const list = groups.filter(
    (g) =>
      (!part || !g.combo) &&
      (!cat || g.categories.includes(cat)) &&
      [g.name, ...g.sizes.map((s) => s.name)].some((n) => norm(n).includes(norm(q))),
  )
  return (
    <Sheet
      title={part ? 'Состав комбо' : demo ? 'Демонстрационное меню' : 'Вкусно — и точка'}
      close={close}
    >
      <div className="stack">
        {demo ? (
          <small>Блюда и КБЖУ вымышлены. Здесь можно попробовать разные порции и собрать комбо.</small>
        ) : (
          <>
            <small>
              {menu.city} · Обновлено{' '}
              {new Date(menu.updated).toLocaleDateString('ru-RU', { timeZone: 'Europe/Moscow' })} ·{' '}
              <a href={menu.source} target="_blank" rel="noreferrer">
                Источник
              </a>
            </small>
            <details>
              <summary>Охват меню и КБЖУ</summary>
              <small>
                На сайте {menu.productCount} карточек и {menu.offerCount} уникальных вариантов с
                размерами. Калории указаны для {withCalories} вариантов, полное КБЖУ — для {withAll}. В
                конкретном ресторане ассортимент может отличаться.{' '}
                {menu.coverage.onlyInSitemap.length > 0 && (
                  <>
                    В каталоге города отсутствуют страницы из карты сайта (
                    {menu.coverage.onlyInSitemap.join(', ')}).{' '}
                  </>
                )}{' '}
                Завтраки из{' '}
                <a href={menu.breakfastSource} target="_blank" rel="noreferrer">
                  таблицы сети
                </a>{' '}
                даны для справки, наличие в городе не подтверждено. Пустые значения можно заполнить
                вручную за порцию. Состав комбо выберите по чеку.
              </small>
            </details>
          </>
        )}
        <Find query={q} set={set} />
        <select aria-label="Раздел меню" value={cat} onChange={(e) => filter(e.target.value)}>
          <option value="">Все разделы</option>
          {[...new Set([...menu.categories, ...groups.flatMap((g) => g.categories)])].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </select>
      </div>
      {list.map((g) => (
        <button className="line" key={g.id} onClick={() => open(g)}>
          <span>
            {g.name}
            <small>
              {g.combo ? 'Выберите состав · ' : ''}
              {g.sizes.map((s) => s.size).join(' / ')}
            </small>
            {!g.combo && g.sizes.length === 1 && <Values v={g.sizes[0]} />}
          </span>
          <ChevronRight />
        </button>
      ))}
      {!list.length && <p>В этом разделе совпадений нет</p>}
      {dish && <Dish group={dish} close={() => open(undefined)} choose={choose} />}
    </Sheet>
  )
}
function MealEditor({
  day,
  existing,
  close,
}: {
  day: string
  existing?: Meal
  close: (date?: string) => void
}) {
  const {
    data: { state: s },
  } = useDiary()
  const [m, change] = useState<Meal>(
    existing || { id: crypto.randomUUID(), day, note: '', total: false },
  )
  const [mode, setMode] = useState<'manual' | 'items'>(existing?.items ? 'items' : 'manual')
  const [pick, show] = useState<'food' | 'menu' | 'scan' | 'label' | 'dish'>()
  const today = useToday(s.zone)
  const items = m.items || []
  const set = (v: Partial<Meal>) => change({ ...m, ...v })
  function append(x: Line | Line[], next = false) {
    const incoming = Array.isArray(x) ? x : [x]
    if (items.length + incoming.length > 100) return toast('Максимум 100 позиций')
    if (
      mode === 'manual' &&
      keys.some((k) => m[k] != null) &&
      !confirm('Заменить ручной ввод расчётом из продуктов?')
    )
      return
    set({
      items: [...items, ...incoming],
      total: false,
      kcal: undefined,
      p: undefined,
      f: undefined,
      c: undefined,
    })
    setMode('items')
    if (!next) show(undefined)
  }
  function save() {
    if (!m.day || m.day > today) return toast('Выберите сегодня или прошедшую дату')
    if (mode === 'manual' && m.kcal == null) return toast('Укажите калории')
    if (
      mode === 'items' &&
      (!items.length ||
        items.some(
          (x) => (x.kind === 'product' || x.weight != null) && !((x.volume ?? x.weight ?? 0) > 0),
        ))
    )
      return toast('Добавьте продукты и укажите вес')
    if (
      m.total &&
      s.meals.some((x) => x.total && x.day === m.day && x.id !== m.id) &&
      !confirm('Заменить прежний итог за дату?')
    )
      return
    if (send({ type: 'meal', meal: mode === 'manual' ? { ...m, items: undefined } : m })) close(m.day)
  }
  return (
    <Sheet title={existing ? 'Изменить запись' : 'Добавить приём пищи'} close={() => close()}>
      <div className="stack">
        <div className="grid2">
          <button onClick={() => show('food')}>
            <Utensils />
            Продукты
          </button>
          <button className="gods" onClick={() => show('menu')}>
            <ShoppingBag />
            Пища богов
          </button>
        </div>
        <button className="scanAction" onClick={() => show('scan')}>
          <ScanBarcode />
          Сканировать штрихкод
        </button>
        <div className="grid2">
          <button onClick={() => show('label')}>Фото этикетки</button>
          <button onClick={() => show('dish')}>Фото блюда</button>
        </div>
        <Bundles choose={append} />
        {mode === 'items' ? (
          <>
            {items.map((x, i) => (
              <div key={i + ':' + x.unit.id} className="box stack">
                <div className="row">
                  <b>{x.unit.name}</b>
                  <button
                    aria-label="Удалить позицию"
                    className="icon danger"
                    onClick={() => set({ items: items.filter((_, k) => k !== i) })}
                  >
                    <Trash2 />
                  </button>
                </div>
                {x.parts?.map((t, k) => (
                  <small key={k}>
                    {t.unit.name} · {t.weight ? t.weight + ' г' : t.quantity + ' порц.'}
                    <Values v={calculate(t)} />
                  </small>
                ))}
                <PortionControls
                  line={x}
                  set={(line) => set({ items: items.map((v, k) => (i === k ? { ...v, ...line } : v)) })}
                  product={x.kind === 'product'}
                  combo={!!x.parts?.length}
                />
                {x.kind === 'menu' && !x.parts?.length && (
                  <details>
                    <summary>Изменить КБЖУ за порцию</summary>
                    <Inputs
                      v={x.unit}
                      onChange={(v) =>
                        set({
                          items: items.map((item, k) =>
                            k === i ? { ...item, unit: { ...item.unit, ...v } } : item,
                          ),
                        })
                      }
                    />
                  </details>
                )}
                <Values v={calculate(x)} />
                <Attribution unit={x.unit} />
              </div>
            ))}
            <div>
              <b>За приём пищи</b>
              <Values v={sum(items.map(calculate))} />
            </div>
            <SaveBundle meal={m} />
            {!items.length && <button onClick={() => setMode('manual')}>Быстрый ввод</button>}
          </>
        ) : (
          <>
            <div className="grid2">
              {['Приём пищи', 'Итог дня'].map((t, i) => (
                <button
                  key={i}
                  className={m.total === !!i ? 'selected' : ''}
                  onClick={() => set({ total: !!i })}
                >
                  {t}
                </button>
              ))}
            </div>
            {m.total && <small>Итог заменяет сумму за дату. Приёмы пищи сохраняются отдельно.</small>}
            <b>Быстрый ввод</b>
            <Inputs v={m} onChange={set} />
            <small>Можно указать только калории. Неизвестные значения оставьте пустыми.</small>
          </>
        )}
        <label>
          Дата
          <input type="date" max={today} value={m.day} onChange={(e) => set({ day: e.target.value })} />
        </label>
        <label>
          Заметка
          <input
            placeholder="Необязательно"
            value={m.note}
            onChange={(e) => set({ note: e.target.value })}
          />
        </label>
        <button className="primary" onClick={save}>
          <Check />
          Сохранить
        </button>
        {existing && (
          <button
            className="danger"
            onClick={() => {
              if (confirm('Удалить запись?') && send({ type: 'deleteMeal', id: m.id })) close()
            }}
          >
            <Trash2 />
            Удалить запись
          </button>
        )}
      </div>
      {(pick === 'label' || pick === 'dish') && (
        <PhotoFood mode={pick} close={() => show(undefined)} choose={append} />
      )}
      {pick === 'scan' && <Scanner close={() => show(undefined)} append={append} />}
      {pick === 'food' && (
        <Products
          close={() => show(undefined)}
          choose={(unit) =>
            append({
              unit,
              quantity: 1,
              ...(unit.ml ? { volume: 100 } : { weight: 100 }),
              kind: 'product',
            })
          }
        />
      )}
      {pick === 'menu' && <Restaurant close={() => show(undefined)} choose={append} />}
    </Sheet>
  )
}
export function Food({ day }: { day: string }) {
  const {
      data: { state: s },
    } = useDiary(),
    today = useToday(s.zone)
  const [chosen, set] = useState(day),
    date = chosen && chosen <= today ? chosen : today
  const [editing, edit] = useState<Meal | null>()
  const rows = s.meals.filter((m) => m.day === date).sort((a, b) => Number(b.total) - Number(a.total))
  const total = rows.some((m) => m.total)
  return (
    <div className="narrow stack">
      <h1>Питание</h1>
      <div className="row">
        <button aria-label="Предыдущий день" onClick={() => set(shift(date, -1))}>
          <ChevronLeft />
        </button>
        <input
          type="date"
          max={today}
          value={date}
          aria-label="Дата"
          onChange={(e) => set(e.target.value)}
        />
        <button disabled={date >= today} aria-label="Следующий день" onClick={() => set(shift(date, 1))}>
          <ChevronRight />
        </button>
      </div>
      <div className="panel stack foodSummary">
        <div className="row">
          <h2>{date === today ? 'Сегодня' : dateLabel(date)}</h2>
          {date !== today && (
            <button className="link" onClick={() => set('')}>
              Сегодня
            </button>
          )}
        </div>
        <Ring v={dayStats(s.meals, date)} empty={!rows.length} />
        {total && (
          <small>В расчёте только итог дня. Удалите его, чтобы снова суммировать приёмы пищи.</small>
        )}
        <button className="primary big" onClick={() => edit(null)}>
          <Plus />
          Добавить приём пищи
        </button>
      </div>
      <div className="panel stack mealTools">
        <FoodGoals day={date} />
        <CopyYesterday day={date} />
      </div>
      {s.meals
        .filter((m) => m.day > today)
        .map((m) => (
          <button key={m.id} onClick={() => edit(m)}>
            Будущая запись · {m.day} · перенести или удалить
          </button>
        ))}
      {rows.length > 0 && <h2>Приёмы пищи</h2>}
      {rows.map((m) => (
        <div key={m.id} className="panel row">
          <span>
            <b>
              {m.total
                ? 'Итог дня'
                : m.note || m.items?.map((x) => x.unit.name).join(', ') || 'Приём пищи'}
            </b>
            <Values v={mealStats(m)} />
            {m.total && m.note && <small>{m.note}</small>}
            {total && !m.total && <small>Не входит в итог</small>}
          </span>
          <button aria-label="Изменить" className="icon" onClick={() => edit(m)}>
            <Pencil />
          </button>
        </div>
      ))}
      {editing !== undefined && (
        <MealEditor
          existing={editing || undefined}
          day={date}
          close={(d) => {
            if (d) set(d)
            edit(undefined)
          }}
        />
      )}
    </div>
  )
}
