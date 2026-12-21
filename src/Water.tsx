import { useEffect, useState } from 'react'
import { Check, Ellipsis, Droplets, Plus, Trash2, Pencil } from 'lucide-react'
import { localDay, waterOn, type WaterEntry } from './model'
import { send, useDiary } from './store'
import { Counter, feedback } from './motion'
import { dateLabel, Sheet } from './ui'
const ml = (v: number) => v.toLocaleString('ru', { useGrouping: 'always' })
export function useToday(zone: string) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const update = () => set(Date.now())
    const timer = setInterval(update, 10000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return localDay(now, zone)
}
export function Water({ date, settings = false }: { date: string; settings?: boolean }) {
  const {
    data: { state: s },
  } = useDiary()
  const goal = s.waterGoal
  const rows = waterOn(s, date),
    total = rows.reduce((n, r) => n + r.ml, 0)
  const ratio = goal ? Math.min(total / goal, 1) : 0
  const [mode, open] = useState<'goal' | 'log'>(),
    [value, set] = useState(''),
    [editing, edit] = useState<WaterEntry>()
  function start(m: 'goal' | 'log', entry?: WaterEntry) {
    edit(entry)
    set(String(m === 'goal' ? goal || '' : entry?.ml || ''))
    open(m)
  }
  function save(n: number, entry?: WaterEntry) {
    const saved = send({
      type: 'water',
      entry: { id: entry?.id ?? crypto.randomUUID(), day: entry?.day || date, ml: n },
    })
    if (saved) {
      const reached = goal && total < goal && total + n - (entry?.ml || 0) >= goal
      feedback(reached ? 'success' : 'light')
    }
    return saved
  }
  return (
    <div className={settings ? 'panel' : 'water'}>
      {settings ? (
        <div className="row">
          <span>
            Вода<small>{goal ? ml(goal) + ' мл в день' : 'Цель не задана'}</small>
          </span>
          <button className="link" onClick={() => start('goal')}>
            {goal ? 'Изменить цель' : 'Задать цель'}
          </button>
        </div>
      ) : (
        <>
          <div
            aria-hidden="true"
            className="waterLevel"
            style={{ transform: 'translateY(' + (1 - ratio) * 100 + '%)' }}
          >
            <svg viewBox="0 0 200 16" preserveAspectRatio="none">
              <path d="M0 8 Q25 -4 50 8 T100 8 T150 8 T200 8 V16 H0Z" />
            </svg>
            <svg viewBox="0 0 200 16" preserveAspectRatio="none">
              <path d="M0 8 Q25 20 50 8 T100 8 T150 8 T200 8 V16 H0Z" />
            </svg>
          </div>
          <div className="row">
            <span className="flex">
              {ratio === 1 ? <Check className="goalCheck" aria-label="Цель достигнута" /> : <Droplets />}
              Вода
            </span>
            <button aria-label="Ещё" className="icon" onClick={() => start('log')}>
              <Ellipsis />
            </button>
          </div>
          <button
            className="plain amount"
            aria-label={goal ? 'Изменить цель' : 'Задать цель'}
            onClick={() => start('goal')}
          >
            <span className="metricNumber">
              <Counter value={total} />
              <small>{goal ? ' из ' + ml(goal) : ''} мл</small>
            </span>
            {!goal && <small>Задать цель</small>}
          </button>
          {goal && <progress aria-label="Выпито за день" value={Math.min(total, goal)} max={goal} />}
          <div className="flex quickWater">
            <button aria-label="+250 мл" onClick={() => save(250)}>
              +250 мл
            </button>
            <button aria-label="+500 мл" onClick={() => save(500)}>
              +500 мл
            </button>
          </div>
        </>
      )}
      {mode && (
        <Sheet
          title={mode === 'goal' ? 'Дневная цель воды' : 'Вода · ' + dateLabel(date)}
          close={() => open(undefined)}
        >
          <div className="stack">
            {mode === 'log' && (
              <button className="link" onClick={() => start('goal')}>
                {goal ? 'Изменить цель' : 'Задать цель'}
              </button>
            )}
            <label>
              {mode === 'goal' ? 'Цель, мл' : 'Объём, мл'}
              <input
                inputMode="numeric"
                value={value}
                onChange={(e) => set(e.target.value)}
                placeholder={mode === 'goal' ? '2 000' : '250'}
              />
            </label>
            <button
              className="primary"
              onClick={() => {
                const n = Number(value.replaceAll(' ', ''))
                if (mode === 'goal' ? send({ type: 'waterGoal', ml: n }) : save(n, editing))
                  open(undefined)
              }}
            >
              {mode === 'goal' || editing ? (
                <>
                  <Pencil />
                  Сохранить
                </>
              ) : (
                <>
                  <Plus />
                  Добавить воду
                </>
              )}
            </button>
            {mode === 'goal' ? (
              <small>Цель действует каждый день до следующего изменения.</small>
            ) : (
              rows.map((v) => (
                <div key={v.id} className="row">
                  <b>{ml(v.ml)} мл</b>
                  <div className="flex">
                    <button aria-label="Исправить воду" onClick={() => start('log', v)}>
                      <Pencil />
                    </button>
                    <button
                      aria-label="Удалить воду"
                      onClick={() => {
                        send({ type: 'deleteWater', id: v.id })
                        start('log')
                      }}
                    >
                      <Trash2 />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </Sheet>
      )}
    </div>
  )
}
