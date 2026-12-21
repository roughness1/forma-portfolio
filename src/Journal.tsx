import { AppearanceSettings } from './Appearance'
import { useState } from 'react'
import { KeyRound, Copy, RefreshCw } from 'lucide-react'
import { useDiary, send, toast, request, refreshActivity, browserLogin, logout } from './store'
import { dateLabel, timeLabel } from './ui'
import { Water, useToday } from './Water'
export function shift(day: string, n: number) {
  return new Date(Date.parse(day) + n * 86400000).toISOString().slice(0, 10)
}
export const num = (n: number) =>
  n.toLocaleString('ru-RU', { useGrouping: 'always', maximumFractionDigits: 0 })
export function Profile() {
  const { data } = useDiary()
  const today = useToday(data.state.zone)
  const [weight, set] = useState(String(data.state.kg ?? '')),
    [zone, tz] = useState(data.state.zone)
  const [hasKey, has] = useState(data.hasKey),
    [key, show] = useState(''),
    [loading, busy] = useState(false)
  async function change(revoke: boolean) {
    if (hasKey && !confirm('Старый ключ перестанет работать. Продолжить?')) return
    busy(true)
    try {
      const x = await request<{ token?: string }>('key', { revoke })
      data.hasKey = !revoke
      has(!revoke)
      show(x.token || '')
      toast(revoke ? 'Ключ отозван' : 'Ключ создан')
    } catch {
      toast('Проверьте связь')
    } finally {
      busy(false)
    }
  }
  return (
    <div className="narrow stack">
      <div className="row">
        <h1>Профиль</h1>
        {browserLogin && <button onClick={logout}>Выйти</button>}
      </div>
      <div className="panel stack">
        <h2>{data.user || 'Мой профиль'}</h2>
        <label>
          Вес тела, кг
          <input
            placeholder="Не указан"
            inputMode="decimal"
            value={weight}
            onChange={(e) => set(e.target.value)}
          />
        </label>
        <small>
          Для оценки активных калорий силовой тренировки используем 3,5 MET. Изменения веса применятся к
          следующим результатам.
        </small>
        <label>
          Часовой пояс
          <select value={zone} onChange={(e) => tz(e.target.value)}>
            {Array.from(new Set([zone, 'UTC', ...Intl.supportedValuesOf('timeZone')])).map((t) => (
              <option key={t}>{t}</option>
            ))}
          </select>
        </label>
        <button
          className="primary"
          onClick={() => {
            if (
              send({ type: 'profile', kg: weight ? Number(weight.replace(',', '.')) : undefined, zone })
            )
              toast('Профиль обновлён')
          }}
        >
          Сохранить профиль
        </button>
      </div>
      <AppearanceSettings />
      <Water date={today} settings />
      <div className="panel stack">
        <h2>Apple «Здоровье»</h2>
        <p>
          Для импорта шагов и активных калорий создайте ключ и добавьте его в iOS «Команды». Запускайте
          команду на iPhone вручную.
        </p>
        <small>
          Команда отправляет POST на {location.origin}/api/import. Данные разных устройств могут
          дублироваться. Сверьте результат со «Здоровьем».
        </small>
        <button disabled={loading} onClick={() => change(false)}>
          <KeyRound />
          {hasKey ? 'Сменить ключ' : 'Создать ключ импорта'}
        </button>
        {key && (
          <>
            <small>Сохраните ключ сейчас. Повторно его посмотреть нельзя.</small>
            <input readOnly value={key} onClick={(e) => e.currentTarget.select()} />
            <button
              onClick={() =>
                navigator.clipboard
                  .writeText(key)
                  .then(() => toast('Ключ скопирован'))
                  .catch(() => toast('Скопируйте ключ из поля'))
              }
            >
              <Copy />
              Скопировать ключ
            </button>
          </>
        )}
        {hasKey && (
          <button className="danger" disabled={loading} onClick={() => change(true)}>
            Отозвать ключ
          </button>
        )}
        {hasKey && (
          <>
            <button
              className="primary"
              onClick={() =>
                (location.href = 'shortcuts://run-shortcut?name=' + encodeURIComponent('Форма'))
              }
            >
              Запустить команду «Форма»
            </button>
            <small>Если Telegram не откроет команду, запустите её из приложения «Команды».</small>
          </>
        )}
        <button onClick={() => refreshActivity(true)}>
          <RefreshCw />
          Обновить данные
        </button>
        {data.activity.slice(0, 14).map((a) => (
          <div key={a.day}>
            <b>
              {dateLabel(a.day)} · {timeLabel(a.updated, data.state.zone)}
            </b>
            <small>
              Шаги · {a.steps ?? 'Нет данных'} — Активные ккал · {a.kcal ?? 'Нет данных'}
            </small>
          </div>
        ))}
      </div>
    </div>
  )
}
