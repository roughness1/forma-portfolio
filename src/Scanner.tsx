import { useEffect, useRef, useState } from 'react'
import { Camera, ImagePlus, ScanBarcode } from 'lucide-react'
import { gtin, localProduct, type Lookup } from './barcode'
import { type Unit, type Line, keys, titles, calculate } from './nutrition'
import { request, useDiary } from './store'
import { feedback } from './motion'
import { Sheet } from './ui'
import { Values, ProductForm, Attribution } from './Product'
function Capture({ found }: { found: (code: string) => void }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [live, setLive] = useState(false)
  const [error, warn] = useState(''),
    [value, set] = useState(''),
    [attempt, start] = useState(0)
  const claimed = useRef(false),
    stop = useRef(() => {})
  function accept(raw: string) {
    if (claimed.current) return
    if (!gtin(raw)) return warn('Проверьте цифры и контрольную сумму штрихкода.')
    claimed.current = true
    stop.current()
    feedback('light')
    found(raw.replace(/[ -]/g, ''))
  }
  useEffect(() => {
    let ended = false,
      stream: MediaStream | undefined,
      timer = 0
    const video = ref.current!
    const close = () => {
      ended = true
      window.clearTimeout(timer)
      stream?.getTracks().forEach((t) => t.stop())
      if (video.srcObject === stream) video.srcObject = null
    }
    setLive(false)
    stop.current = close
    async function camera() {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } },
          audio: false,
        })
        if (ended) return close()
        video.srcObject = stream
        await video.play()
        if (ended) return
        setLive(true)
        const { decode } = await import('./decode')
        function scan() {
          if (ended) return
          const code = decode(video)
          if (code && gtin(code)) return accept(code)
          timer = window.setTimeout(scan, 280)
        }
        scan()
      } catch {
        if (!ended) warn('Камера недоступна. Выберите фото или введите цифры.')
        close()
      }
    }
    void camera()
    const hide = () => {
      if (document.hidden) {
        close()
        warn('Камера остановлена.')
      }
    }
    document.addEventListener('visibilitychange', hide)
    return () => {
      close()
      document.removeEventListener('visibilitychange', hide)
    }
  }, [attempt])
  async function photo(file: File) {
    stop.current()
    warn('Читаю штрихкод…')
    const url = URL.createObjectURL(file)
    try {
      const img = new Image()
      img.src = url
      await img.decode()
      const code = (await import('./decode')).decode(img)
      if (code) accept(code)
      else warn('Штрихкод не читается. Попробуйте другое фото или введите цифры.')
    } catch {
      warn('Не удалось открыть фото. Попробуйте JPEG или PNG.')
    } finally {
      URL.revokeObjectURL(url)
    }
  }
  return (
    <div className="stack">
      <div className={'viewfinder' + (live && !error ? ' live' : '')}>
        <video ref={ref} muted playsInline autoPlay />
        {live && !error ? <i className="scanBeam" aria-hidden="true" /> : <ScanBarcode />}
      </div>
      <small>Наведите камеру на полосы целиком. Фото остаётся на устройстве.</small>
      {error && (
        <>
          <span role="status">{error}</span>
          <button
            onClick={() => {
              warn('')
              start(attempt + 1)
            }}
          >
            <Camera />
            Повторить запуск камеры
          </button>
        </>
      )}
      <label className="fileButton">
        <ImagePlus />
        Выбрать фото штрихкода
        <input
          type="file"
          accept="image/*"
          onChange={(e) => {
            const f = e.target.files?.[0]
            if (f) void photo(f)
            e.target.value = ''
          }}
        />
      </label>
      <label>
        Цифры штрихкода
        <input
          inputMode="numeric"
          placeholder="EAN или UPC"
          value={value}
          onChange={(e) => set(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') accept(value)
          }}
        />
      </label>
      <button className="primary" onClick={() => accept(value)}>
        Найти по коду
      </button>
    </div>
  )
}
const messages = {
  offline: 'Open Food Facts временно недоступен.',
  limited: 'Много запросов. Повторите через минуту.',
  missing: 'Товар не найден.',
  invalid: 'Проверьте штрихкод.',
  unconfigured: 'Поиск в Open Food Facts ещё не настроен.',
}
export function Scanner({
  close,
  append,
}: {
  close: () => void
  append: (item: Line, next: boolean) => void
}) {
  const {
    data: { state },
  } = useDiary()
  const [code, setCode] = useState(''),
    [result, set] = useState<Lookup>(),
    [edit, form] = useState(false),
    [amount, write] = useState('100')
  const [cycle, restart] = useState(0)
  useEffect(() => {
    if (!code) return
    let valid = true
    const apply = (x: Lookup) => {
      if (valid) {
        set(x)
        if (x.status === 'found') write(String(x.unit.pack || 100))
      }
    }
    const cached = localProduct(code, state.products || [])
    if (cached) apply(cached)
    else request<Lookup>('products?code=' + code).then(apply, () => apply({ status: 'offline' }))
    return () => {
      valid = false
    }
  }, [code, cycle])
  const unit = result?.status === 'found' ? result.unit : undefined
  function reset() {
    setCode('')
    set(undefined)
    form(false)
  }
  const value = Number(amount.replace(',', '.'))
  const line: Line | undefined =
    unit && value > 0 && value <= 50000
      ? { unit, kind: 'product', quantity: 1, ...(unit.ml ? { volume: value } : { weight: value }) }
      : undefined
  const missing = keys.filter((k) => unit?.[k] == null).map((k) => titles[k])
  const measure = unit?.ml ? 'мл' : 'г'
  function saved(x: Unit) {
    set({ status: 'found', source: 'personal', unit: x })
    write(String(x.pack || 100))
    form(false)
  }
  return (
    <Sheet title={unit ? 'Карточка продукта' : 'Сканировать штрихкод'} close={close}>
      {!code ? (
        <Capture found={setCode} />
      ) : (
        <div className="stack scanned">
          <small>Штрихкод · {code}</small>
          {!result ? (
            <span>Ищу продукт…</span>
          ) : result.status !== 'found' ? (
            <>
              <b>{messages[result.status]}</b>
              {result.status !== 'missing' && (
                <button
                  onClick={() => {
                    set(undefined)
                    restart(cycle + 1)
                  }}
                >
                  Повторить поиск
                </button>
              )}
              <button className="primary" onClick={() => form(true)}>
                Создать свой продукт
              </button>
            </>
          ) : (
            unit && (
              <>
                <h2>{unit.name}</h2>
                <span>
                  {unit.brand || 'Бренд не указан'} ·{' '}
                  {unit.pack ? unit.pack + ' ' + measure : unit.size || 'Размер упаковки неизвестен'}
                </span>
                <b>На 100 {measure}</b>
                <Values v={unit} />
                <Attribution unit={unit} />
                {missing.length > 0 && <small>Нет данных · {missing.join(', ')}</small>}
                <button onClick={() => form(true)}>Исправить данные</button>
                <label>
                  Количество, {measure}
                  <input value={amount} inputMode="decimal" onChange={(e) => write(e.target.value)} />
                </label>
                {!!unit.pack && (
                  <div className="chips">
                    {['½ упаковки', 'Вся упаковка', '×2'].map((s, i) => (
                      <button key={s} onClick={() => write(String(unit.pack! * [0.5, 1, 2][i]))}>
                        {s}
                      </button>
                    ))}
                  </div>
                )}
                {line && (
                  <div>
                    <b>В выбранном количестве</b>
                    <Values v={calculate(line)} />
                  </div>
                )}
                <button className="primary" disabled={!line} onClick={() => line && append(line, false)}>
                  Добавить в приём пищи
                </button>
                <button
                  disabled={!line}
                  onClick={() => {
                    if (line) {
                      append(line, true)
                      reset()
                    }
                  }}
                >
                  Добавить и сканировать следующий
                </button>
              </>
            )
          )}
          <button className="link" onClick={reset}>
            Другой штрихкод
          </button>
        </div>
      )}
      {edit && (
        <ProductForm
          close={() => form(false)}
          chosen={saved}
          seed={unit}
          barcode={code}
          original={state.products?.find((x) => x.id === unit?.id)}
        />
      )}
    </Sheet>
  )
}
