import { useState, useEffect, lazy, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import {
  LayoutGrid,
  Dumbbell,
  Utensils,
  History,
  UserRound,
  CloudOff,
  LoaderCircle,
  ChartNoAxesCombined,
} from 'lucide-react'
import './style.css'
import './motion.css'
import './extras.css'
import { useRestAlarm } from './TrainingExtras'
import { useAppearance } from './Appearance'
const Analytics = lazy(() => import('./Analytics').then((m) => ({ default: m.Analytics })))
import { feedback, useTabIndicator } from './motion'
import { Home } from './Home'
import { Programs } from './Programs'
import { Workout, Summary, Timeline } from './Workout'
const Food = lazy(() => import('./Food').then((m) => ({ default: m.Food })))
import { Profile } from './Journal'
import { useDiary, load, retry, clearPending, params, copyProgram, demo } from './store'
import { Sheet, type Page, type Go } from './ui'
const tabs = [
  ['home', 'Дневник', LayoutGrid],
  ['programs', 'Программы', Dumbbell],
  ['food', 'Питание', Utensils],
  ['history', 'История', History],
  ['analytics', 'Аналитика', ChartNoAxesCombined],
] as const
function App() {
  const { data, failed, pending, labels, message, authNeeded, signedOut } = useDiary()
  useRestAlarm(authNeeded ? undefined : data?.state)
  useAppearance(authNeeded ? undefined : data?.state.appearance)
  const [page, set] = useState<Page>('home'),
    [id, focus] = useState(''),
    [copy, prompt] = useState(params.get('copy')),
    [sending, wait] = useState(false)
  const section = page === 'workout' ? 'home' : page === 'summary' ? 'history' : page
  const nav = useTabIndicator(data && !authNeeded ? section : '')
  const [finished, celebrate] = useState(false)
  const go: Go = (p, i) => {
    celebrate(page === 'workout' && p === 'summary')
    set(p)
    focus(i || '')
    window.scrollTo(0, 0)
  }
  useEffect(() => {
    void load()
  }, [])
  if (authNeeded)
    return (
      <main className="center stack">
        <section className="loginCard panel stack">
          <img src="/mark.svg" width="60" alt="" />
          <h1>Форма</h1>
          <p>{signedOut || 'Ваши тренировки, питание и вода в одном дневнике.'}</p>
          <a className="primary big fileButton" href="/api/auth/start">
            Войти через Telegram
          </a>
          <small>
            Выберите тот же аккаунт, что и в боте. Для закрытого дневника сначала активируйте
            приглашение.
          </small>
        </section>
      </main>
    )
  if (!data)
    return (
      <main className="center stack">
        <img src="/mark.svg" width="56" alt="" />
        <h2>Форма</h2>
        {failed ? (
          <>
            <p>{failed}</p>
            <button onClick={load}>Повторить</button>
          </>
        ) : (
          <LoaderCircle className="spin" />
        )}
      </main>
    )
  return (
    <>
      <div className="top">
        <header className="container">
          <button className="brand plain" onClick={() => go('home')}>
            <img src="/mark.svg" alt="" />
            Форма
          </button>
          <nav ref={nav} aria-label="Разделы">
            <span className="tabIndicator" aria-hidden="true" />
            {tabs.map(([p, t, Icon]) => (
              <button
                key={p}
                aria-current={p === section ? 'page' : undefined}
                onClick={() => {
                  if (p !== section) feedback('selection')
                  go(p)
                }}
                className={p === section ? 'current' : ''}
              >
                <Icon />
                {t}
              </button>
            ))}
          </nav>
          <button
            className={'profile ' + (page === 'profile' ? 'current' : '')}
            aria-label="Профиль"
            onClick={() => go('profile')}
          >
            <span>{data.user || 'Профиль'}</span>
            <b>{data.user?.trim()?.[0] || <UserRound />}</b>
          </button>
        </header>
      </div>
      {(failed || pending > 0) && (
        <div className={'sync ' + (failed ? 'error' : '')}>
          {failed ? (
            <>
              <CloudOff />
              {failed} Не сохранено · {labels} ({pending})<button onClick={retry}>Повторить</button>
              <button onClick={clearPending}>Отменить</button>
            </>
          ) : (
            <>Сохранение · {pending}</>
          )}
        </div>
      )}
      <main className="container" key={page + id}>
        {page === 'home' ? (
          <Home go={go} />
        ) : page === 'programs' ? (
          <Programs />
        ) : page === 'workout' ? (
          data.state.session ? (
            <Workout go={go} />
          ) : data.history.length ? (
            <Summary go={go} id={data.history[0].id} />
          ) : (
            <Home go={go} />
          )
        ) : page === 'summary' ? (
          <Summary go={go} id={id} finished={finished} />
        ) : page === 'food' ? (
          <Suspense fallback={<LoaderCircle className="spin" />}>
            <Food day={id} />
          </Suspense>
        ) : page === 'analytics' ? (
          <Suspense fallback={<LoaderCircle className="spin" />}>
            <Analytics go={go} />
          </Suspense>
        ) : page === 'profile' ? (
          <Profile />
        ) : (
          <Timeline go={go} />
        )}
      </main>
      {message && (
        <div role="status" className="toast">
          {message}
        </div>
      )}
      {copy && (
        <Sheet title="Скопировать программу?" close={() => prompt(null)}>
          <div className="stack">
            <p>В ваших программах появится независимая копия шаблона. Активная программа сохранится.</p>
            <button
              disabled={sending}
              className="primary"
              onClick={async () => {
                wait(true)
                if (await copyProgram(copy)) {
                  prompt(null)
                  go('programs')
                }
                wait(false)
              }}
            >
              Добавить в программы
            </button>
          </div>
        </Sheet>
      )}
    </>
  )
}
if (!demo && window.Telegram?.WebApp.initData) {
  const tg = window.Telegram?.WebApp
  tg?.ready()
  tg?.expand()
}
createRoot(document.getElementById('root')!).render(<App />)
function fitKeyboard() {
  const viewport = window.visualViewport
  if (!viewport) return
  document.documentElement.style.setProperty('--available', Math.max(180, viewport.height - 28) + 'px')
  if (document.activeElement?.matches('input,textarea'))
    document.activeElement.scrollIntoView({ block: 'center' })
}
window.visualViewport?.addEventListener('resize', fitKeyboard)
