import { useArchive } from './TrainingExtras'
import { monthsBefore, matches } from './insights'
import { useToday } from './Water'
import { useEffect, useState } from 'react'
import { ChartNoAxesCombined, TimerReset, SkipForward, Pencil } from 'lucide-react'
import {
  restTime,
  performedVariants,
  restRemaining,
  sideMark,
  setExercise,
  setPlan,
  sides,
  type Session,
  type Item,
  type Exercise,
  type Plan,
} from './model'
import { setLabels } from './model'
import { ProgressChart, type ProgressEntry } from './ProgressChart'
import { request, send, useDiary } from './store'
import { actual, dateLabel, Sheet, sideNames } from './ui'

export const complete = (item: Item) => item.marks.length > 0 && item.marks.every((m) => m.done)
export const available = (item: Item) => !item.skipped && !item.retired && item.marks.length > 0
export function nextSet(item: Item) {
  const set = item.marks.findIndex((m) => !m.done)
  if (set < 0) return
  const mark = item.marks[set]
  const plan = setPlan(item, mark)
  const side = plan.kind === 'side' ? sides.find((s) => !sideMark(mark, s).done) : undefined
  return { set, plan, side }
}
function clock(n: number) {
  return [Math.floor(n / 60), n % 60].map((x) => String(x).padStart(2, '0')).join(':')
}
export function WorkoutDock({
  session,
  activeEx,
  next,
  record,
  focus,
  more,
}: {
  session: Session
  activeEx?: string
  next?: ReturnType<typeof nextSet>
  record: () => void
  more: boolean
  focus: boolean
}) {
  const { data } = useDiary()
  const seconds = restTime(data.state, session.restingFor)
  const [now, tick] = useState(Date.now)
  const [duration, change] = useState<string>()
  const left = restRemaining(session, seconds, now)
  const ex = left ? session.restingFor : activeEx
  const personal = data.state.exercisePrefs?.find((x) => x.ex === ex && x.seconds)
  const displayed = left ? seconds : restTime(data.state, ex)
  useEffect(() => {
    const refresh = () => tick(Date.now())
    refresh()
    if (!session.restStarted || !restRemaining(session, seconds, Date.now())) return
    const handle = window.setInterval(() => {
      refresh()
      if (!restRemaining(session, seconds, Date.now())) clearInterval(handle)
    }, 500)
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('pageshow', refresh)
    return () => {
      window.clearInterval(handle)
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('pageshow', refresh)
    }
  }, [session.restStarted, seconds])
  const settings = (
    <button
      className="restSettings"
      aria-label="Изменить длительность отдыха"
      onClick={() => change(String(displayed))}
    >
      <TimerReset />
      {left ? (
        <span>
          Отдых <b role="timer">{clock(left)}</b>
        </span>
      ) : (
        <span>
          Отдых <b>{clock(displayed)}</b>
        </span>
      )}
      <Pencil />
    </button>
  )
  return (
    <div className={'workoutDock' + (left ? ' resting' : '')}>
      {settings}
      {left ? (
        <button className="primary big" onClick={() => send({ type: 'skipRest', session: session.id })}>
          <SkipForward />
          Пропустить
        </button>
      ) : (
        focus && (
          <button
            className="primary big"
            aria-label={next ? 'Записать подход' : undefined}
            onClick={record}
          >
            {next ? (
              <span>
                Записать подход
                <small>
                  № {next.set + 1}
                  {next.side ? ' · ' + sideNames[next.side] + ' сторона' : ''}
                </small>
              </span>
            ) : more ? (
              'Дальше'
            ) : (
              'К итогу'
            )}
          </button>
        )
      )}
      {duration !== undefined && (
        <Sheet title="Отдых между подходами" close={() => change(undefined)}>
          <div className="stack">
            <label>
              Длительность, сек
              <input inputMode="numeric" value={duration} onChange={(e) => change(e.target.value)} />
            </label>
            <div className="grid3">
              {[60, 90, 120].map((n) => (
                <button
                  key={n}
                  className={+duration === n ? 'selected' : ''}
                  onClick={() => change(String(n))}
                >
                  {n} сек
                </button>
              ))}
            </div>
            <small>
              От 1 до 3 600 секунд.{' '}
              {personal ? 'Для этого упражнения.' : 'Для упражнений без личной настройки.'} Текущий отдых
              пересчитаем с момента завершения подхода.
            </small>
            <button
              className="primary"
              disabled={!Number.isInteger(+duration) || +duration < 1 || +duration > 3600}
              onClick={() => {
                if (
                  send(
                    personal
                      ? { type: 'preference', pref: { ...personal, seconds: +duration } }
                      : { type: 'restDuration', session: session.id, seconds: +duration },
                  )
                )
                  change(undefined)
              }}
            >
              Сохранить
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
function ProgressRows({ plan, e }: { plan: Plan; e: Exercise }) {
  const [latest, show] = useState<ProgressEntry[]>()
  const [selectedPage, selectPage] = useState(0)
  const [period, range] = useState('recent')
  const { data } = useDiary()
  const archive = useArchive(period !== 'recent')
  const today = useToday(data.state.zone)
  const start = period === 'all' || period === 'recent' ? '' : monthsBefore(today, +period)
  const rows =
    period === 'recent'
      ? latest
      : data.history
          .filter((h) => h.date >= start)
          .flatMap((h) => {
            const item = performedVariants(h).find((i) => matches(i, plan, e.equipment))
            return item ? [{ date: h.date, marks: item.marks }] : []
          })
  const [error, fail] = useState(false)
  const [attempt, retry] = useState(0)
  useEffect(() => {
    let active = true
    const params = new URLSearchParams({ ex: plan.ex, kind: plan.kind, equipment: e.equipment })
    request<ProgressEntry[]>('progress?' + params)
      .then((v) => {
        if (active) show(v)
      })
      .catch(() => {
        if (active) fail(true)
      })
    return () => {
      active = false
    }
  }, [plan.ex, plan.kind, e.equipment, attempt])
  if (period === 'recent' && error)
    return (
      <button
        onClick={() => {
          fail(false)
          retry(attempt + 1)
        }}
      >
        Не удалось загрузить. Повторить
      </button>
    )
  if (!rows) return <small>Загрузка…</small>
  const page = Math.min(selectedPage, Math.max(0, Math.ceil(rows.length / 5) - 1))

  return (
    <>
      <select
        aria-label="Период прогресса"
        value={period}
        onChange={(ev) => {
          selectPage(0)
          range(ev.target.value)
        }}
      >
        <option value="recent">Последние три тренировки</option>
        <option value="1">За месяц</option>
        <option value="3">За три месяца</option>
        <option value="12">За год</option>
        <option value="all">За всё время</option>
      </select>
      {archive.status}
      {!rows.length ? (
        <p>Пока нет записей</p>
      ) : (
        <ProgressChart
          key={period + rows.length}
          page={page}
          go={selectPage}
          rows={rows}
          kind={plan.kind}
        />
      )}
      <div className="progressRows">
        {rows.slice(page * 5, page * 5 + 5).map(({ date, marks }, i) => (
          <div key={i}>
            <b>{dateLabel(date, true)}</b>
            {plan.kind === 'side' ? (
              sides.map((side) => {
                const values = marks
                  .map((m) => ({ ...sideMark(m, side), section: m.section }))
                  .filter((m) => m.done)
                return (
                  <p key={side}>
                    {sideNames[side]} ·{' '}
                    {values
                      .map(
                        (m) =>
                          (m.section ? setLabels[m.section] + ' · ' : '') +
                          actual(m, { ...plan, kind: 'reps' }),
                      )
                      .join(' / ') || '—'}
                  </p>
                )
              })
            ) : (
              <p>
                {marks
                  .map((m) => (m.section ? setLabels[m.section] + ' · ' : '') + actual(m, plan))
                  .join(' / ')}
              </p>
            )}
          </div>
        ))}
      </div>
    </>
  )
}
export function Progress({
  item,
  paired,
  title,
  target,
}: {
  item: Item
  paired?: Exercise
  title: string
  target: string
}) {
  const [selected, select] = useState<Plan['kind']>()
  const options = new Map<Plan['kind'], { e: Exercise; plan: Plan }>()
  options.set(item.plan.kind, { e: item.exercise, plan: item.plan })
  if (paired) {
    const kind = item.plan.kind === 'side' ? 'reps' : 'side'
    options.set(kind, { e: paired, plan: { ...item.plan, kind, ex: paired.id } })
  }
  for (const m of item.marks) {
    const plan = setPlan(item, m)
    options.set(plan.kind, { plan, e: setExercise(item, m) })
  }
  const picked = selected && options.get(selected)
  return (
    <>
      <h3 aria-label={title}>
        <button
          className="plain sessionProgress"
          aria-label="Прогресс"
          aria-haspopup="dialog"
          onClick={() => select(nextSet(item)?.plan.kind ?? item.plan.kind)}
        >
          <span>{title}</span>
          <small>{target}</small>
          <span className="flex">
            <ChartNoAxesCombined />
            Прогресс
          </span>
        </button>
      </h3>
      {picked && (
        <Sheet title="Прогресс" close={() => select(undefined)}>
          <div className="stack">
            {options.size > 1 && (
              <div className="grid2">
                {[...options.keys()].map((kind) => (
                  <button
                    key={kind}
                    aria-pressed={kind === selected}
                    className={kind === selected ? 'selected' : ''}
                    onClick={() => select(kind)}
                  >
                    {kind === 'side' ? 'По сторонам' : 'Вместе'}
                  </button>
                ))}
              </div>
            )}
            <div>
              <h3>{picked.e.name}</h3>
            </div>
            <ProgressRows key={selected} {...picked} />
          </div>
        </Sheet>
      )}
    </>
  )
}
