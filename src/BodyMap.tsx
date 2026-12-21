import { useState } from 'react'
import {
  performedVariants,
  muscles,
  type Muscle,
  type Session,
  type Side,
  type Item,
  type Exercise,
} from './model'
// Adapted from react-native-body-highlighter 3.2.0. See data/anatomy.LICENSE.
import anatomy from '../data/anatomy.json'
const roleColors = { primary: '#c94948', secondary: '#ed9238', neutral: '#c6cada' }
const labels: Partial<Record<string, Muscle>> = {
  chest: 'chest',
  abs: 'abdominals',
  obliques: 'abdominals',
  forearm: 'forearms',
  biceps: 'biceps',
  triceps: 'triceps',
  trapezius: 'traps',
  neck: 'neck',
  adductors: 'adductors',
  quadriceps: 'quadriceps',
  calves: 'calves',
  hamstring: 'hamstrings',
  'lower-back': 'lower back',
  deltoids: 'rearDelt',
}
type Role = keyof typeof roleColors
function role(i: Item, k: Muscle): Role {
  const matches = (a: Muscle[]) => a.includes(k) || (k.endsWith('Delt') && a.includes('shoulders'))
  return matches(i.exercise.primary)
    ? 'primary'
    : matches(i.exercise.secondary)
      ? 'secondary'
      : 'neutral'
}
export function loadRole(items: Item[], zone: Muscle, side?: Side): Role {
  const roles = items
    .filter((i) =>
      i.marks.some((m) => m.done || (!side ? m.left?.done || m.right?.done : m[side]?.done)),
    )
    .map((i) => role(i, zone))
  return roles.includes('primary') ? 'primary' : roles.includes('secondary') ? 'secondary' : 'neutral'
}
const shoulders: [Muscle, string][] = [
  [
    'middleDelt',
    'M220 392C201 382 192 367 195 350Q198 330 221 314Q237 302 253 304C226 319 216 361 220 392Z',
  ],
  ['frontDelt', 'M224 395Q220 331 256 304Q276 306 278 320Q251 330 249 341C246 364 251 368 230 394Z'],
]
function region(slug: string, index: number, right: boolean): Muscle | undefined {
  if (slug === 'upper-back') return index === (right ? 2 : 1) ? 'lats' : 'middle back'
  if (slug === 'gluteal') return index === 0 ? 'abductors' : 'glutes'
  return labels[slug]
}
export function BodyMap({ session, catalog }: { session: Session; catalog: Exercise[] }) {
  // Only expand old, broad shoulder labels for display. Keep the saved snapshot intact.
  const items = performedVariants(session).map((item) => {
    const { exercise } = item
    if (![...exercise.primary, ...exercise.secondary].includes('shoulders')) return item
    const known = catalog.find((e) => e.id === exercise.id)
    if (!known) return item
    const refine = (key: 'primary' | 'secondary') =>
      exercise[key].map((m) =>
        m === 'shoulders' ? (known[key].find((k) => k.endsWith('Delt')) ?? m) : m,
      )
    return {
      ...item,
      exercise: { ...exercise, primary: refine('primary'), secondary: refine('secondary') },
    }
  })
  const active = [...new Set(items.flatMap((i) => [...i.exercise.primary, ...i.exercise.secondary]))]
  const [zone, set] = useState<Muscle>(active[0])
  return (
    <div className="panel stack">
      <h2>Работавшие мышцы</h2>
      <div className="keys">
        <span>
          <i />
          Основные
        </span>
        <span>
          <i />
          Вспомогательные
        </span>
      </div>
      <div className="figures">
        {(['Front', 'Back'] as const).map((view) => {
          const front = view === 'Front'
          function draw(
            d: string,
            k: Muscle | undefined,
            right: boolean | undefined,
            id: string,
            transform?: string,
          ) {
            const side = right === undefined ? undefined : right === front ? 'left' : 'right'
            const state = k ? loadRole(items, k, side) : 'neutral'
            const angle =
              (k === 'chest'
                ? 74
                : k === 'lats' || k === 'middle back'
                  ? 36
                  : k === 'abdominals'
                    ? 0
                    : 14) * (right ? -1 : 1)
            return (
              <g
                key={id}
                transform={transform}
                data-zone={k}
                data-side={side}
                data-role={state}
                style={{ cursor: k ? 'pointer' : 'default' }}
                onClick={() => k && set(k)}
              >
                <path
                  d={d}
                  fill={roleColors[state]}
                  stroke={k && zone === k && state !== 'neutral' ? '#723d31' : '#fafaff'}
                  strokeWidth={k && zone === k ? 3 : 1.6}
                />
                {k && (
                  <>
                    <title>{muscles[k]}</title>
                    <path d={d} pointerEvents="none" fill={'url(#fiber' + view + angle + ')'} />
                  </>
                )}
              </g>
            )
          }
          return (
            <div key={view}>
              <svg
                viewBox={front ? '46 88 636 1262' : '765 88 636 1262'}
                aria-label={front ? 'Вид спереди' : 'Вид сзади'}
              >
                <defs>
                  {[-74, -36, -14, 0, 14, 36, 74].map((a) => (
                    <pattern
                      key={a}
                      id={'fiber' + view + a}
                      width="12"
                      height="70"
                      patternUnits="userSpaceOnUse"
                      patternTransform={'rotate(' + a + ')'}
                    >
                      <path
                        d="M5 0Q1 35 5 70"
                        fill="none"
                        stroke="#fffdea"
                        opacity=".29"
                        strokeWidth="2.4"
                      />
                      <path
                        d="M9 0Q5 35 9 70"
                        fill="none"
                        stroke="#482d24"
                        opacity=".10"
                        strokeWidth="1.5"
                      />
                    </pattern>
                  ))}
                </defs>
                <g
                  stroke="#e4e6f0"
                  fill="#e4e6f0"
                  strokeWidth="16"
                  strokeLinejoin="round"
                  pointerEvents="none"
                >
                  {anatomy[view]
                    .flatMap(({ path }) => Object.values(path).flat())
                    .map((d, i) => (
                      <path key={i} d={d} />
                    ))}
                </g>
                {anatomy[view].flatMap(({ slug, path }) =>
                  front && slug === 'deltoids'
                    ? []
                    : Object.entries(path).flatMap(([half, ds]) =>
                        (ds as string[]).map((d, i) =>
                          draw(
                            d,
                            region(slug, i, half === 'right'),
                            half === 'common' ? undefined : half === 'right',
                            slug + half + i,
                          ),
                        ),
                      ),
                )}
                {front &&
                  shoulders.flatMap(([k, d]) => [
                    draw(d, k, false, k + 'r'),
                    draw(d, k, true, k + 'l', 'translate(728 0) scale(-1 1)'),
                  ])}
              </svg>
              <small>{front ? 'Спереди' : 'Сзади'}</small>
            </div>
          )
        })}
      </div>
      <small>Цвет показывает роль мышцы в движении. Нажмите на зону или её название.</small>
      <div className="chips">
        {active.map((k) => (
          <button key={k} className={zone === k ? 'selected' : ''} onClick={() => set(k)}>
            <i className="dot" style={{ background: roleColors[loadRole(items, k)] }} />
            {muscles[k]}
          </button>
        ))}
      </div>
      <b>{muscles[zone]}</b>
      {loadRole(items, zone) === 'neutral' && <small>Нет отмеченных подходов для этой зоны</small>}
      {items
        .filter((i) => role(i, zone) !== 'neutral')
        .map((i, n) => (
          <span key={n}>
            {i.exercise.name}
            <small>{role(i, zone) === 'primary' ? 'Основная' : 'Вспомогательная'}</small>
          </span>
        ))}
    </div>
  )
}
