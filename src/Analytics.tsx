import { useState } from 'react'
import { Trophy, Plus, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { useDiary, send, toast } from './store'
import { type History, type Measurement, type State, waterOn, performedVariants } from './model'
import { trainingStats, records, dateShift as shift } from './insights'
import { keys, dayStats, titles } from './nutrition'
import { useToday } from './Water'
import { type Go, dateLabel, duration, totalTime, Sheet, sideNames } from './ui'
import { useArchive } from './TrainingExtras'
import { Story } from './Story'
import { LocalPhotos } from './LocalPhotos'
import { Progress } from './WorkoutTools'

const months = (day: string, n: number) =>
  new Date(Date.UTC(+day.slice(0, 4), +day.slice(5, 7) - 1 + n, 1)).toISOString().slice(0, 10)
const monthLabel = (day: string) =>
  new Date(day + 'T12:00:00').toLocaleDateString('ru', { month: 'long', year: 'numeric' })
const num = (n?: number) => (n == null ? '—' : n.toLocaleString('ru', { maximumFractionDigits: 2 }))
const units = { kg: 'Вес', chest: 'Грудь', waist: 'Талия', arm: 'Бицепс', thigh: 'Бедро' }
type BodyMetric = keyof typeof units
const bodyKeys = Object.keys(units) as BodyMetric[]
type Point = { date: string; value?: number }
function Trend({ points, unit }: { points: Point[]; unit: string }) {
  const [picked, select] = useState<number>()
  const values = points.map((p) => p.value).filter((x) => x != null)
  if (!values.length) return <small>Пока нет записей</small>
  const min = Math.min(...values),
    max = Math.max(...values)
  const x = (i: number) => (points.length < 2 ? 160 : 12 + (296 * i) / (points.length - 1))
  const y = (n: number) => (max === min ? 60 : 108 - ((n - min) / (max - min)) * 94)
  const index =
    picked == null ? points.findLastIndex((p) => p.value != null) : Math.min(picked, points.length - 1)
  const current = points[index]
  return (
    <div className="trend">
      <div className="row">
        <strong>
          {num(current.value)} {unit}
        </strong>
        <small>{dateLabel(current.date, true)}</small>
      </div>
      <div className="spark">
        <svg viewBox="0 0 320 120" aria-hidden="true">
          {[14, 61, 108].map((v) => (
            <line key={v} x1={6} x2={314} y1={v} y2={v} stroke="var(--line)" strokeDasharray="4 4" />
          ))}
          <line x1={x(index)} x2={x(index)} y1={4} y2={116} stroke="var(--violet)" strokeOpacity=".4" />
          {points.map((p, i) => {
            const prev = points[i - 1]?.value
            return (
              p.value != null && (
                <g key={i}>
                  {prev != null && (
                    <line
                      x1={x(i - 1)}
                      y1={y(prev)}
                      x2={x(i)}
                      y2={y(p.value)}
                      stroke="var(--violet)"
                      strokeWidth="2.6"
                    />
                  )}
                  <circle
                    cx={x(i)}
                    cy={y(p.value)}
                    r={index === i ? 6 : points.length > 60 ? 1.5 : 3.5}
                    fill="var(--violet)"
                    stroke="var(--panel)"
                  />
                </g>
              )
            )
          })}
        </svg>
        <input
          type="range"
          aria-label="Дата на графике"
          min={0}
          max={points.length - 1}
          value={index}
          onChange={(e) => select(+e.target.value)}
        />
      </div>
      <div className="row">
        <small>{dateLabel(points[0].date)}</small>
        <small>
          от {num(min)} до {num(max)}
        </small>
        <small>{dateLabel(points.at(-1)!.date)}</small>
      </div>
    </div>
  )
}
function Measurements({ s, today }: { s: State; today: string }) {
  const rows = s.measurements ?? []
  const [draft, set] = useState<Measurement>(),
    [metric, pick] = useState<BodyMetric>('kg')
  const series = [...rows]
    .reverse()
    .filter((m) => m[metric] != null)
    .map((m) => ({ date: m.day, value: m[metric] }))
  const [original, edit] = useState('')
  function open(m?: Measurement) {
    edit(m?.day ?? '')
    set(m ?? { day: today })
  }
  return (
    <>
      <div className="panel stack">
        <div className="row">
          <h2>Мои замеры</h2>
          <button className="primary" onClick={() => open(rows.find((m) => m.day === today))}>
            <Plus />
            Замер
          </button>
        </div>
        <select
          aria-label="Показатель тела"
          value={metric}
          onChange={(e) => pick(e.target.value as BodyMetric)}
        >
          {bodyKeys.map((k) => (
            <option key={k} value={k}>
              {units[k]}
            </option>
          ))}
        </select>
        <Trend key={metric + rows.length} points={series} unit={metric === 'kg' ? 'кг' : 'см'} />
        {series.length > 1 && (
          <small>
            Изменение с первого замера · {num(series.at(-1)!.value! - series[0].value!)}{' '}
            {metric === 'kg' ? 'кг' : 'см'}
          </small>
        )}
        {rows.length > 0 && (
          <details>
            <summary>Все замеры · {rows.length}</summary>
            {rows.map((m) => (
              <button className="line" key={m.day} onClick={() => open(m)}>
                <span>
                  {dateLabel(m.day, true)}
                  <small>
                    {bodyKeys
                      .filter((k) => m[k] != null)
                      .map((k) => units[k] + ' ' + m[k])
                      .join(' · ')}
                  </small>
                </span>
                <ChevronRight />
              </button>
            ))}
          </details>
        )}
      </div>
      <LocalPhotos today={today} />
      {draft && (
        <Sheet title="Замеры тела" close={() => set(undefined)}>
          <div className="stack">
            <label>
              Дата замера
              <input
                type="date"
                max={today}
                value={draft.day}
                onChange={(e) => {
                  const day = e.target.value
                  const old = rows.find((m) => m.day === day)
                  edit(old?.day ?? '')
                  set(old ?? { ...draft, day })
                }}
              />
            </label>
            <div className="grid2">
              {bodyKeys.map((k) => (
                <label key={k}>
                  {units[k]}, {k === 'kg' ? 'кг' : 'см'}
                  <input
                    inputMode="decimal"
                    type="text"
                    defaultValue={draft[k] ?? ''}
                    key={draft.day + k}
                    onChange={(e) =>
                      set({
                        ...draft,
                        [k]: e.target.value ? Number(e.target.value.replace(',', '.')) : undefined,
                      })
                    }
                  />
                </label>
              ))}
            </div>
            <small>
              Последний по дате вес обновит профиль. Прошлые тренировки сохранят свою оценку калорий.
            </small>
            <button
              className="primary"
              onClick={() => {
                if (!draft.day || draft.day > today) return toast('Проверьте дату')
                if (send({ type: 'measurement', entry: draft })) set(undefined)
              }}
            >
              Сохранить замер
            </button>
            {original && (
              <button
                className="danger"
                onClick={() => {
                  if (
                    confirm('Удалить замер за этот день?') &&
                    send({ type: 'unmeasure', day: original })
                  )
                    set(undefined)
                }}
              >
                <Trash2 />
                Удалить замер
              </button>
            )}
          </div>
        </Sheet>
      )}
    </>
  )
}
function Calendar({ today, history, go }: { today: string; history: History[]; go: Go }) {
  const [chosen, set] = useState('')
  const selected = chosen || today
  const monday = shift(today, -((new Date(today).getUTCDay() + 6) % 7))
  const list = Array.from({ length: 105 }, (_, i) => shift(monday, i - 98))
  const counts = new Map<string, number>()
  for (const h of history) counts.set(h.date, (counts.get(h.date) ?? 0) + 1)
  return (
    <div className="panel stack">
      <div className="row">
        <h2>Ритм тренировок</h2>
        <small>15 недель</small>
      </div>
      <div className="heat">
        {list.map((day) => {
          const n = counts.get(day) || 0
          return (
            <button
              key={day}
              aria-label={dateLabel(day, true) + ' · ' + n}
              disabled={day > today}
              aria-pressed={selected === day}
              data-count={Math.min(3, n)}
              onClick={() => set(day)}
            />
          )
        })}
      </div>
      <div className="row">
        <small>{dateLabel(list[0])}</small>
        <small>Сверху вниз · пн — вс</small>
        <small>{dateLabel(today)}</small>
      </div>
      <small>
        {dateLabel(selected, true)} · тренировок {counts.get(selected) || 0}
      </small>
      {history
        .filter((h) => h.date === selected)
        .map((h) => (
          <button key={h.id} onClick={() => go('summary', h.id)}>
            {h.name} · {duration(h.ms)}
            <ChevronRight />
          </button>
        ))}
    </div>
  )
}
function total(list: History[]) {
  return list.reduce((n, h) => n + h.ms, 0)
}
function Week({ today, list }: { today: string; list: History[] }) {
  const start = shift(today, -((new Date(today).getUTCDay() + 6) % 7))
  const week = (date: string) => list.filter((h) => h.date >= date && h.date < shift(date, 7))
  return (
    <div className="panel stack">
      <h2>Неделя к неделе</h2>
      <div className="weekMetrics">
        <small>Период</small>
        <small>Занятия</small>
        <small>Время</small>
        <small>Кг</small>
        {[start, shift(start, -7)].map((s, i) => {
          const h = week(s),
            v = trainingStats(h)
          return (
            <div key={s}>
              <b>{i ? 'Прошлая' : 'Текущая'}</b>
              <span>{h.length}</span>
              <span>{h.length ? totalTime(total(h)) : '—'}</span>
              <span>{num(v.volume)}</span>
            </div>
          )
        })}
      </div>
      <small>
        Тоннаж — сумма введённого веса × повторы. Каждая сторона учитывается отдельно. Подходы на время и
        без веса не входят.
      </small>
    </div>
  )
}
function NutritionTrends({ s, dates }: { s: State; dates: string[] }) {
  const [key, pick] = useState<(typeof keys)[number]>('kcal')
  const series = dates.map((date) => ({ date, value: dayStats(s.meals, date)[key] }))
  const water = dates.map((date) => waterOn(s, date).reduce((n, r) => n + r.ml, 0))
  const complete = s.waterGoal ? water.filter((n) => n >= s.waterGoal!).length : 0
  return (
    <>
      <div className="panel stack">
        <h2>Питание</h2>
        <div className="metricSwitch">
          {keys.map((k) => (
            <button key={k} aria-pressed={key === k} onClick={() => pick(k)}>
              {k === 'kcal' ? 'Ккал' : titles[k]}
            </button>
          ))}
        </div>
        <Trend key={key} points={series} unit={key === 'kcal' ? 'ккал' : 'г'} />
        <small>Только известные значения. Пропущенные дни оставлены пустыми.</small>
      </div>
      <div className="panel stack">
        <h2>Вода</h2>
        {s.waterGoal ? (
          <>
            <strong>
              {complete} из {dates.length} дней · {Math.round((100 * complete) / dates.length)}%
            </strong>
            <progress value={complete} max={dates.length} />
            <small>По текущей цели {num(s.waterGoal)} мл, включая дни без записей.</small>
          </>
        ) : (
          <small>Задайте цель в профиле для расчёта регулярности.</small>
        )}
        <Trend points={dates.map((date, i) => ({ date, value: water[i] || undefined }))} unit="мл" />
      </div>
    </>
  )
}
export function Analytics({ go }: { go: Go }) {
  const { data } = useDiary(),
    s = data.state
  const today = useToday(s.zone)
  const [tab, set] = useState('Обзор'),
    [date, choose] = useState('')
  const month = date || months(today, 0),
    end = months(month, 1)
  const archive = useArchive(tab !== 'Тело')
  const list = data.history.filter((h) => h.date >= month && h.date < end)
  const summary = trainingStats(list)
  const dates: string[] = []
  for (let d = month; d < end && d <= today; d = shift(d, 1)) dates.push(d)
  const variants = new Map<string, ReturnType<typeof performedVariants>[number]>()
  if (tab === 'Рекорды')
    for (const h of data.history)
      for (const item of performedVariants(h)) {
        const key = JSON.stringify([item.plan.ex, item.plan.kind, item.exercise.equipment])
        if (!variants.has(key)) variants.set(key, item)
      }
  return (
    <div className="narrow stack">
      <h1>Аналитика</h1>
      <div className="metricSwitch">
        {['Обзор', 'Рекорды', 'Тело'].map((n) => (
          <button key={n} aria-pressed={tab === n} onClick={() => set(n)}>
            {n}
          </button>
        ))}
      </div>
      {archive.status}
      {tab === 'Тело' ? (
        <Measurements s={s} today={today} />
      ) : tab === 'Рекорды' ? (
        <>
          <div className="panel stack">
            <h2>Личные рекорды</h2>
            <small>Лучшие рабочие подходы за всё время. Разминка и дроп-сеты не участвуют.</small>
            {records(data.history).map((r, i) => (
              <div className="row" key={i}>
                <Trophy />
                <span className="grow">
                  {r.name}
                  <small>
                    {dateLabel(r.day, true)} {r.side && ' · ' + sideNames[r.side]}
                  </small>
                </span>
                <b>
                  {num(r.value)} {r.unit}
                </b>
              </div>
            ))}
            {!variants.size && <p>Пока нет записей</p>}
          </div>
          {!!variants.size && (
            <div className="panel stack">
              <h2>Графики упражнений</h2>
              {[...variants].map(([key, item]) => (
                <Progress
                  key={key}
                  item={item}
                  title={item.exercise.name}
                  target={
                    item.plan.kind === 'side'
                      ? 'По сторонам'
                      : item.plan.kind === 'time'
                        ? 'Время'
                        : 'Вместе'
                  }
                />
              ))}
            </div>
          )}
        </>
      ) : (
        <>
          <div className="panel stack analyticsHero">
            <div className="row">
              <button aria-label="Прошлый месяц" onClick={() => choose(months(month, -1))}>
                <ChevronLeft />
              </button>
              <b>{monthLabel(month)}</b>
              <button aria-label="Следующий месяц" disabled={end > today} onClick={() => choose(end)}>
                <ChevronRight />
              </button>
            </div>
            <div className="monthly">
              <div>
                <strong>{list.length}</strong>
                <small>Тренировок</small>
              </div>
              <div>
                <strong>{summary.sets}</strong>
                <small>Полных подходов</small>
              </div>
              <div>
                <strong>{list.length ? totalTime(total(list)) : '—'}</strong>
                <small>В зале</small>
              </div>
            </div>
            {archive.ready && <Story list={list} month={month.slice(0, 7)} />}
          </div>
          {month === months(today, 0) && <Week today={today} list={data.history} />}
          <Calendar key={month} today={dates.at(-1) ?? today} history={data.history} go={go} />
          <div className="panel stack">
            <h2>Основные мышцы</h2>
            <small>{monthLabel(month)} · количество подходов с участием мышцы, включая частичные</small>
            {!summary.muscles.length && <p>Нет тренировок за месяц</p>}
            {summary.muscles.map((m) => (
              <div key={m.name}>
                <div className="row">
                  <span>{m.name}</span>
                  <b>{m.n}</b>
                </div>
                <progress value={m.n} max={summary.muscles[0].n} />
              </div>
            ))}
          </div>
          <div className="row">
            <h2>{monthLabel(month)}</h2>
          </div>
          <NutritionTrends key={month} s={s} dates={dates} />
        </>
      )}
    </div>
  )
}
