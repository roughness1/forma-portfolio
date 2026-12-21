import { useState } from 'react'
import { sideMark, type Plan, type SetResult, type Side } from './model'
import { dateLabel, sideNames } from './ui'

export type ProgressEntry = { date: string; marks: SetResult[] }
type Metric = 'weight' | 'value'
const format = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 3 })

// Compare each metric independently. An unmarked side is a gap, even if its partner was completed.
function maximum(entry: ProgressEntry, metric: Metric, side?: Side) {
  let best: number | undefined
  for (const result of entry.marks) {
    if (result.section) continue
    const m = side ? sideMark(result, side) : result
    const n = m[metric]
    if (m.done && n != null && (best == null || n > best)) best = n
  }
  return best
}

function scale(values: number[], metric: Metric) {
  const low = Math.min(...values)
  const high = Math.max(...values)
  const minStep = metric === 'weight' ? 0.25 : 1
  const raw = Math.max(minStep, (high - low) / 3)
  const power = 10 ** Math.floor(Math.log10(raw))
  const step =
    [1, 2, 2.5, 5]
      .map((n) => n * power)
      .find((n) => n >= raw && (metric === 'weight' || Number.isInteger(n))) ?? 10 * power
  const start = Math.max(0, Math.floor(low / step) * step - (high === low ? step : 0))
  const count = Math.max(2, Math.ceil((high - start) / step))
  return {
    ticks: Array.from({ length: count + 1 }, (_, i) => start + i * step),
    y: (n: number) => 144 - (124 * (n - start)) / (step * count),
  }
}

export function ProgressChart({
  rows,
  kind,
  page,
  go,
}: {
  rows: ProgressEntry[]
  kind: Plan['kind']
  page: number
  go: (page: number) => void
}) {
  const long = rows.length > 5
  const entries = [...(long ? rows.slice(page * 5, page * 5 + 5) : rows)].reverse()
  const paired = kind === 'side'
  const timed = kind === 'time'
  const tracks: { side?: Side; color: string }[] = paired
    ? [
        { side: 'left', color: 'var(--violet)' },
        { side: 'right', color: 'var(--second)' },
      ]
    : [{ color: 'var(--violet)' }]
  const hasWeight = rows.some((entry) => tracks.some((t) => maximum(entry, 'weight', t.side) != null))
  const [metric, setMetric] = useState<Metric>(hasWeight && !timed ? 'weight' : 'value')
  const [selected, select] = useState(entries.length - 1)
  const active = Math.min(selected, entries.length - 1)
  const unit = metric === 'weight' ? 'кг' : timed ? 'сек' : 'повт.'
  const series = tracks.map((track) => ({
    ...track,
    values: entries.map((entry) => maximum(entry, metric, track.side)),
  }))
  const numbers = series.flatMap((t) => t.values).filter((n) => n != null)
  const { ticks, y } = scale(numbers.length ? numbers : [0], metric)
  const axis = Math.max(44, ...ticks.map((t) => 9 * format.format(t).length))
  const start = axis + 24
  const x = (i: number) =>
    start + (286 - start) * (entries.length === 1 ? 0.5 : i / (entries.length - 1))
  const label = (v?: number) => (v == null ? '—' : format.format(v) + ' ' + unit)
  const overview = long
    ? tracks.map((t) => ({ ...t, points: [...rows].reverse().map((e) => maximum(e, metric, t.side)) }))
    : []
  const all = overview.flatMap((t) => t.points).filter((n) => n != null)
  const low = Math.min(...all),
    high = Math.max(...all)
  const px = (i: number) => 6 + (i * 308) / (rows.length - 1)
  const py = (n: number) => (high === low ? 30 : 54 - ((n - low) * 48) / (high - low))
  const pos = rows.length - 1 - page * 5
  return (
    <section className="progressChart" aria-label="График прогресса">
      {long && all.length > 0 && (
        <>
          <div className="row">
            <small>{dateLabel(rows.at(-1)!.date, true)}</small>
            <small>{dateLabel(rows[0].date, true)}</small>
          </div>
          <div className="spark">
            <svg viewBox="0 0 320 60" aria-hidden="true">
              <rect
                x={px(Math.max(0, pos - 4)) - 5}
                y={0}
                width={px(pos) - px(Math.max(0, pos - 4)) + 10}
                height={60}
                rx={6}
                fill="var(--violet)"
                opacity=".14"
              />
              {overview.map(({ color, points }) => (
                <g key={color} fill={color}>
                  {points.map((n, i) =>
                    n == null ? null : (
                      <g key={i}>
                        {points[i - 1] != null && (
                          <line
                            x1={px(i - 1)}
                            x2={px(i)}
                            y1={py(points[i - 1]!)}
                            y2={py(n)}
                            stroke={color}
                            strokeWidth={1.6}
                          />
                        )}
                        <circle cx={px(i)} cy={py(n)} r={points.length > 60 ? 1 : 2} />
                      </g>
                    ),
                  )}
                </g>
              ))}
            </svg>
            <input
              type="range"
              aria-label="Тренировка за период"
              min={0}
              max={rows.length - 1}
              value={pos - entries.length + 1 + active}
              onChange={(e) => {
                const offset = rows.length - 1 - Number(e.target.value)
                const p = Math.floor(offset / 5)
                go(p)
                select(Math.min(5, rows.length - 5 * p) - 1 - (offset % 5))
              }}
            />
          </div>
        </>
      )}
      {long && (
        <div className="row chartPages">
          <button
            disabled={(page + 1) * 5 >= rows.length}
            onClick={() => {
              go(page + 1)
              select(4)
            }}
          >
            Раньше
          </button>
          <small>
            {page * 5 + 1}–{Math.min(rows.length, page * 5 + 5)} из {rows.length}
          </small>
          <button
            disabled={!page}
            onClick={() => {
              go(page - 1)
              select(4)
            }}
          >
            Позже
          </button>
        </div>
      )}
      <div className="metricSwitch">
        {(['weight', 'value'] as const).map((m) => (
          <button key={m} aria-pressed={metric === m} onClick={() => setMetric(m)}>
            {m === 'weight' ? 'Вес' : timed ? 'Время' : 'Повторы'}
          </button>
        ))}
      </div>
      {numbers.length ? (
        <>
          <small>Максимум за тренировку · {dateLabel(entries[active].date, long)}</small>
          <div className="chartValues" aria-live="polite">
            {series.map(({ color, side, values }) => (
              <div key={side ?? 'both'}>
                {side && (
                  <small>
                    <i style={{ background: color }} />
                    {sideNames[side]}
                  </small>
                )}
                <strong>{label(values[active])}</strong>
              </div>
            ))}
          </div>
          <div className="chartPlot">
            <svg viewBox="0 0 320 182" aria-hidden="true">
              <rect x={x(active) - 23} y="4" width="46" height="154" rx="14" fill="#e7e1ff" />
              {ticks.map((n) => (
                <g key={n}>
                  <text x={axis} y={y(n) + 4} textAnchor="end">
                    {format.format(n)}
                  </text>
                  <line
                    x1={axis + 8}
                    x2="306"
                    y1={y(n)}
                    y2={y(n)}
                    stroke="#d4d7e9"
                    strokeDasharray="3 4"
                  />
                </g>
              ))}
              {series.map(({ values, color }, k) => (
                <g key={color} fill={color}>
                  {values.map((n, i) => {
                    const prev = values[i - 1]
                    if (n == null || prev == null) return null
                    return (
                      <line
                        key={i}
                        x1={x(i - 1)}
                        x2={x(i)}
                        y1={y(prev)}
                        y2={y(n)}
                        stroke={color}
                        strokeWidth="3"
                        strokeDasharray={k ? '6 5' : undefined}
                      />
                    )
                  })}
                  {values.map(
                    (n, i) =>
                      n != null && (
                        <circle
                          key={i}
                          cx={x(i)}
                          cy={y(n)}
                          r={
                            (i === active ? 7 : 5) + (paired && !k && n === series[1].values[i] ? 4 : 0)
                          }
                          stroke="white"
                          strokeWidth="2"
                        />
                      ),
                  )}
                </g>
              ))}
              {entries.map(({ date }, i) => (
                <text
                  key={i}
                  className={i === active ? 'chosen' : ''}
                  textAnchor="middle"
                  x={x(i)}
                  y="176"
                >
                  {date.slice(8) + '.' + date.slice(5, 7)}
                </text>
              ))}
            </svg>
            {entries.map(({ date }, i) => (
              <button
                key={i}
                style={{
                  left: (x(i) / 320) * 100 + '%',
                  width: Math.min(20, 66 / (entries.length - 1)) + '%',
                }}
                aria-pressed={active === i}
                aria-label={
                  dateLabel(date, true) +
                  ' · ' +
                  series
                    .map(({ side, values }) => (side ? sideNames[side] + ' ' : '') + label(values[i]))
                    .join(', ')
                }
                onClick={() => select(i)}
              />
            ))}
          </div>
        </>
      ) : (
        <small>
          {metric === 'weight' ? 'Вес не указан' : timed ? 'Время не указано' : 'Повторы не указаны'}
        </small>
      )}
    </section>
  )
}
