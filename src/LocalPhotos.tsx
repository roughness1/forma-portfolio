import { useEffect, useState } from 'react'
import { Camera, Trash2 } from 'lucide-react'
import { useDiary, toast } from './store'
import { dateLabel } from './ui'
import { loadPicture } from './picture'

type Entry = { owner: string; day: string; image: Blob }
async function gallery(owner: string, change?: { day: string; image?: Blob }) {
  const db = await new Promise<IDBDatabase>((ok, fail) => {
    const open = indexedDB.open('forma-local-progress', 1)
    open.onupgradeneeded = () => open.result.createObjectStore('photos', { keyPath: ['owner', 'day'] })
    open.onsuccess = () => ok(open.result)
    open.onerror = () => fail(open.error)
  })
  try {
    return await new Promise<Entry[]>((ok, fail) => {
      const tx = db.transaction('photos', change ? 'readwrite' : 'readonly')
      const store = tx.objectStore('photos')
      if (change) {
        if (change.image) store.put({ owner, ...change })
        else store.delete([owner, change.day])
      }
      const req = store.getAll(IDBKeyRange.bound([owner, ''], [owner, '9999-12-31']))
      tx.oncomplete = () => ok(req.result)
      tx.onabort = () => fail(tx.error)
    })
  } finally {
    db.close()
  }
}
function Photo({ entry }: { entry: Entry }) {
  const [url, set] = useState('')
  useEffect(() => {
    const u = URL.createObjectURL(entry.image)
    set(u)
    return () => URL.revokeObjectURL(u)
  }, [entry])
  return url ? <img src={url} alt={dateLabel(entry.day, true)} /> : null
}
export function LocalPhotos({ today }: { today: string }) {
  const {
    data: { owner },
  } = useDiary()
  const [list, show] = useState<Entry[]>([]),
    [day, date] = useState(today),
    [from, before] = useState(''),
    [to, after] = useState(''),
    [split, set] = useState(50)
  const [error, warn] = useState(false),
    [busy, wait] = useState(false)
  useEffect(() => {
    let active = true
    gallery(owner)
      .then((rows) => {
        if (active) show(rows)
      })
      .catch(() => warn(true))
    return () => {
      active = false
    }
  }, [owner])
  const a = list.find((v) => v.day === from) ?? list[0],
    b = list.find((v) => v.day === to) ?? list.at(-1)
  async function save(file: File) {
    if (!day || day > today) return toast('Выберите дату замера')
    if (list.some((x) => x.day === day) && !confirm('Заменить фото за этот день?')) return
    wait(true)
    try {
      const c = await loadPicture(file, 1280)
      const image = await new Promise<Blob>((ok, fail) =>
        c.toBlob((blob) => (blob ? ok(blob) : fail()), 'image/jpeg', 0.84),
      )
      show(await gallery(owner, { day, image }))
      before('')
      after('')
    } catch {
      toast('Не удалось сохранить снимок. Проверьте формат и свободное место.')
    } finally {
      wait(false)
    }
  }
  return (
    <div className="panel stack">
      <h2>До и после</h2>
      <small>
        Фото видны только в этом браузере для этого профиля. Очистка данных приложения удалит снимки.
        Сохраните оригиналы у себя.
      </small>
      {error ? (
        <small>Хранилище недоступно. Откройте приложение в обычном режиме.</small>
      ) : (
        <>
          <div className="grid2">
            <input
              aria-label="Дата фото"
              type="date"
              value={day}
              max={today}
              onChange={(e) => date(e.target.value)}
            />
            <label className="fileButton">
              <Camera />
              {busy ? 'Сохранение…' : 'Добавить фото'}
              <input
                hidden
                disabled={busy}
                type="file"
                accept="image/*"
                onChange={(e) => {
                  const f = e.target.files?.[0]
                  e.target.value = ''
                  if (f) void save(f)
                }}
              />
            </label>
          </div>
          {a && b && (
            <>
              {list.length > 1 && (
                <div className="grid2">
                  {(['До', 'После'] as const).map((label, i) => (
                    <label key={label}>
                      {label}
                      <select
                        value={i ? b.day : a.day}
                        onChange={(e) => (i ? after : before)(e.target.value)}
                      >
                        {list.map((v) => (
                          <option key={v.day} value={v.day}>
                            {v.day.split('-').reverse().join('.')}
                          </option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <div className="comparison">
                <Photo entry={b} />
                {a !== b && (
                  <>
                    <div style={{ clipPath: 'inset(0 ' + (100 - split) + '% 0 0)' }}>
                      <Photo entry={a} />
                    </div>
                    <i style={{ left: split + '%' }}>↔</i>
                    <input
                      aria-label="Сравнить фотографии"
                      type="range"
                      min="0"
                      max="100"
                      value={split}
                      onChange={(e) => set(+e.target.value)}
                    />
                  </>
                )}
              </div>
              {[...new Set([a, b])].map((v) => (
                <button
                  key={v.day}
                  className="danger"
                  onClick={async () => {
                    if (confirm('Удалить фото за ' + dateLabel(v.day, true) + ' с этого устройства?'))
                      try {
                        show(await gallery(owner, { day: v.day }))
                      } catch {
                        toast('Не удалось удалить фото')
                      }
                  }}
                >
                  <Trash2 />
                  Удалить фото · {dateLabel(v.day, true)}
                </button>
              ))}
            </>
          )}
        </>
      )}
    </div>
  )
}
