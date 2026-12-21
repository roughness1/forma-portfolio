import { useEffect, useState, useRef, useMemo } from 'react'
import { Trophy, ArrowUpRight, SlidersHorizontal } from 'lucide-react'
import {
  setLabels,
  type SectionKind,
  type Mark,
  type Plan,
  type History,
  type Session,
  type Item,
  type State,
  restTime,
  defaultLook,
  setPlan,
  setExercise,
} from './model'
import { useDiary, send, toast, moreHistory } from './store'
import { recommendation, records } from './insights'
import { Sheet, sideNames } from './ui'
import { feedback, reducedMotion } from './motion'

export function useArchive(needed = true) {
  const { data } = useDiary()
  const [failed, fail] = useState(false)
  useEffect(() => {
    if (!needed || failed || !data?.next) return
    let active = true
    moreHistory().catch(() => {
      if (active) fail(true)
    })
    return () => {
      active = false
    }
  }, [data?.owner, data?.next, data?.rev, needed, failed])
  return {
    ready: !data?.next,
    status:
      needed && data?.next ? (
        failed ? (
          <button onClick={() => fail(false)}>История загружена частично · Повторить</button>
        ) : (
          <small>Загружаем предыдущие тренировки…</small>
        )
      ) : null,
  }
}

let context: AudioContext | undefined
export function unlockSound() {
  try {
    context ??= new AudioContext()
    if (context.state !== 'running') void context.resume().catch(() => {})
  } catch {
    /* Sound is optional in embedded browsers. */
  }
}
function ring() {
  try {
    if (!context || context.state !== 'running') return
    const ctx = context
    for (const [offset, hz] of [
      [0, 660],
      [0.17, 880],
    ]) {
      const t = ctx.currentTime + offset
      const osc = ctx.createOscillator(),
        gain = ctx.createGain()
      osc.frequency.value = hz
      gain.gain.setValueAtTime(0.001, t)
      gain.gain.exponentialRampToValueAtTime(0.12, t + 0.018)
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.31)
      osc.connect(gain)
      gain.connect(ctx.destination)
      osc.start(t)
      osc.stop(t + 0.32)
    }
  } catch {}
}
export function useRestAlarm(s?: State) {
  const w = s?.session
  const start = w?.restStarted
  const { sound, vibrate } = s?.appearance ?? defaultLook
  const seconds = s ? restTime(s, w?.restingFor) : 0
  const last = useRef<string>('')
  useEffect(() => {
    if (!sound || !w) return
    document.addEventListener('pointerdown', unlockSound)
    return () => document.removeEventListener('pointerdown', unlockSound)
  }, [sound, w?.id])
  useEffect(() => {
    if (!start) return
    const at = start + seconds * 1000
    const key = w?.id + ':' + start
    const fire = () => {
      if (document.hidden || Date.now() < at || Date.now() - at > 15000 || last.current === key) return
      last.current = key
      if (sound) ring()
      if (vibrate && !reducedMotion()) {
        if (window.Telegram?.WebApp.initData && window.Telegram.WebApp.HapticFeedback)
          feedback('success')
        else navigator.vibrate?.([100, 65, 125])
      }
      toast('Отдых завершён')
    }
    const timer = setTimeout(fire, Math.max(1, at - Date.now() + 10))
    document.addEventListener('visibilitychange', fire)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', fire)
    }
  }, [start, seconds, w?.id, sound, vibrate])
}

export function Preferences({
  session,
  index,
  close,
}: {
  session: Session
  index: number
  close: () => void
}) {
  const {
    data: { state: s },
  } = useDiary()
  const item = session.items[index],
    ex = item.exercise.id
  const pref = s.exercisePrefs?.find((x) => x.ex === ex)
  const [open, toggle] = useState(false)
  const [note, write] = useState(pref?.note ?? ''),
    [seconds, rest] = useState(String(pref?.seconds ?? '')),
    [step, increment] = useState(String(pref?.step ?? ''))
  const [kinds, assign] = useState<SectionKind[]>(item.marks.map((m) => m.section ?? 'work'))
  const [partner, pick] = useState(
    session.items.findIndex((it, k) => !!item.superset && item.superset === it.superset && k !== index),
  )
  return (
    <>
      <button onClick={() => toggle(true)}>
        <SlidersHorizontal />
        Отдых, заметка и суперсет
      </button>
      {open && (
        <Sheet title="Настройки упражнения" close={() => toggle(false)}>
          <div className="stack">
            <h3>{item.exercise.name}</h3>
            <label>
              Моя заметка
              <textarea
                value={note}
                rows={2}
                placeholder="Например, сиденье на делении 4"
                maxLength={500}
                onChange={(e) => write(e.target.value)}
              />
            </label>
            <div className="grid2">
              <label>
                Отдых, сек
                <input
                  inputMode="numeric"
                  placeholder={String(restTime(s))}
                  value={seconds}
                  onChange={(e) => rest(e.target.value)}
                />
              </label>
              <label>
                Шаг веса, кг
                <input
                  inputMode="decimal"
                  placeholder="2,5"
                  value={step}
                  onChange={(e) => increment(e.target.value)}
                />
              </label>
            </div>
            <small>
              Заметка, отдых и шаг сохраняются для упражнения. Оставьте отдых пустым, чтобы использовать
              общий таймер.
            </small>
            <details className="effort">
              <summary>Типы подходов · {kinds.length}</summary>
              {kinds.map((kind, k) => (
                <label key={k} className="row">
                  Подход {k + 1}
                  <select
                    style={{ width: '60%' }}
                    value={kind}
                    onChange={(e) =>
                      assign(kinds.map((v, n) => (n === k ? (e.target.value as SectionKind) : v)))
                    }
                  >
                    {(Object.keys(setLabels) as SectionKind[]).map((v) => (
                      <option key={v} value={v} disabled={!k && v === 'drop'}>
                        {setLabels[v]}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
              <small>
                Перед дроп-сетом таймер не запускается. Разминка и дроп-сеты не влияют на рекорды и
                подсказки для повышения веса.
              </small>
            </details>
            <label>
              Суперсет в этой тренировке
              <select value={partner} onChange={(e) => pick(+e.target.value)}>
                <option value={-1}>Без пары</option>
                {session.items.map((it, k) =>
                  k !== index &&
                  !it.skipped &&
                  !it.retired &&
                  it.marks.length > 0 &&
                  (!it.superset || it.superset === item.superset) ? (
                    <option key={k} value={k}>
                      {k + 1}. {it.exercise.name}
                    </option>
                  ) : null,
                )}
              </select>
            </label>
            <small>Упражнения чередуются. Отдых начнётся после пары подходов.</small>
            <button
              className="primary"
              onClick={() => {
                if (
                  !send({
                    type: 'preference',
                    pref: {
                      ex,
                      note: note.trim(),
                      seconds: seconds ? Number(seconds) : undefined,
                      step: step ? Number(step.replace(',', '.')) : undefined,
                    },
                  })
                )
                  return
                for (const [k, section] of kinds.entries()) {
                  if (
                    section !== (item.marks[k].section ?? 'work') &&
                    !send({ type: 'section', session: session.id, index, set: k, section })
                  )
                    return
                }
                if (
                  (partner !== -1 || item.superset) &&
                  !send({
                    type: 'superset',
                    session: session.id,
                    index,
                    partner: partner === -1 ? undefined : partner,
                  })
                )
                  return
                close()
              }}
            >
              Сохранить настройки
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
export function Coaching({
  item,
  plan,
  history,
  tryWeight,
}: {
  item: Item
  plan: Plan
  history: History[]
  tryWeight: (kg: number) => void
}) {
  const {
    data: { state },
  } = useDiary()
  const [dismissed, hide] = useState(false)
  if (
    dismissed ||
    item.marks.some(
      (m) =>
        !m.section &&
        setPlan(item, m).ex === plan.ex &&
        setPlan(item, m).kind === plan.kind &&
        (m.done || m.left?.done || m.right?.done),
    )
  )
    return null
  const first = item.marks.find((m) => !m.done)
  if (!first || first.section) return null
  const ex = setExercise(item, first)
  const step =
    state.exercisePrefs?.find((p) => p.ex === ex.id)?.step ??
    state.exercisePrefs?.find((p) => p.ex === item.exercise.id)?.step ??
    2.5
  const tip = recommendation(
    history,
    {
      ...plan,
      count: item.marks.filter(
        (m) => !m.section && setPlan(item, m).ex === plan.ex && setPlan(item, m).kind === plan.kind,
      ).length,
    },
    ex.equipment,
    step,
  )
  if (!tip) return null
  return (
    <div className="coach stack">
      <b>Попробовать {tip.next} кг?</b>
      <small>
        Две тренировки подряд по {tip.weight} кг на {tip.target} или больше повторов. Если техника
        уверенная и есть запас, можно попробовать шаг +{step} кг.
      </small>
      <div className="grid2">
        <button onClick={() => hide(true)}>Оставить вес</button>
        <button className="primary" onClick={() => tryWeight(tip.next)}>
          Попробовать
          <ArrowUpRight />
        </button>
      </div>
    </div>
  )
}
export function RecordBanner({ workout, history }: { workout: Session; history: History[] }) {
  const now = useMemo(
    () =>
      records([{ ...workout, date: '', end: 0, met: 0, ms: 0 }, ...history]).filter(
        (r) => r.session === workout.id && r.previous != null,
      ),
    [workout, history],
  )
  if (!now.length) return null
  return (
    <aside key={now.map((r) => r.value).join()} className="bestBanner">
      <Trophy />
      <div>
        <b>Личный рекорд</b>
        {now.map((r, i) => (
          <small key={i}>
            {r.name}
            {r.side ? ' · ' + sideNames[r.side] : ''} · {r.previous} → {r.value} {r.unit}
          </small>
        ))}
      </div>
    </aside>
  )
}
export function Effort({ value, change }: { value: Partial<Mark>; change: (e: Partial<Mark>) => void }) {
  return (
    <details className="effort" open={undefined}>
      <summary>Сложность · RPE / RIR {value.rpe || value.rir != null ? '✓' : ''}</summary>
      <div className="grid2">
        <label>
          RPE · усилие
          <select
            value={value.rpe ?? ''}
            onChange={(e) => change({ ...value, rpe: e.target.value ? +e.target.value : undefined })}
          >
            <option value="">Не указано</option>
            {Array.from({ length: 19 }, (_, i) => (
              <option key={i}>{1 + i * 0.5}</option>
            ))}
          </select>
        </label>
        <label>
          RIR · в запасе
          <select
            value={value.rir ?? ''}
            onChange={(e) => change({ ...value, rir: e.target.value ? +e.target.value : undefined })}
          >
            <option value="">Не указано</option>
            {Array.from({ length: 21 }, (_, i) => (
              <option key={i}>{i}</option>
            ))}
          </select>
        </label>
      </div>
      <small>RPE 10 — предельное усилие. RIR 2 — осталось два повтора.</small>
      <label className="checkLine">
        <input
          type="checkbox"
          checked={!!value.techniqueIssue}
          onChange={(e) => change({ ...value, techniqueIssue: e.target.checked })}
        />
        Техника нарушалась
      </label>
    </details>
  )
}
