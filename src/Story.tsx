import { useEffect, useState } from 'react'
import { Share2, Download } from 'lucide-react'
import { Sheet, totalTime, qty, exercises } from './ui'
import { request, toast } from './store'
import { trainingStats } from './insights'
import type { History } from './model'

export function Story({ list, month }: { list: History[]; month?: string }) {
  const [open, show] = useState(false)
  const [image, set] = useState('')
  const [busy, wait] = useState(false)
  const tg = window.Telegram?.WebApp
  const native = !!tg?.initData && tg.isVersionAtLeast?.('7.8') && !!tg.shareToStory
  const [url, ready] = useState('')
  const [created, time] = useState(0)
  const stats = trainingStats(list)
  const total = list.reduce((n, h) => n + h.ms, 0)
  const title = month ? 'Мой месяц' : 'Моя тренировка'
  const date = month
    ? new Date(month + '-01T12:00:00').toLocaleDateString('ru', { month: 'long', year: 'numeric' })
    : list[0]?.date.split('-').reverse().join('.')
  useEffect(() => {
    if (!open) return
    const c = document.createElement('canvas')
    c.width = 1080
    c.height = 1920
    const ctx = c.getContext('2d')!
    const g = ctx.createLinearGradient(0, 0, 1080, 1800)
    g.addColorStop(0, '#a7f5de')
    g.addColorStop(0.52, '#e1eaff')
    g.addColorStop(1, '#c7afff')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, 1080, 1920)
    ctx.strokeStyle = '#ffffff74'
    ctx.lineWidth = 7
    for (let i = 0; i < 9; i++) {
      ctx.beginPath()
      ctx.ellipse(950, 410, 180 + 31 * i, 440 + 16 * i, 0.65, 0, Math.PI * 2)
      ctx.stroke()
    }
    function text(t: string, x: number, y: number, sz: number, color = '#151527', width = 900) {
      ctx.fillStyle = color
      ctx.font = '750 ' + sz + 'px "Adwaita Sans", sans-serif'
      ctx.fillText(t, x, y, width)
    }
    text('ФОРМА    /    ' + date.toUpperCase(), 76, 246, 43)
    text(title, 76, 439, 112)
    const count = month
      ? stats.count
      : list[0].items.filter((i) => i.marks.some((m) => m.done || m.left?.done || m.right?.done)).length
    text(String(count), 66, 823, 335, '#5635e4')
    text(
      (month ? qty(count, 'тренировка', 'тренировки', 'тренировок') + ' за месяц' : exercises(count))
        .split(' ')
        .slice(1)
        .join(' '),
      82,
      911,
      57,
    )
    const lines = [
      [
        stats.partial ? 'Полных / частичных' : 'Полных подходов',
        String(stats.sets) + (stats.partial ? ' / ' + stats.partial : ''),
      ],
      ['Время', totalTime(total)],
      ['Тоннаж', stats.volume == null ? '—' : stats.volume.toLocaleString('ru') + ' кг'],
      ['Чаще всего', stats.muscles[0]?.name || '—'],
    ]
    lines.forEach(([a, b], i) => {
      const y = 1020 + i * 156
      ctx.fillStyle = '#ffffffcb'
      ctx.beginPath()
      ctx.roundRect(68, y, 944, 137, 42)
      ctx.fill()
      text(a, 106, y + 84, 40, '#55556f', 390)
      ctx.textAlign = 'right'
      text(b, 969, y + 87, 54, '#151527', 465)
      ctx.textAlign = 'left'
    })
    set(c.toDataURL('image/jpeg', 0.87))
  }, [open, date, title, total, stats.sets, stats.count, stats.volume, stats.muscles[0]?.name])
  if (!list.length) return null
  async function story() {
    if (!native) return
    if (url && Date.now() - created < 540000) {
      try {
        tg?.shareToStory?.(url)
      } catch {
        toast('Сохраните изображение и откройте истории Telegram')
      }
      return
    }
    wait(true)
    try {
      const r = await request<{ path: string }>('story', { jpeg: image.split(',')[1] })
      ready(new URL(r.path, location.origin).href)
      time(Date.now())
    } catch {
      toast('Не удалось подготовить историю. Можно скачать картинку.')
    } finally {
      wait(false)
    }
  }
  async function share() {
    try {
      const bytes = Uint8Array.from(atob(image.split(',')[1]), (x) => x.charCodeAt(0))
      await navigator.share({ files: [new File([bytes], 'forma.jpg', { type: 'image/jpeg' })] })
    } catch (e) {
      if ((e as Error).name !== 'AbortError') toast('Сохраните изображение и отправьте вручную')
    }
  }
  return (
    <>
      <button onClick={() => show(true)}>
        <Share2 />
        {month ? 'Итоги месяца' : 'Карточка для истории'}
      </button>
      {open && (
        <Sheet
          title={title}
          close={() => {
            show(false)
            set('')
            ready('')
          }}
        >
          {image && (
            <div className="stack">
              <img className="storyPreview" src={image} alt="Карточка результатов для публикации" />
              {native && (
                <>
                  <small>
                    Для Telegram создадим доступную по ссылке на 10 минут копию этой карточки. Публикацию
                    подтвердите в редакторе историй.
                  </small>
                  <button className="primary" disabled={busy} onClick={story}>
                    {busy
                      ? 'Подготовка…'
                      : url
                        ? 'Открыть редактор Telegram'
                        : 'Подготовить для Telegram Stories'}
                  </button>
                </>
              )}
              {typeof navigator.share === 'function' && (
                <button onClick={share}>Поделиться изображением</button>
              )}
              <a className="fileButton" download="forma.jpg" href={image}>
                <Download />
                Сохранить картинку
              </a>
            </div>
          )}
        </Sheet>
      )}
    </>
  )
}
