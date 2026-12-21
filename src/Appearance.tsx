import { useEffect } from 'react'
import { Check, Sun, Moon, Monitor } from 'lucide-react'
import { defaultLook, type Appearance } from './model'
import { useDiary, send } from './store'
import { unlockSound } from './TrainingExtras'
export function useAppearance(look: Appearance = defaultLook) {
  useEffect(() => {
    const m = window.matchMedia('(prefers-color-scheme: dark)')
    function update() {
      const dark = look.theme === 'dark' || (look.theme === 'system' && m.matches)
      document.documentElement.dataset.theme = dark ? 'dark' : 'light'
      document.documentElement.dataset.accent = look.accent
      const bg = dark ? '#12131c' : '#f6f8fe'
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', bg)
      const tg = window.Telegram?.WebApp
      if (tg?.initData && tg.setHeaderColor && tg.isVersionAtLeast?.('6.9'))
        try {
          tg.setHeaderColor(bg)
        } catch {}
    }
    update()
    m.addEventListener('change', update)
    return () => m.removeEventListener('change', update)
  }, [look.theme, look.accent])
}
export function AppearanceSettings() {
  const { data } = useDiary(),
    look = data.state.appearance ?? defaultLook
  const save = (patch: Partial<Appearance>) =>
    send({ type: 'appearance', appearance: { ...look, ...patch } })
  return (
    <div className="panel stack">
      <h2>Оформление</h2>
      <div className="metricSwitch">
        {(
          [
            ['light', 'Светлая', Sun],
            ['dark', 'Тёмная', Moon],
            ['system', 'Авто', Monitor],
          ] as const
        ).map(([v, label, Icon]) => (
          <button key={v} aria-pressed={look.theme === v} onClick={() => save({ theme: v })}>
            <Icon />
            {label}
          </button>
        ))}
      </div>
      <div className="row swatches">
        {(
          [
            ['violet', 'Фиолетовый', '#5940de'],
            ['mint', 'Мятный', '#087967'],
            ['ocean', 'Синий', '#1060bc'],
            ['rose', 'Розовый', '#b41b68'],
          ] as const
        ).map(([v, label, color]) => (
          <button
            key={v}
            aria-label={label}
            aria-pressed={v === look.accent}
            style={{ background: color }}
            onClick={() => save({ accent: v })}
          >
            {v === look.accent && <Check />}
          </button>
        ))}
      </div>
      <h3>Окончание отдыха</h3>
      <label className="checkLine">
        <input
          type="checkbox"
          checked={look.sound}
          onChange={() => {
            if (!look.sound) unlockSound()
            save({ sound: !look.sound })
          }}
        />
        Звуковой сигнал
      </label>
      <label className="checkLine">
        <input
          type="checkbox"
          checked={look.vibrate}
          onChange={() => save({ vibrate: !look.vibrate })}
        />
        Тактильный отклик
      </label>
      <small>
        Держите приложение открытым. В фоновом режиме или без поддержки устройства сигнал может не
        прозвучать. Уменьшение движения отключает вибрацию.
      </small>
    </div>
  )
}
