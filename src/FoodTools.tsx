import { useState } from 'react'
import { Copy, Target, BookmarkPlus, Trash2 } from 'lucide-react'
import { useDiary, send, toast } from './store'
import { type Meal, keys, titles, dayStats, mealStats, type Nutrition, type Line } from './nutrition'
import { Values, Inputs, fmt } from './Product'
import { Sheet, dateLabel } from './ui'
import { dateShift } from './insights'

export function FoodGoals({ day }: { day: string }) {
  const {
      data: { state: s },
    } = useDiary(),
    [edit, set] = useState<Nutrition>()
  const v = dayStats(s.meals, day),
    empty = !s.meals.some((m) => m.day === day)
  const goals = s.goals ?? {}
  const selected = keys.filter((k) => goals[k] != null)
  return (
    <>
      <button className="link" onClick={() => set(goals)}>
        <Target />
        {selected.length ? 'Изменить цели' : 'Задать цели КБЖУ'}
      </button>
      {!!selected.length && (
        <div className="goalTable">
          {selected.map((k) => {
            const n = empty ? 0 : v[k],
              goal = goals[k]!,
              unit = k === 'kcal' ? ' ккал' : ' г'
            const left = n == null ? undefined : goal - n
            return (
              <div key={k}>
                <div className="row">
                  <small>
                    {titles[k]} · {fmt(goal, unit)}
                  </small>
                  <b>
                    {left == null
                      ? 'Нет данных'
                      : (left < 0 ? 'Сверх цели ' : 'Осталось ') + fmt(Math.abs(left), unit)}
                  </b>
                </div>
                {n != null && <progress max={goal} value={Math.min(n, goal)} />}
              </div>
            )
          })}
          {v.incomplete && <small>Остаток ориентировочный, учтены только известные значения.</small>}
        </div>
      )}
      {edit && (
        <Sheet title="Цели на день" close={() => set(undefined)}>
          <div className="stack">
            <Inputs v={edit} onChange={(patch) => set({ ...edit, ...patch })} />
            <small>Заполните нужные поля. Чтобы убрать цель, очистите значение.</small>
            <button
              className="primary"
              onClick={() => {
                if (send({ type: 'goals', goals: edit })) set(undefined)
              }}
            >
              Сохранить цели
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
export function CopyYesterday({ day }: { day: string }) {
  const {
    data: { state: s },
  } = useDiary()
  const source = dateShift(day, -1),
    rows = s.meals.filter((m) => m.day === source)
  const [ids, pick] = useState<string[]>()
  if (!rows.length) return null
  const total = s.meals.some((m) => m.day === day && m.total)
  function copy() {
    const selected = rows.filter((m) => ids?.includes(m.id))
    if (selected.some((m) => m.total) && total && !confirm('Заменить итог выбранного дня?')) return
    let count = 0
    for (const meal of selected) {
      if (!send({ type: 'meal', meal: { ...meal, id: crypto.randomUUID(), day } })) break
      count++
    }
    pick(undefined)
    toast('Добавлено записей · ' + count + ' из ' + selected.length)
  }
  return (
    <>
      <button onClick={() => pick(rows.filter((m) => !m.total || rows.length === 1).map((m) => m.id))}>
        <Copy />
        Скопировать за {dateLabel(source)}
      </button>
      {ids && (
        <Sheet title="Копирование рациона" close={() => pick(undefined)}>
          <div className="stack">
            <p>
              Из {dateLabel(source)} в {dateLabel(day)}. Существующие приёмы пищи сохранятся.
            </p>
            {rows.map((m) => (
              <label key={m.id} className="checkLine">
                <input
                  type="checkbox"
                  checked={ids.includes(m.id)}
                  onChange={(e) =>
                    pick(e.target.checked ? [...ids, m.id] : ids.filter((k) => k !== m.id))
                  }
                />
                <span>
                  {m.total
                    ? 'Итог дня'
                    : m.note || m.items?.map((i) => i.unit.name).join(', ') || 'Приём пищи'}
                  <Values v={mealStats(m)} />
                </span>
              </label>
            ))}
            {(total || rows.some((m) => m.total && ids.includes(m.id))) && (
              <small>При наличии итога дня в расчёт попадёт только итог.</small>
            )}
            <button disabled={!ids.length} className="primary" onClick={copy}>
              Скопировать выбранное
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
export function SaveBundle({ meal }: { meal: Meal }) {
  const [name, set] = useState<string>()
  if (!meal.items?.length) return null
  return (
    <>
      <button onClick={() => set(meal.note.slice(0, 100))}>
        <BookmarkPlus />
        Сохранить как набор
      </button>
      {name != null && (
        <Sheet title="Новый набор" close={() => set(undefined)}>
          <div className="stack">
            <label>
              Название набора
              <input
                value={name}
                onChange={(e) => set(e.target.value)}
                maxLength={100}
                placeholder="Мой завтрак"
              />
            </label>
            <Values v={mealStats(meal)} />
            <small>Сохраним продукты и порции. Запись текущего приёма пищи подтвердите отдельно.</small>
            <button
              className="primary"
              disabled={!name.trim()}
              onClick={() => {
                if (meal.items?.some((x) => x.kind === 'product' && !(x.weight || x.volume)))
                  return toast('Укажите порции')
                if (
                  send({ type: 'bundle', bundle: { id: crypto.randomUUID(), name: name.trim(), meal } })
                ) {
                  set(undefined)
                  toast('Набор сохранён')
                }
              }}
            >
              Сохранить набор
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
export function Bundles({ choose }: { choose: (items: Line[]) => void }) {
  const {
    data: { state },
  } = useDiary()
  if (!state.bundles?.length) return null
  return (
    <details>
      <summary>Мои наборы · {state.bundles.length}</summary>
      {state.bundles.map((b) => (
        <div key={b.id} className="row">
          <button className="line grow" onClick={() => choose(structuredClone(b.meal.items!))}>
            <span>
              {b.name}
              <Values v={mealStats(b.meal)} />
            </span>
          </button>
          <button
            className="danger icon"
            aria-label={'Удалить набор ' + b.name}
            onClick={() => {
              if (confirm('Удалить набор? Записи в дневнике останутся.'))
                send({ type: 'unbundle', id: b.id })
            }}
          >
            <Trash2 />
          </button>
        </div>
      ))}
    </details>
  )
}
