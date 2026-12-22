import { useMemo, useState } from 'react'
import {
  Plus,
  Search,
  Check,
  Share2,
  Trash2,
  Pencil,
  ChevronRight,
  BookOpen,
  ArrowLeftRight,
  Copy,
} from 'lucide-react'
import {
  equipment,
  muscles,
  exerciseSchema,
  planSchema,
  type Exercise,
  type Plan,
  type Program,
  type Muscle,
} from './model'
import { useDiary, send, toast, request } from './store'
import {
  Back,
  Sheet,
  Order,
  reorder,
  target,
  useLibrary,
  groups,
  Info,
  exercises,
  qty,
  type Go,
} from './ui'

function ExerciseForm({
  original,
  close,
  saved,
}: {
  original?: Exercise
  close: () => void
  saved: (e: Exercise) => void
}) {
  const [x, set] = useState<Exercise>(
    original || {
      id: crypto.randomUUID(),
      name: '',
      equipment: 'body only',
      aliases: [],
      primary: [],
      secondary: [],
    },
  )
  const [aliases, setAliases] = useState(x.aliases.join(', '))
  return (
    <Sheet title={original ? 'Изменить упражнение' : 'Своё упражнение'} close={close}>
      <div className="stack">
        <label>
          Название
          <input value={x.name} onChange={(e) => set({ ...x, name: e.target.value })} />
        </label>
        <label>
          Синонимы через запятую
          <input value={aliases} onChange={(e) => setAliases(e.target.value)} />
        </label>
        <label>
          Оборудование
          <select
            value={x.equipment}
            onChange={(e) => set({ ...x, equipment: e.target.value as Exercise['equipment'] })}
          >
            {Object.entries(equipment).map(([v, n]) => (
              <option key={v} value={v}>
                {n}
              </option>
            ))}
          </select>
        </label>
        {(['primary', 'secondary'] as const).map((field) => (
          <div key={field}>
            <b>{field === 'primary' ? 'Основные мышцы' : 'Вспомогательные мышцы'}</b>
            <div className="chips">
              {(Object.keys(muscles) as Muscle[]).map((k) => (
                <button
                  key={k}
                  className={x[field].includes(k) ? 'selected' : ''}
                  disabled={x[field === 'primary' ? 'secondary' : 'primary'].includes(k)}
                  onClick={() =>
                    set({
                      ...x,
                      [field]: x[field].includes(k) ? x[field].filter((m) => m !== k) : [...x[field], k],
                    })
                  }
                >
                  {muscles[k]}
                </button>
              ))}
            </div>
          </div>
        ))}
        <button
          className="primary"
          onClick={() => {
            const e = exerciseSchema.safeParse({
              ...x,
              aliases: aliases
                .split(',')
                .map((a) => a.trim())
                .filter(Boolean),
            })
            if (!e.success) return toast('Укажите название и основные мышцы')
            if (send({ type: 'exercise', exercise: e.data })) saved(e.data)
          }}
        >
          Сохранить упражнение
        </button>
      </div>
    </Sheet>
  )
}
import { adapt, alternatives, indexCatalog, search } from './catalog'
function Options({ p, from, choose }: { p: Plan; from?: Plan; choose: (x: Plan) => void }) {
  const { list, get } = useLibrary()
  const suggestions = alternatives(list, p, from)
  if (!suggestions.length)
    return <small>Нет близких вариантов. Вернитесь к поиску для выбора другого упражнения.</small>
  return (
    <div className="choices">
      <b>Можно заменить</b>
      {suggestions.map((x) => {
        const e = get(x.ex)
        return (
          <button key={x.ex} className="line" onClick={() => choose(x)}>
            <span>
              {e.name}
              <small>
                {x.ex === from?.alt?.ex ? 'По программе · ' : ''}
                {equipment[e.equipment]} · {target(x)}
              </small>
            </span>
            <ArrowLeftRight />
          </button>
        )
      })}
    </div>
  )
}
export function Picker({
  close,
  select,
  from,
}: {
  close: () => void
  select?: (p: Plan) => void
  from?: Plan
}) {
  const [q, query] = useState(''),
    [mus, muscle] = useState(''),
    [eq, equip] = useState(''),
    [limit, more] = useState(40)
  const [edit, form] = useState<Exercise | null>(),
    [detail, show] = useState<Exercise>()
  const { data } = useDiary()
  const [picked, setPicked] = useState<Plan>()
  const index = useMemo(
    () => indexCatalog([...data.state.custom, ...data.catalog]),
    [data.state.custom, data.catalog],
  )
  const rows = search(index, q, mus, eq, from)
  function choose(e: Exercise) {
    if (!select) return show(e)
    setPicked(adapt(e, from))
  }
  if (picked && select)
    return (
      <PlanForm
        original={picked}
        close={() => setPicked(undefined)}
        save={select}
        confirm={from ? 'Заменить' : 'Добавить'}
        from={from}
      />
    )
  return (
    <Sheet title={from ? 'Замена упражнения' : 'Каталог упражнений'} close={close}>
      {from && !q && !mus && !eq && <Options p={from} from={from} choose={setPicked} />}
      <div className="stack">
        <label className="search">
          <Search />
          <input
            placeholder="Упражнение или синоним"
            value={q}
            onChange={(e) => query(e.target.value)}
          />
        </label>
        <div className="grid2">
          <select aria-label="Мышцы" value={mus} onChange={(e) => muscle(e.target.value)}>
            <option value="">Все мышцы</option>
            {Object.entries(muscles).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select aria-label="Оборудование" value={eq} onChange={(e) => equip(e.target.value)}>
            <option value="">Всё оборудование</option>
            {Object.entries(equipment).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
        </div>
        <button onClick={() => form(null)}>
          <Plus />
          Своё упражнение
        </button>
        <small>{exercises(rows.length)}</small>
      </div>
      {rows.slice(0, limit).map((e) => (
        <button key={e.id} className="line" onClick={() => choose(e)}>
          <span>
            {e.name}
            <small>
              {groups(e)} · {equipment[e.equipment]}
            </small>
          </span>
          <ChevronRight />
        </button>
      ))}
      {rows.length > limit && (
        <button className="wide" onClick={() => more(limit + 50)}>
          Показать ещё
        </button>
      )}
      {edit !== undefined && (
        <ExerciseForm
          original={edit || undefined}
          close={() => form(undefined)}
          saved={(e) => {
            form(undefined)
            choose(e)
          }}
        />
      )}
      {detail && (
        <Sheet title="Упражнение" close={() => show(undefined)}>
          <Info e={detail} />
          <p>
            {equipment[detail.equipment]} · {detail.aliases.join(', ')}
          </p>
          <Options p={adapt(detail)} choose={(x) => show(index.find((row) => row.e.id === x.ex)?.e)} />
          {data.state.custom.some((e) => e.id === detail.id) && (
            <button
              onClick={() => {
                form(detail)
                show(undefined)
              }}
            >
              <Pencil />
              Изменить
            </button>
          )}
        </Sheet>
      )}
    </Sheet>
  )
}
export function PlanForm({
  original,
  close,
  save,
  alternative = false,
  confirm,
  from,
}: {
  original: Plan
  close: () => void
  save: (p: Plan) => void
  alternative?: boolean
  confirm?: string
  from?: Plan
}) {
  const { get } = useLibrary(),
    [p, set] = useState(original),
    [pick, open] = useState(false),
    [alt, edit] = useState<Plan>()
  return (
    <Sheet title={get(p.ex).name} close={close}>
      <div className="stack">
        <small>
          {equipment[get(p.ex).equipment]} · {groups(get(p.ex))} · {target(p)}
        </small>
        <label>
          Цель подхода
          <select value={p.kind} onChange={(e) => set({ ...p, kind: e.target.value as Plan['kind'] })}>
            <option value="reps">Повторы</option>
            <option value="time">Удержание в секундах</option>
            <option value="side">Повторы на каждую сторону</option>
          </select>
        </label>
        <div className="grid3">
          {(['count', 'min', 'max'] as const).map((field, i) => (
            <label key={field}>
              {['Подходы', p.kind === 'time' ? 'Секунды' : 'Повторы', 'До (необяз.)'][i]}
              <input
                inputMode="numeric"
                placeholder={i === 2 ? '—' : ''}
                value={p[field] || ''}
                onChange={(e) => set({ ...p, [field]: Number(e.target.value) || undefined })}
              />
            </label>
          ))}
        </div>
        {p.kind === 'side' && <small>Обе стороны вместе считаются одним подходом.</small>}
        <label>
          Заметка о технике
          <textarea value={p.note} onChange={(e) => set({ ...p, note: e.target.value })} />
        </label>
        {!alternative && !from && (
          <>
            {p.alt ? (
              <div className="flex">
                <button onClick={() => edit(p.alt)}>
                  {get(p.alt.ex).name} · {target(p.alt)}
                </button>
                <button className="danger" onClick={() => set({ ...p, alt: undefined })}>
                  Убрать
                </button>
              </div>
            ) : (
              <button onClick={() => open(true)}>
                <Plus />
                Альтернатива
              </button>
            )}
          </>
        )}
        {confirm && <Options p={p} from={from} choose={set} />}
        <button
          className="primary"
          onClick={() => {
            const check = planSchema.safeParse(p)
            if (!check.success) return toast('Проверьте подходы и диапазон цели')
            save(check.data)
          }}
        >
          {confirm || 'Готово'}
        </button>
      </div>
      {pick && (
        <Picker
          close={() => open(false)}
          select={(x) => {
            open(false)
            set({ ...p, alt: x })
          }}
        />
      )}
      {alt && (
        <PlanForm
          original={alt}
          close={() => edit(undefined)}
          alternative
          save={(a) => {
            set({ ...p, alt: a })
            edit(undefined)
          }}
        />
      )}
    </Sheet>
  )
}
function Editor({ initial, close }: { initial: Program; close: () => void }) {
  const [p, set] = useState(initial),
    [day, open] = useState(0),
    [picker, pick] = useState(false),
    [editing, edit] = useState<{ i: number; p: Plan }>()
  const { get } = useLibrary()
  const d = p.days[day]
  function change(next: Partial<typeof d>) {
    set({ ...p, days: p.days.map((x, i) => (i === day ? { ...d, ...next } : x)) })
  }
  return (
    <div className="stack narrow">
      <div className="row">
        <Back onClick={close}>Программы</Back>
        <button
          className="primary"
          onClick={() => {
            if (send({ type: 'program', program: p })) {
              close()
              toast('Программа сохранена')
            }
          }}
        >
          <Check />
          Сохранить
        </button>
      </div>
      <label>
        Название программы
        <input value={p.name} onChange={(e) => set({ ...p, name: e.target.value })} />
      </label>
      <div className="chips">
        {p.days.map((x, i) => (
          <button key={x.id} className={i === day ? 'selected' : ''} onClick={() => open(i)}>
            {x.name || 'Без названия'}
          </button>
        ))}
        <button
          onClick={() => {
            open(p.days.length)
            set({
              ...p,
              days: [
                ...p.days,
                { name: 'День ' + (p.days.length + 1), id: crypto.randomUUID(), plans: [] },
              ],
            })
          }}
        >
          <Plus />
          День
        </button>
      </div>
      <div className="panel">
        <div className="row">
          <label>
            Название дня
            <input value={d.name} onChange={(e) => change({ name: e.target.value })} />
          </label>
          <Order
            i={day}
            n={p.days.length}
            move={(to) => {
              set({ ...p, days: reorder(p.days, day, to) })
              open(to)
            }}
            remove={() => {
              if (p.days.length === 1) return toast('Нужен хотя бы один день')
              if (confirm('Удалить этот день?')) {
                set({ ...p, days: p.days.filter((x) => x !== d) })
                open(0)
              }
            }}
          />
        </div>
        {d.plans.map((x, i) => (
          <div className="line" key={i}>
            <button className="plain grow" onClick={() => edit({ i, p: x })}>
              <span>
                {get(x.ex).name}
                <small>{target(x)} · Изменить</small>
              </span>
            </button>
            <Order
              i={i}
              n={d.plans.length}
              move={(to) => change({ plans: reorder(d.plans, i, to) })}
              remove={() => change({ plans: d.plans.filter((_, k) => k !== i) })}
            />
          </div>
        ))}
        <button className="wide" onClick={() => pick(true)}>
          <Plus />
          Добавить упражнение
        </button>
      </div>
      {picker && (
        <Picker
          close={() => pick(false)}
          select={(x) => {
            pick(false)
            change({ plans: [...d.plans, x] })
          }}
        />
      )}
      {editing && (
        <PlanForm
          original={editing.p}
          close={() => edit(undefined)}
          save={(x) => {
            const a = [...d.plans]
            a[editing.i] = x
            change({ plans: a })
            edit(undefined)
          }}
        />
      )}
    </div>
  )
}
export function Programs({ go }: { go: Go }) {
  const { data, pending } = useDiary(),
    [editing, edit] = useState<Program>(),
    [deleting, confirmDelete] = useState<string>(),
    [catalog, open] = useState(false),
    [share, link] = useState('')
  const { programs, active, session } = data.state
  const selected = programs.find((p) => p.id === deleting)
  const blocked = selected && session?.program === selected.id
  if (editing) return <Editor initial={editing} close={() => edit(undefined)} />
  async function publish(id: string) {
    try {
      link((await request<{ url: string }>('share', { id })).url)
    } catch {
      toast('Не удалось создать ссылку')
    }
  }
  return (
    <div className="narrow stack">
      <h1>Программы</h1>
      {!programs.length && <p>Пока нет программ. Создайте программу, чтобы начать тренировку.</p>}
      <div className="grid2">
        <button
          className="primary"
          onClick={() =>
            edit({
              id: crypto.randomUUID(),
              name: '',
              days: [{ name: 'День 1', id: crypto.randomUUID(), plans: [] }],
            })
          }
        >
          <Plus />
          Новая программа
        </button>
        <button onClick={() => open(true)}>
          <BookOpen />
          Каталог
        </button>
      </div>
      {[...programs]
        .sort((a, b) => Number(b.id === active) - Number(a.id === active))
        .map((p) => (
          <div className="panel stack" key={p.id}>
            <div className="row">
              <h2>{p.name}</h2>
              {p.id === active ? (
                <span className="badge">
                  <Check />
                  Активна
                </span>
              ) : (
                <button onClick={() => send({ type: 'activate', id: p.id })}>Выбрать</button>
              )}
            </div>
            <small>
              {qty(p.days.length, 'день', 'дня', 'дней')} · {p.days.map((d) => d.name).join(' / ')}
            </small>
            <div className="programActions">
              <button onClick={() => edit(p)}>
                <Pencil />
                Изменить
              </button>
              <button disabled={!!pending} onClick={() => publish(p.id)}>
                <Share2 />
                Поделиться
              </button>
              <button
                className="danger icon"
                aria-label={'Удалить программу · ' + p.name}
                onClick={() => confirmDelete(p.id)}
              >
                <Trash2 />
              </button>
            </div>
          </div>
        ))}
      {selected && (
        <Sheet
          title={blocked ? 'Сначала завершите тренировку' : 'Удалить программу?'}
          close={() => confirmDelete(undefined)}
        >
          <div className="stack">
            <b>{selected.name}</b>
            <p>
              {blocked
                ? 'По этой программе идёт тренировка. Завершите её, чтобы удалить программу.'
                : 'Программа исчезнет из списка. Завершённые тренировки останутся в истории.'}
            </p>
            <button onClick={() => confirmDelete(undefined)}>Отмена</button>
            {blocked ? (
              <button className="primary" onClick={() => go('workout')}>
                Открыть тренировку
              </button>
            ) : (
              <button
                className="deleteConfirm"
                onClick={() => {
                  if (send({ type: 'deleteProgram', id: selected.id })) confirmDelete(undefined)
                }}
              >
                <Trash2 />
                Удалить
              </button>
            )}
          </div>
        </Sheet>
      )}
      {catalog && <Picker close={() => open(false)} />}
      {share && (
        <Sheet title="Ссылка на копию" close={() => link('')}>
          <p>
            Друг получит программу с планом и заметками о технике. История, питание, вес и активность
            останутся у вас.
          </p>
          <input readOnly value={share} onClick={(e) => e.currentTarget.select()} />
          <button
            className="wide primary"
            onClick={() =>
              navigator.clipboard
                .writeText(share)
                .then(() => toast('Ссылка скопирована'))
                .catch(() => toast('Выделите ссылку для копирования'))
            }
          >
            <Copy />
            Скопировать
          </button>
        </Sheet>
      )}
    </div>
  )
}
