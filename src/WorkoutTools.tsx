import { useEffect, useState } from 'react'
import { ChartNoAxesCombined, TimerReset, SkipForward, Pencil } from 'lucide-react'
import {
  defaultRest,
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
  next,
  record,
  focus,
  more,
}: {
  session: Session
  next?: ReturnType<typeof nextSet>
  record: () => void
  more: boolean
  focus: boolean
}) {
  const { data } = useDiary()
  const seconds = data.state.restSeconds ?? defaultRest
  const [now, tick] = useState(Date.now)
  const [duration, change] = useState<string>()
  const left = restRemaining(session, seconds, now)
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
      onClick={() => change(String(seconds))}
    >
      <TimerReset />
      {left ? (
        <span>
          Отдых <b role="timer">{clock(left)}</b>
        </span>
      ) : (
        <span>
          Отдых <b>{clock(seconds)}</b>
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
              От 1 до 3 600 секунд. Сохраним для следующих тренировок. Текущий отдых пересчитаем с
              момента завершения подхода.
            </small>
            <button
              className="primary"
              disabled={!Number.isInteger(+duration) || +duration < 1 || +duration > 3600}
              onClick={() => {
                if (send({ type: 'restDuration', session: session.id, seconds: +duration }))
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
  const [rows, show] = useState<ProgressEntry[]>()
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
  if (error)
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
  if (!rows.length) return <p>Пока нет записей</p>
  return (
    <>
      <ProgressChart rows={rows} kind={plan.kind} />
      <div className="progressRows">
        {rows.map(({ date, marks }, i) => (
          <div key={i}>
            <b>{dateLabel(date, true)}</b>
            {plan.kind === 'side' ? (
              sides.map((side) => {
                const values = marks.map((m) => sideMark(m, side)).filter((m) => m.done)
                return (
                  <p key={side}>
                    {sideNames[side]} ·{' '}
                    {values.map((m) => actual(m, { ...plan, kind: 'reps' })).join(' / ') || '—'}
                  </p>
                )
              })
            ) : (
              <p>{marks.map((m) => actual(m, plan)).join(' / ')}</p>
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
              <small>Последние три тренировки с этим вариантом</small>
            </div>
            <ProgressRows key={selected} {...picked} />
          </div>
        </Sheet>
      )}
    </>
  )
}
