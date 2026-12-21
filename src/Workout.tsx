import { useState } from 'react'
import { useArchive, Preferences, RecordBanner, Effort, Coaching } from './TrainingExtras'
import { chainNext, setLabels, type SectionKind } from './model'
import {
  Check,
  Play,
  Pause,
  Plus,
  Ellipsis,
  ArrowLeftRight,
  SkipForward,
  Save,
  Timer as Clock,
  ChevronRight,
  Pencil,
  Flag,
  Trash2,
} from 'lucide-react'
import {
  performed,
  performedVariants,
  pairedExercise,
  setPlan,
  setExercise,
  type Item,
  type Command,
  type Exercise,
  maxSets,
  hasResult,
  partialCount,
  partial,
  recorded,
  sideMark,
  sides,
  type Side,
  setCount,
  type Mark,
  hintFor,
  type Plan,
  type History,
} from './model'
import { useDiary, send, toast, moreHistory } from './store'
import {
  Back,
  Sheet,
  Order,
  Timer,
  actual,
  target,
  setStats,
  sets,
  sideNames,
  lastResults,
  resultLabel,
  useLibrary,
  stats,
  dateLabel,
  timeLabel,
  duration,
  Info,
  type Go,
} from './ui'
import { Picker } from './Programs'
import { feedback } from './motion'
import { available, complete, nextSet, Progress, WorkoutDock } from './WorkoutTools'
import { Story } from './Story'
import { BodyMap } from './BodyMap'
function modeNames(e: Exercise) {
  const legs = e.primary.some((m) =>
    ['quadriceps', 'glutes', 'hamstrings', 'calves', 'adductors', 'abductors'].includes(m),
  )
  return legs
    ? { reps: 'Двумя ногами', side: 'По одной ноге' }
    : { reps: 'Двумя руками', side: 'По одной руке' }
}
function setTarget(item: Item, modes: Map<Plan['kind'], Plan>) {
  if (item.retired) return 'Сохранено до замены или удаления'
  if (item.skipped) return 'Пропущено'
  const count = item.marks.length
  if (!count) return 'Нет подходов'
  const plan = modes.get('reps') ?? modes.get('side') ?? item.plan
  const goal = target({ ...plan, count })
  if (!modes.has('side')) return goal
  return goal + ' · Обе стороны = один подход'
}
type SetChange = Extract<Command, { type: 'removeSet' | 'setMode' }>
function SetRow({
  item,
  session,
  index,
  set,
  paired,
  mark,
  edit,
}: {
  item: Item
  session: string
  index: number
  set: number
  paired?: Exercise
  mark: (m: Mark, side?: Side) => void
  edit: (side?: Side) => void
}) {
  const [pending, ask] = useState<SetChange>()
  const m = item.marks[set],
    p = setPlan(item, m),
    separate = p.kind === 'side',
    inactive = item.skipped || item.retired,
    n = set + 1,
    names = modeNames(item.exercise)
  if (inactive && !recorded(m)) return null
  function change(command: SetChange) {
    if (hasResult(m) && !command.confirmed) return ask(command)
    if (send(command)) {
      ask(undefined)
      feedback('selection')
    }
  }
  const remove = !inactive && (
    <button
      className="icon removeSet"
      aria-label={'Удалить подход ' + n}
      onClick={() => change({ type: 'removeSet', session, index, set })}
    >
      <Trash2 />
    </button>
  )
  return (
    <div className="workSet" role="group" aria-label={'Подход ' + n}>
      {m.section && <small className="setKind">{setLabels[m.section]}</small>}
      {paired && !inactive && (
        <div className="setTools">
          <div className="setModes">
            {(['reps', 'side'] as const).map((kind) => (
              <button
                key={kind}
                aria-pressed={p.kind === kind}
                aria-label={names[kind] + ', подход ' + n}
                onClick={() => {
                  if (p.kind !== kind) change({ type: 'setMode', session, index, set, kind })
                }}
              >
                {names[kind]}
              </button>
            ))}
          </div>
          {remove}
        </div>
      )}
      {inactive && paired && p.kind !== 'time' && <small>{names[p.kind]}</small>}
      {separate ? (
        <div className="pair">
          <div className="row">
            <b>Подход {n}</b>
            <small>{m.done ? 'Выполнен' : partial(m) ? 'Частичный подход' : '0 из 2'}</small>
            {!paired && remove}
          </div>
          {sides.map((side) => {
            const entry = sideMark(m, side)
            if (inactive && !entry.done) return null
            return (
              <div key={side} className="mark">
                <button
                  className={entry.done ? 'selected' : ''}
                  aria-label={sideNames[side] + ' сторона, подход ' + n}
                  aria-pressed={entry.done}
                  onClick={() => mark({ done: !entry.done }, side)}
                >
                  {entry.done && <Check />}
                  {sideNames[side]}
                </button>
                <button
                  className="row"
                  aria-label={'Записать результат · ' + sideNames[side] + ' · ' + n}
                  onClick={() => edit(side)}
                >
                  {entry.done ? actual(entry, { ...p, kind: 'reps' }) : 'Вес · повторы'}
                  <Pencil />
                </button>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="setTools">
          <div className="mark grow">
            <button
              className={m.done ? 'selected' : ''}
              aria-label={(m.done ? 'Снять отметку ' : 'Отметить подход ') + n}
              aria-pressed={m.done}
              onClick={() => mark({ done: !m.done })}
            >
              {m.done && <Check />}
              {n}
            </button>
            <button className="row" aria-label={'Записать результат · ' + n} onClick={() => edit()}>
              {m.done ? actual(m, p) : p.kind === 'time' ? 'Вес · секунды' : 'Вес · повторы'}
              <Pencil />
            </button>
          </div>
          {!paired && remove}
        </div>
      )}
      {pending && (
        <Sheet
          title={
            pending.type === 'removeSet'
              ? 'Удалить подход ' + n + '?'
              : 'Сменить режим подхода ' + n + '?'
          }
          close={() => ask(undefined)}
        >
          <div className="stack">
            <b>{setExercise(item, m).name}</b>
            <p>
              {pending.type === 'setMode' ? 'Новый режим — «' + names[pending.kind] + '». ' : ''}
              Отметки и результат этого подхода будут удалены.
            </p>
            <strong>
              {resultLabel(m, p)}
              {partial(m) ? ' · частичный подход' : ''}
            </strong>
            <button onClick={() => ask(undefined)}>Отмена</button>
            <button className="deleteConfirm" onClick={() => change({ ...pending, confirmed: true })}>
              {pending.type === 'removeSet' ? 'Удалить подход' : 'Сбросить и сменить режим'}
            </button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
function ResultForm({
  section,
  initialWeight,
  canDrop,
  m,
  quick,
  hint,
  side,
  p,
  save,
  close,
}: {
  m: Mark
  initialWeight?: number
  section: SectionKind
  canDrop: boolean
  quick?: boolean
  hint: Partial<Mark>
  side?: Side
  p: Plan
  save: (v: Mark, section?: SectionKind) => void
  close: () => void
}) {
  const [kind, pick] = useState(section)
  const [effort, rate] = useState<Partial<Mark>>({
    rpe: m.rpe,
    rir: m.rir,
    techniqueIssue: m.techniqueIssue,
  })
  const [weight, w] = useState(String(initialWeight ?? m.weight ?? (quick ? hint.weight : '') ?? '')),
    [value, v] = useState(String(m.value ?? (quick ? hint.value : '') ?? ''))
  return (
    <Sheet title={side ? sideNames[side] + ' сторона' : 'Результат подхода'} close={close}>
      <div className="stack">
        <div className="metricSwitch kindTabs">
          {(Object.keys(setLabels) as SectionKind[]).map((k) => (
            <button
              key={k}
              disabled={k === 'drop' && !canDrop}
              aria-pressed={kind === k}
              onClick={() => pick(k)}
            >
              {setLabels[k]}
            </button>
          ))}
        </div>
        {kind === 'drop' && <small>Снижайте вес без отдыха после предыдущего подхода.</small>}
        <small>План · {target(p)}. Оба поля необязательны.</small>
        {(hint.weight != null || hint.value != null) && (
          <button
            onClick={() => {
              w(String(hint.weight ?? ''))
              v(String(hint.value ?? ''))
            }}
          >
            Подставить · {actual({ done: false, ...hint }, p)}
          </button>
        )}
        <div className="grid2 resultInputs">
          <label>
            Вес, кг
            <input
              inputMode="decimal"
              placeholder={hint.weight?.toString() ?? '—'}
              value={weight}
              onChange={(e) => w(e.target.value)}
            />
          </label>
          <label>
            {p.kind === 'time' ? 'Время, сек' : 'Повторы'}
            <input
              inputMode="numeric"
              placeholder={hint.value?.toString() ?? '—'}
              value={value}
              onChange={(e) => v(e.target.value)}
            />
          </label>
        </div>
        <Effort value={effort} change={rate} />
        <button
          className="primary"
          onClick={() =>
            save(
              {
                ...effort,
                done: true,
                weight: weight ? Number(weight.replace(',', '.')) : undefined,
                value: value ? Number(value) : undefined,
              },
              kind,
            )
          }
        >
          <Check />
          {side ? 'Сохранить сторону' : 'Сохранить подход'}
        </button>
        {m.done && (
          <button className="danger" onClick={() => save({ done: false })}>
            Снять отметку
          </button>
        )}
      </div>
    </Sheet>
  )
}
export function Workout({ go }: { go: Go }) {
  const { data } = useDiary(),
    s = data.state.session!
  const [menu, open] = useState<number>(),
    [editing, edit] = useState<[number, number, Side?, boolean?, number?]>(),
    [picker, pick] = useState<number>(),
    [finish, ask] = useState(false)
  const archive = useArchive()
  const [focus, toggle] = useState(true)
  const [manual, choose] = useState<number>()
  const exercises = s.items.filter(available)
  const done = exercises.filter(complete).length
  const unfinished = s.items.findIndex((i) => available(i) && !complete(i))
  const active = manual !== undefined && s.items[manual] ? manual : unfinished
  const activeItem = s.items[active]
  const next = activeItem && available(activeItem) ? nextSet(activeItem) : undefined
  function select(index: number) {
    choose(index)
    requestAnimationFrame(() =>
      document.querySelector('.activeExercise')?.scrollIntoView({ block: 'start' }),
    )
  }
  function quickEntry() {
    if (next) edit([active, next.set, next.side, true])
    else if (unfinished >= 0) select(unfinished)
    else ask(true)
  }
  const session = s.id
  const { get } = useLibrary()
  const past = data.history.map(performedVariants)
  const editingItem = editing && s.items[editing[0]]
  const editingMark = editing && editingItem?.marks[editing[1]]
  const editingPlan = editingItem && editingMark && setPlan(editingItem, editingMark)
  const count = setCount(s),
    part = partialCount(s),
    hasWork = count > 0 || part > 0
  const current = menu === undefined ? undefined : s.items[menu]
  function mark(index: number, set: number, mark: Mark, side?: Side, section?: SectionKind) {
    const action = { type: 'mark' as const, session, index, set, mark, side }
    if (send(action)) {
      const item = s.items[index],
        result = item.marks[set]
      const finished =
        mark.done && !result.done && (!side || sideMark(result, side === 'left' ? 'right' : 'left').done)
      const chained = finished
        ? chainNext(
            {
              ...s,
              items: s.items.map((it, k) =>
                k === index
                  ? {
                      ...it,
                      marks: it.marks.map((m, j) =>
                        j === set
                          ? {
                              ...m,
                              section: section === 'work' ? undefined : (section ?? m.section),
                              done: true,
                            }
                          : m,
                      ),
                    }
                  : it,
              ),
            },
            index,
            set,
          )
        : undefined
      const partner =
        finished && item.superset && (section ?? result.section) !== 'warmup'
          ? s.items.findIndex(
              (it, k) => k !== index && it.superset === item.superset && available(it) && !complete(it),
            )
          : -1
      if (focus && chained != null) select(chained)
      else if (focus && partner >= 0) select(partner)
      else if (
        focus &&
        mark.done &&
        !result.done &&
        (!side || sideMark(result, side === 'left' ? 'right' : 'left').done) &&
        item.marks.every((m, k) => m.done || k === set)
      ) {
        const after = s.items.findIndex((i, k) => k > index && available(i) && !complete(i))
        const before = s.items.findIndex((i, k) => k < index && available(i) && !complete(i))
        if (after >= 0 || before >= 0) select(after >= 0 ? after : before)
        else choose(undefined)
      } else if (focus && editing?.[3] && mark.done) {
        // Closing the keyboard can leave the next result above the visible area.
        requestAnimationFrame(() => {
          const card = document.querySelector('.activeExercise')
          if (card && card.getBoundingClientRect().top < 64) card.scrollIntoView({ block: 'start' })
        })
      }
      feedback(mark.done ? 'light' : 'selection')
      edit(undefined)
    }
  }
  return (
    <div className="narrow stack workoutScreen">
      <div className="row">
        <Back onClick={() => go('home')}>Дневник</Back>
        <small>{s.programName}</small>
      </div>
      <div className="workoutHead row">
        <div>
          <h1>
            {s.name} · {done} из {exercises.length} упражнений
          </h1>
          <small>{setStats(count, part)}</small>
        </div>
        <div className="focusModes">
          {[true, false].map((now) => (
            <button
              key={String(now)}
              aria-pressed={focus === now}
              onClick={() => {
                choose(undefined)
                toggle(now)
              }}
            >
              {now ? 'Сейчас' : 'Список'}
            </button>
          ))}
        </div>
      </div>
      <div className="timer row">
        <strong className="flex">
          <Clock />
          <Timer s={s} />
        </strong>
        <button onClick={() => send({ type: 'pause', session, paused: !s.paused })}>
          {s.paused ? (
            <>
              <Play />
              Возобновить
            </>
          ) : (
            <>
              <Pause />
              Пауза
            </>
          )}
        </button>
      </div>
      {archive.ready && hasWork && <RecordBanner workout={s} history={data.history} />}
      {s.items.map(
        ({ exercise: e, plan: p, marks, skipped, retired, switchedFrom, sourceIndex }, index) => {
          const item = s.items[index]
          if (focus && active !== index)
            return (
              <button
                key={index}
                className={'collapsedExercise' + (complete(item) ? ' done' : '')}
                aria-expanded={false}
                onClick={() => select(index)}
              >
                <b>{complete(item) ? <Check /> : index + 1}</b>
                <span>{e.name}</span>
                <small>
                  {retired
                    ? 'Замена'
                    : skipped
                      ? 'Пропуск'
                      : marks.filter((m) => m.done).length + ' / ' + marks.length}
                </small>
                <ChevronRight />
              </button>
            )
          const paired = pairedExercise(item, data.catalog)
          const modes = new Map(
            marks.map((m) => {
              const plan = setPlan(item, m)
              return [plan.kind, plan] as const
            }),
          )
          const last = [...modes.values()].flatMap((plan) => {
            const equipment = setExercise(
              item,
              marks.find((m) => setPlan(item, m).kind === plan.kind)!,
            ).equipment
            const match = (i: Item) =>
              i.plan.ex === plan.ex && i.plan.kind === plan.kind && i.exercise.equipment === equipment
            const prior = past.find((items) => items.some(match))?.find(match)
            return prior ? [prior] : []
          })
          return (
            <section className={'panel stack' + (focus ? ' activeExercise' : '')} key={index}>
              <div className="exerciseOverview">
                <Progress
                  item={item}
                  paired={paired}
                  title={`${index + 1}. ${e.name}`}
                  target={setTarget(item, modes)}
                />
                {!retired && (
                  <button className="icon" aria-label="Действия" onClick={() => open(index)}>
                    <Ellipsis />
                  </button>
                )}
              </div>
              {item.superset && (
                <small className="setKind">
                  Суперсет ·{' '}
                  {s.items.find((it) => it !== item && it.superset === item.superset)?.exercise.name}
                </small>
              )}
              {data.state.exercisePrefs?.find((x) => x.ex === e.id)?.note && (
                <p className="exerciseMemo">
                  {data.state.exercisePrefs.find((x) => x.ex === e.id)?.note}
                </p>
              )}
              {focus && next && archive.ready && (
                <Coaching
                  item={item}
                  key={next.plan.ex + next.plan.kind}
                  plan={next.plan}
                  history={data.history}
                  tryWeight={(kg) => edit([index, next.set, next.side, true, kg])}
                />
              )}
              {focus &&
                next &&
                (() => {
                  const hint = hintFor(
                    data,
                    next.plan,
                    next.side,
                    setExercise(item, marks[next.set]).equipment,
                  )
                  return (
                    <button className="nextPreview" onClick={quickEntry}>
                      <span>
                        Подход {next.set + 1} {next.side ? '· ' + sideNames[next.side] + ' сторона' : ''}
                      </span>
                      <strong>
                        {hint.weight != null ? hint.weight + ' кг × ' : ''}
                        {hint.value ?? '—'} {next.plan.kind === 'time' ? 'сек' : 'повт.'}
                      </strong>
                      <Pencil />
                    </button>
                  )
                })()}
              {focus && !next && unfinished >= 0 && (
                <button onClick={() => select(unfinished)}>К следующему упражнению</button>
              )}

              {p.note && <span>{p.note}</span>}
              {last.map((i) => (
                <small key={i.plan.kind}>
                  В прошлый раз ·{' '}
                  {modes.size > 1 && i.plan.kind !== 'time' ? modeNames(e)[i.plan.kind] + ' · ' : ''}
                  {lastResults(i)}
                </small>
              ))}
              {!retired && switchedFrom && sourceIndex != null && (
                <button
                  onClick={() => {
                    if (send({ type: 'saveVariant', session, index }))
                      toast('Вариант сохранён в программе')
                  }}
                >
                  <Save />
                  Сохранить в программу
                </button>
              )}
              <div className="workSets">
                {marks.map((_, set) => (
                  <SetRow
                    key={set}
                    item={item}
                    session={session}
                    index={index}
                    set={set}
                    paired={paired}
                    mark={(result, side) => mark(index, set, result, side)}
                    edit={(side) => edit([index, set, side])}
                  />
                ))}
                {!retired && !skipped && (
                  <button
                    className="addSet"
                    aria-label="Добавить подход"
                    disabled={marks.length >= maxSets}
                    onClick={() => {
                      if (send({ type: 'addSet', session, index })) feedback('light')
                    }}
                  >
                    {marks.length >= maxSets ? (
                      'Максимум ' + sets(maxSets)
                    ) : (
                      <>
                        <Plus /> Подход
                      </>
                    )}
                  </button>
                )}
              </div>
            </section>
          )
        },
      )}
      <button onClick={() => pick(-1)}>
        <Plus />
        Добавить упражнение
      </button>
      <button
        className="plain"
        onClick={() => {
          if (
            confirm(
              'Заменить план дня текущим списком и количеством подходов? Пропущенные упражнения и упражнения без подходов не войдут в план. Режимы отдельных подходов останутся только в этой тренировке.',
            )
          ) {
            if (send({ type: 'transfer', session })) toast('План дня обновлён')
          }
        }}
      >
        <Save />
        Перенести список в программу
      </button>
      <button className="primary big" onClick={() => ask(true)}>
        <Flag />
        Завершить тренировку
      </button>
      {archive.status}
      <WorkoutDock
        activeEx={next?.plan.ex}
        session={s}
        next={next}
        focus={focus}
        record={quickEntry}
        more={unfinished >= 0}
      />
      {menu !== undefined && current && (
        <Sheet title="Упражнение" close={() => open(undefined)}>
          <div className="stack">
            <Info e={current.exercise} plan={{ ...current.plan, count: current.marks.length }} />
            {!current.skipped && <Preferences session={s} index={menu} close={() => open(undefined)} />}
            {!current.skipped && current.plan.kind === 'reps' && get(current.plan.ex)?.unilateral && (
              <>
                <button
                  className="switchSide"
                  onClick={() => {
                    if (send({ type: 'unilateral', session, index: menu })) {
                      choose(menu + Number(current.marks.some(recorded)))
                      open(undefined)
                    }
                  }}
                >
                  <ArrowLeftRight /> По одной стороне
                </button>
                <small>Заменить всё упражнение. Уже записанные подходы останутся в истории.</small>
              </>
            )}
            <button
              onClick={() => {
                pick(menu)
                open(undefined)
              }}
            >
              <ArrowLeftRight />
              Заменить
            </button>
            <button
              onClick={() => {
                send({ type: 'skip', session, index: menu })
                choose(undefined)
                open(undefined)
              }}
            >
              <SkipForward />
              {current.skipped ? 'Вернуть' : 'Пропустить'}
            </button>
            <div className="row">
              Порядок и удаление
              <Order
                i={menu}
                n={s.items.length}
                move={(to) => {
                  send({ type: 'move', session, index: menu, to })
                  choose(to)
                  open(undefined)
                }}
                remove={() => {
                  send({ type: 'remove', session, index: menu })
                  choose(undefined)
                  open(undefined)
                }}
              />
            </div>
            <small>Выполненные подходы останутся в истории под исходным названием.</small>
          </div>
        </Sheet>
      )}
      {picker !== undefined && (
        <Picker
          from={s.items[picker]?.plan}
          close={() => pick(undefined)}
          select={(plan) => {
            if (picker < 0) send({ type: 'append', session, plan })
            else send({ type: 'replace', session, index: picker, plan })
            if (focus)
              select(picker < 0 ? s.items.length : picker + Number(s.items[picker].marks.some(recorded)))
            pick(undefined)
          }}
        />
      )}
      {editing && editingItem && editingMark && editingPlan && (
        <ResultForm
          close={() => edit(undefined)}
          quick={editing[3]}
          initialWeight={editing[4]}
          section={editingMark.section ?? 'work'}
          canDrop={editing[1] > 0}
          hint={hintFor(data, editingPlan, editing[2], setExercise(editingItem, editingMark).equipment)}
          p={{ ...editingPlan, count: 1 }}
          side={editing[2]}
          m={editing[2] ? sideMark(editingMark, editing[2]) : editingMark}
          save={(m, kind) => {
            if (
              kind &&
              kind !== (editingMark.section ?? 'work') &&
              !send({ type: 'section', session, index: editing[0], set: editing[1], section: kind })
            )
              return
            mark(editing[0], editing[1], m, editing[2], kind)
          }}
        />
      )}
      {finish && (
        <Sheet title="Завершить тренировку?" close={() => ask(false)}>
          <div className="stack">
            <p>
              {hasWork ? stats(s) : 'Вы не отметили ни одного подхода. День программы останется тем же.'}
            </p>
            {part > 0 && !count && (
              <small>
                Сохраним выполненную сторону. Без полного подхода день программы останется тем же.
              </small>
            )}
            <button
              className="primary"
              onClick={() => {
                if (send({ type: 'finish', session, discard: !hasWork })) {
                  if (hasWork) feedback('success')
                  go(hasWork ? 'summary' : 'home', session)
                }
              }}
            >
              {hasWork ? 'Сохранить результат' : 'Закончить без записи'}
            </button>
            <button onClick={() => ask(false)}>Вернуться к тренировке</button>
          </div>
        </Sheet>
      )}
    </div>
  )
}
function DeleteWorkout({ workout, after }: { workout: History; after?: () => void }) {
  const { data } = useDiary()
  const [confirming, confirm] = useState(false)
  const label =
    workout.name +
    ' · ' +
    dateLabel(workout.date, true) +
    ' · ' +
    timeLabel(workout.start, data.state.zone)
  return (
    <>
      <button
        className={after ? 'danger' : 'danger icon'}
        aria-label={after ? 'Удалить тренировку' : 'Удалить тренировку · ' + label}
        onClick={() => confirm(true)}
      >
        <Trash2 />
        {after && 'Удалить тренировку'}
      </button>
      {confirming && (
        <Sheet title="Удалить тренировку?" close={() => confirm(false)}>
          <div className="stack">
            <b>{label}</b>
            <span>
              {workout.programName} · {stats(workout)} ·{' '}
              <span className="workoutDuration">{duration(workout.ms)}</span>
            </span>
            <p>
              Тренировка и её подходы исчезнут из истории. Отменить удаление нельзя. Программа и
              следующий день останутся прежними.
            </p>
            <button onClick={() => confirm(false)}>Отмена</button>
            <button
              className="deleteConfirm"
              onClick={() => {
                if (send({ type: 'deleteWorkout', id: workout.id })) {
                  confirm(false)
                  after?.()
                  feedback('light')
                }
              }}
            >
              <Trash2 />
              Удалить из истории
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
export function Timeline({ go }: { go: Go }) {
  const { data } = useDiary()
  return (
    <div className="narrow stack">
      <h1>История</h1>
      {!data.history.length && !data.next && (
        <div className="panel stack">
          <h3>Здесь появятся завершённые тренировки</h3>
          <button onClick={() => go('home')}>К дневнику</button>
        </div>
      )}
      {data.history.map((h) => (
        <div key={h.id} className="panel historyRow">
          <button className="plain grow row" onClick={() => go('summary', h.id)}>
            <span>
              {h.name}
              <small>
                {dateLabel(h.date, true)} · {timeLabel(h.start, data.state.zone)}
              </small>
              <small>
                {stats(h)} · {duration(h.ms)}
                {h.kcal != null ? ' · ≈' + h.kcal + ' ккал' : ''}
              </small>
            </span>
            <ChevronRight />
          </button>
          <DeleteWorkout workout={h} />
        </div>
      ))}
      {data.next && (
        <button onClick={() => moreHistory().catch(() => toast('Не удалось загрузить историю'))}>
          Ещё тренировки
        </button>
      )}
    </div>
  )
}
export function Summary({ go, id, finished }: { go: Go; id: string; finished?: boolean }) {
  const { data } = useDiary(),
    h = data.history.find((h) => h.id === id)
  const archive = useArchive()
  if (!h)
    return (
      <div className="narrow stack">
        <Back onClick={() => go('history')}>История</Back>
        <p>Эта тренировка больше недоступна.</p>
      </div>
    )
  return (
    <div className="narrow stack">
      <div className="row">
        <Back onClick={() => go('history')}>История</Back>
        <button onClick={() => go('home')}>К дневнику</button>
      </div>
      <h1>{h.name}</h1>
      <span>
        {dateLabel(h.date, true)} · {h.programName}
      </span>
      <div className={'panel stack recap' + (finished ? ' finished' : '')}>
        {finished && (
          <div className="successBadge">
            <span aria-hidden="true">
              <Check />
              {Array.from({ length: 10 }, (_, i) => (
                <i key={i} style={{ transform: 'rotate(' + i * 36 + 'deg)' }} />
              ))}
            </span>
            Тренировка завершена
          </div>
        )}
        <h2>{stats(h)}</h2>
        <b>
          {duration(h.ms)} {h.kcal != null ? ' · ≈' + h.kcal + ' ккал' : ''}
        </b>
        {h.kg ? (
          <small>
            Оценка активных калорий · {h.met.toLocaleString('ru')} MET · {h.kg} кг
          </small>
        ) : (
          <button onClick={() => go('profile')}>Указать вес для будущих тренировок</button>
        )}
      </div>
      {archive.ready && (
        <RecordBanner workout={h} history={data.history.slice(data.history.indexOf(h) + 1)} />
      )}
      <Story list={[h]} />
      <BodyMap session={h} catalog={data.catalog} />
      <div className="panel">
        <h2>Выполнено</h2>
        {performed(h).map((i, n) => (
          <div className="line" key={n}>
            <span>
              {i.exercise.name}
              {i.superset && (
                <small>
                  Суперсет · {h.items.find((x) => x !== i && x.superset === i.superset)?.exercise.name}
                </small>
              )}
              <small>
                {setStats(i.marks.filter((m) => m.done).length, i.marks.filter(partial).length)}
              </small>
              {i.marks.map((m, k) => {
                if (!recorded(m)) return null
                const plan = setPlan(i, m)
                return (
                  <small key={k}>
                    {k + 1}. {m.section ? setLabels[m.section] + ' · ' : ''}
                    {plan.kind !== 'time' && (pairedExercise(i, data.catalog) || m.variant)
                      ? modeNames(i.exercise)[plan.kind] + ' · '
                      : ''}
                    {resultLabel(m, plan)}
                    {partial(m) ? ' · частичный подход' : ''}
                  </small>
                )
              })}
              {i.marks.some((m) => recorded(m) && setPlan(i, m).kind === 'side') && (
                <small>Обе стороны вместе считаются одним подходом</small>
              )}
            </span>
          </div>
        ))}
      </div>
      <DeleteWorkout workout={h} after={() => go('history')} />
    </div>
  )
}
