import { useState } from 'react'
import { ImagePlus } from 'lucide-react'
import { loadPicture } from './picture'
import { readLabel } from './readLabel'
import { Sheet } from './ui'
import { Inputs, Values, decimal } from './Product'
import { type Unit, type Line, calculate, type Nutrition } from './nutrition'
import { foods } from './foods'
import { useDiary } from './store'
import { asUnit } from './barcode'
import { norm } from './catalog'
export function PhotoFood({
  mode,
  close,
  choose,
}: {
  mode: 'label' | 'dish'
  close: () => void
  choose: (line: Line) => void
}) {
  const { data } = useDiary()
  const label = mode === 'label'
  const [photo, show] = useState(''),
    [busy, wait] = useState(false),
    [message, notify] = useState(''),
    [text, read] = useState('')
  const [names, list] = useState<string[]>([]),
    [name, write] = useState(''),
    [v, set] = useState<Nutrition>({}),
    [qty, change] = useState('100'),
    [ml, unit] = useState(false)
  const [reset, clear] = useState(0)
  const [source, bind] = useState<Unit>()
  const found = name.trim()
    ? [...(data.state.products || []).map(asUnit), ...foods]
        .filter((x) => norm(x.name).includes(norm(name)))
        .slice(0, 4)
    : []
  function rename(title: string) {
    write(title)
    if (source) {
      bind(undefined)
      set({})
      clear(reset + 1)
    }
  }
  async function run(file: File) {
    wait(true)
    notify('')
    list([])
    read('')
    show('')
    write('')
    bind(undefined)
    set({})
    unit(false)
    try {
      const c = await loadPicture(file, label ? 1800 : 800)
      show(c.toDataURL('image/jpeg', 0.72))
      const { classify, recognize } = await import('./recognize')
      if (label) {
        const raw = await recognize(c)
        read(raw)
        const parsed = readLabel(raw)
        set(parsed.basis ? parsed.values : {})
        unit(parsed.ml)
        if (!parsed.basis || !Object.keys(parsed.values).length)
          notify(
            'Не удалось уверенно определить данные на 100 г или мл. Проверьте единицы и заполните поля вручную.',
          )
      } else list(await classify(c))
    } catch {
      notify('Не удалось прочитать фото. Попробуйте другой снимок или введите данные вручную.')
    } finally {
      wait(false)
    }
  }
  const amount = decimal(qty)
  const line: Line = {
    kind: 'product',
    quantity: 1,
    unit: {
      id: source?.id ?? 'photo-' + mode,
      name: name.trim(),
      ...v,
      source: source?.source,
      ...(ml ? { ml: 100 } : { grams: 100 }),
    },
    ...(ml ? { volume: amount } : { weight: amount }),
  }
  return (
    <Sheet title={label ? 'КБЖУ по этикетке' : 'Блюдо по фото'} close={close}>
      <div className="stack">
        <small>
          {label
            ? 'Сфотографируйте одну колонку КБЖУ на 100 г или мл крупным планом.'
            : 'Лучше всего распознаётся одно блюдо в центре снимка. Модель знает 101 категорию и может ошибаться.'}{' '}
          Снимок остаётся на устройстве. При первом запуске загрузится модель.
        </small>
        <label className="fileButton">
          <ImagePlus />
          {busy ? 'Распознаём…' : 'Выбрать или сделать фото'}
          <input
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(e) => {
              const f = e.target.files?.[0]
              e.target.value = ''
              if (f) void run(f)
            }}
          />
        </label>
        {photo && <img className="recognitionPreview" src={photo} alt="Ваш снимок" />}
        {message && <small role="status">{message}</small>}
        {!busy && (photo || message) && (
          <>
            {text && (
              <details>
                <summary>Распознанный текст</summary>
                <p style={{ whiteSpace: 'pre-wrap' }}>{text}</p>
              </details>
            )}
            {!!names.length && (
              <>
                <b>На что похоже?</b>
                <div className="chips">
                  {names.map((n) => (
                    <button key={n} className={name === n ? 'selected' : ''} onClick={() => rename(n)}>
                      {n}
                    </button>
                  ))}
                </div>
              </>
            )}
            <label>
              Название
              <input
                value={name}
                onChange={(e) => rename(e.target.value)}
                maxLength={150}
                placeholder="Введите или уточните название"
              />
            </label>
            {!label && found.length > 0 && (
              <div>
                <small>Подставить значения из каталога</small>
                {found.map((x) => (
                  <button
                    className="line"
                    key={x.id}
                    onClick={() => {
                      write(x.name)
                      clear(reset + 1)
                      set({ kcal: x.kcal, p: x.p, f: x.f, c: x.c })
                      bind(x)
                      unit(!!x.ml)
                    }}
                  >
                    {x.name}
                    <Values v={x} />
                  </button>
                ))}
              </div>
            )}
            <label>
              Данные на 100
              <select
                value={ml ? 'ml' : 'g'}
                onChange={(e) => {
                  unit(e.target.value === 'ml')
                  clear(reset + 1)
                  bind(undefined)
                  set({})
                }}
              >
                <option value="g">Граммов</option>
                <option value="ml">Миллилитров</option>
              </select>
            </label>
            <Inputs
              key={reset}
              v={v}
              onChange={(patch) => {
                set({ ...v, ...patch })
                bind(undefined)
              }}
            />
            <small>
              {label
                ? 'Проверьте цифры с упаковкой перед добавлением.'
                : 'По фото определяется только название. Выберите продукт из каталога или введите КБЖУ. Неизвестные значения можно пропустить.'}
            </small>
            <label>
              Порция, {ml ? 'мл' : 'г'}
              <input inputMode="decimal" value={qty} onChange={(e) => change(e.target.value)} />
            </label>
            {amount > 0 && <Values v={calculate(line)} />}
            <button
              className="primary"
              disabled={!name.trim() || !(amount > 0 && amount <= 50000)}
              onClick={() => choose(line)}
            >
              Добавить позицию
            </button>
          </>
        )}
      </div>
    </Sheet>
  )
}
