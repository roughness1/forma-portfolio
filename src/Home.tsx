import { Water, useToday } from './Water'
import { useEffect, useState } from 'react'
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Play,
  Dumbbell,
  Flame,
  Footprints,
  Utensils,
  ChevronDown,
  Weight,
  Plus,
} from 'lucide-react'
import { Counter, MacroArcs } from './motion'
import { dayStats } from './nutrition'
import { partialCount, setCount, completed, type Plan } from './model'
import { useDiary, send, moreHistory, toast } from './store'
import {
  dateLabel,
  exercises,
  sets,
  setStats,
  timeLabel,
  duration,
  Timer,
  useLibrary,
  groups,
  Sheet,
  Info,
  target,
  type Go,
} from './ui'
import { num, shift } from './Journal'
import { HeroArt } from './HeroArt'
export function Home({ go }: { go: Go }) {
  const { data } = useDiary(),
    { state: s, history } = data,
    { get } = useLibrary()
  const today = useToday(s.zone)
  const [selected, select] = useState(''),
    [chosenDate, setDate] = useState(''),
    date = chosenDate || today,
    [detail, show] = useState<Plan>()
  const w = s.session,
    p = s.programs.find((i) => i.id === (w?.program ?? s.active)),
    day = p?.days.find((d) => d.id === (selected || s.next[p.id])) || p?.days[0]
  const plans = w ? w.items.filter((i) => !i.retired).map((i) => i.plan) : (day?.plans ?? [])
  const a = data.activity.find((v) => v.day === date)
  const logs = history.filter((h) => h.date === date)
  const monday = shift(date, -((new Date(date + 'T12:00:00').getDay() + 6) % 7))
  const week = Array.from({ length: 7 }, (_, i) => shift(monday, i))
  const update = a ? 'Обновлено в ' + timeLabel(a.updated, s.zone) : ''
  const food = dayStats(s.meals, date)
  const weekSteps = Array.from(
    { length: 7 },
    (_, i) => data.activity.find((x) => x.day === shift(date, i - 6))?.steps,
  )
  const high = Math.max(1, ...weekSteps.map((x) => x ?? 0))
  const hasFood = s.meals.some((m) => m.day === date)
  const needsHistory = data.days.includes(date) && !logs.length
  useEffect(() => {
    if (needsHistory) void moreHistory(date).catch(() => toast('Не удалось загрузить историю'))
  }, [date, needsHistory])
  function start() {
    if (w || (day && send({ type: 'start', day: day.id, session: crypto.randomUUID() }))) go('workout')
  }
  return (
    <>
      <div className="row pageTitle">
        <h1>Дневник</h1>
        <span className="flex date">
          <CalendarDays />
          {new Date(today + 'T12:00:00').toLocaleDateString('ru', {
            weekday: 'short',
            day: 'numeric',
            month: 'long',
          })}
        </span>
      </div>
      <div className="dashboard">
        <section className="hero">
          <HeroArt />
          {p && day ? (
            <>
              <div className="heroText">
                <button className="plain programName" onClick={() => go('programs')}>
                  <span>{w?.programName || p.name}</span>
                  <ChevronRight />
                </button>
                <h2 key={day.id}>{w?.name || day.name}</h2>
                <span>
                  {w ? (
                    <>
                      <Timer s={w} /> · {setStats(setCount(w), partialCount(w))}
                    </>
                  ) : (
                    <>
                      {exercises(plans.length)} · {sets(plans.reduce((n, x) => n + x.count, 0))}
                    </>
                  )}
                </span>
              </div>
              <div className="heroBottom">
                <button className="primary big" onClick={start}>
                  <Play fill="currentColor" />
                  {w ? 'Продолжить тренировку' : 'Начать тренировку'}
                </button>
                {!w && p.days.length > 1 && (
                  <label className="dayChoice">
                    <span>Другой день</span>
                    <ChevronDown />
                    <select
                      aria-label="Другой день"
                      value={day.id}
                      onChange={(e) => select(e.target.value)}
                    >
                      {p.days.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                          {s.next[p.id] === d.id ? ' · по плану' : ''}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="heroText">
                <h3>Создайте программу</h3>
                <span>Выберите упражнения и распределите их по дням.</span>
              </div>
              <div className="heroBottom">
                <button className="primary big" onClick={() => go('programs')}>
                  <Dumbbell />К программам
                </button>
              </div>
            </>
          )}
        </section>
        <aside className="side">
          <section className="panel calendar">
            <div className="row">
              <h3>
                {new Date(date + 'T12:00:00')
                  .toLocaleDateString('ru', { month: 'long', year: 'numeric' })
                  .replace(' г.', '')}
              </h3>
              <div className="flex">
                <button
                  aria-label="Прошлая неделя"
                  className="icon"
                  onClick={() => setDate(shift(date, -7))}
                >
                  <ChevronLeft />
                </button>
                <button
                  disabled={shift(monday, 7) > today}
                  aria-label="Следующая неделя"
                  className="icon"
                  onClick={() => setDate(shift(date, 7) > today ? '' : shift(date, 7))}
                >
                  <ChevronRight />
                </button>
              </div>
            </div>
            <div className="week">
              {week.map((d, i) => (
                <button
                  key={d}
                  className={date === d ? 'selected' : d === today ? 'today' : ''}
                  disabled={d > today}
                  onClick={() => setDate(d)}
                >
                  <span>{['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'][i]}</span>
                  {Number(d.slice(8))}
                  {(history.some((h) => h.date === d) || data.days.includes(d)) && <i />}
                </button>
              ))}
            </div>
          </section>
          <section className="panel todayPanel">
            <div className="row">
              <h2>{date === today ? 'Сегодня' : dateLabel(date)}</h2>
              {date !== today && (
                <button className="link" onClick={() => setDate('')}>
                  Сегодня
                </button>
              )}
            </div>
            <button className="nutritionCard row" onClick={() => go('food', date)}>
              <span className="smallRing">
                <MacroArcs small value={food} />
                <Utensils />
              </span>
              <span className="grow">
                Питание
                {food.kcal != null ? (
                  <span className="metricNumber">
                    <Counter value={food.kcal} /> <small>ккал</small>
                  </span>
                ) : (
                  <small>{hasFood ? 'Калории неизвестны' : 'Добавить запись'}</small>
                )}
                {hasFood && (
                  <span className="miniMacros">
                    {(['p', 'f', 'c'] as const).map((key, i) => (
                      <span key={key}>
                        {'БЖУ'[i]} {food[key] == null ? '—' : <Counter value={food[key]} />}
                      </span>
                    ))}
                  </span>
                )}
                {food.incomplete && <small>Неполные данные</small>}
              </span>
              <ChevronRight />
            </button>
            <div className="todayGrid">
              <button className="stepsCard" onClick={() => go('profile')}>
                <span className="flex">
                  <Footprints />
                  Шаги
                </span>
                {a?.steps != null ? (
                  <>
                    <b className="metricNumber">
                      <Counter value={a.steps} />
                    </b>
                    <small>{update}</small>
                  </>
                ) : (
                  <small>Нет данных</small>
                )}
                {weekSteps.some((n) => n != null) ? (
                  <div className="stepBars" aria-label="Шаги за 7 дней">
                    {weekSteps.map((n, i) => (
                      <div
                        key={i}
                        style={{ height: n != null ? Math.max((n / high) * 100, 5) + '%' : '0' }}
                        title={String(n ?? '')}
                      />
                    ))}
                  </div>
                ) : (
                  <Footprints className="ghostSteps" />
                )}
              </button>
              <Water date={date} />
            </div>
            <div className="panel secondaryStats">
              <button className="metric line" onClick={() => go('profile')}>
                <i className="tile red">
                  <Flame />
                </i>
                <span>
                  Активность<small>{a?.kcal != null ? update : 'Apple Здоровье'}</small>
                </span>
                {a?.kcal != null ? (
                  <b>
                    <Counter value={a.kcal} /> ккал
                  </b>
                ) : (
                  <small>Нет данных</small>
                )}
                <ChevronRight />
              </button>
              <button
                className="metric line"
                onClick={() => (logs.length ? go('summary', logs[0].id) : go(w ? 'workout' : 'history'))}
              >
                <i className="tile">
                  <Dumbbell />
                </i>
                <span>
                  Тренировка
                  {logs.length > 0 && (
                    <small>
                      {logs.some((h) => setCount(h) > 0) &&
                        exercises(logs.reduce((n, h) => n + completed(h).length, 0)) + ' · '}
                      {setStats(
                        logs.reduce((n, h) => n + setCount(h), 0),
                        logs.reduce((n, h) => n + partialCount(h), 0),
                      )}
                    </small>
                  )}
                </span>
                {logs.length ? (
                  <b>
                    {duration(logs.reduce((n, h) => n + h.ms, 0))}
                    {logs.every((h) => h.kcal != null) && (
                      <small>≈{num(logs.reduce((n, h) => n + (h.kcal ?? 0), 0))} ккал</small>
                    )}
                  </b>
                ) : (
                  <small>{date === today && w ? 'В процессе' : 'Нет данных'}</small>
                )}
                <ChevronRight />
              </button>
            </div>
          </section>
          <button className="panel weight row" onClick={() => go('profile')}>
            <i className="tile">
              <Weight />
            </i>
            <span>
              Вес тела<small>{s.kg ? s.kg + ' кг' : 'Для оценки расхода калорий'}</small>
            </span>
            {s.kg ? <ChevronRight /> : <Plus />}
          </button>
        </aside>
        {p && (
          <section className="panel plans">
            <div className="row">
              <h2>{w ? 'Текущая тренировка' : 'План тренировки'}</h2>
              <button className="link" onClick={() => go(w ? 'workout' : 'programs')}>
                {w ? 'Открыть' : 'Изменить'}
                <ChevronRight />
              </button>
            </div>
            {plans.map((x, i) => (
              <button className="line planRow" key={i} onClick={() => show(x)}>
                <span className="ordinal">{i + 1}</span>
                <span>
                  {get(x.ex).name}
                  <small>{groups(get(x.ex))}</small>
                </span>
                <b>{target(x)}</b>
                <ChevronRight />
              </button>
            ))}
            {!plans.length && <p>Добавьте упражнения в программу или во время тренировки.</p>}
          </section>
        )}
      </div>
      {detail && (
        <Sheet title="План упражнения" close={() => show(undefined)}>
          <Info e={get(detail.ex)} plan={detail} />
        </Sheet>
      )}
    </>
  )
}
