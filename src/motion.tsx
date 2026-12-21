import { useLayoutEffect, useRef } from 'react'
import { energy, type Nutrition } from './nutrition'

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function feedback(kind: 'light' | 'success' | 'selection') {
  const app = window.Telegram?.WebApp
  if (!app?.initData || !app.HapticFeedback || reducedMotion()) return
  try {
    if (app.isVersionAtLeast && !app.isVersionAtLeast('6.1')) return
    if (kind === 'selection') app.HapticFeedback.selectionChanged()
    else if (kind === 'success') app.HapticFeedback.notificationOccurred('success')
    else app.HapticFeedback.impactOccurred('light')
  } catch {
    // An unavailable host bridge must never interrupt a diary action.
  }
}

const whole = new Intl.NumberFormat('ru', { maximumFractionDigits: 0, useGrouping: 'always' })
const decimal = new Intl.NumberFormat('ru', { maximumFractionDigits: 1 })

// Keep the final text in the accessibility tree and reserve its width throughout.
export function Counter({ value, fractional = false }: { value: number; fractional?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null)
  const current = useRef(value)
  const format = fractional ? decimal : whole
  useLayoutEffect(() => {
    const node = ref.current!
    const from = current.current
    if (from === value || reducedMotion() || document.hidden) {
      current.current = value
      return
    }
    const start = performance.now()
    let frame = 0
    function update(now: number) {
      const t = Math.max(0, (now - start) / 300)
      if (t >= 1 || reducedMotion() || document.hidden) {
        current.current = value
        delete node.dataset.frame
        return
      }
      current.current = value + (from - value) * (1 - t) ** 3
      node.dataset.frame = format.format(current.current)
      frame = requestAnimationFrame(update)
    }
    update(start)
    return () => {
      cancelAnimationFrame(frame)
      delete node.dataset.frame
    }
  }, [value, format])
  return (
    <span className="counter">
      <span>{format.format(value)}</span>
      <span ref={ref} aria-hidden="true" />
    </span>
  )
}

export const colors = ['#6346f5', '#94a6ff', '#4ecba7']
export function MacroArcs({ value, small = false }: { value: Nutrition; small?: boolean }) {
  const parts = energy(value)
  const total = parts.reduce((a, b) => a + b, 0)
  let offset = 0
  return (
    <svg className="arcs" viewBox="0 0 160 160" aria-label="Доли энергии из БЖУ" aria-hidden={small}>
      <g transform="rotate(-90 80 80)" fill="none" strokeWidth={small ? 18 : 13}>
        <circle cx="80" cy="80" r="70" stroke="#e4e6f3" />
        {!!total &&
          parts.map((n, i) => {
            const start = offset
            const length = (100 * n) / total
            offset += length
            return (
              <circle
                key={i}
                pathLength="100"
                cx="80"
                cy="80"
                r="70"
                stroke={colors[i]}
                strokeDasharray={length + ' ' + (100 - length)}
                strokeDashoffset={-start}
              >
                <title>{Math.round(length)}%</title>
              </circle>
            )
          })}
      </g>
    </svg>
  )
}

// Use the measured button widths so the indicator follows zoom and font changes.
export function useTabIndicator(section: string) {
  const ref = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    const nav = ref.current
    if (!nav) return
    const indicator = nav.querySelector<HTMLElement>('.tabIndicator')!
    const active = nav.querySelector<HTMLElement>('.current')
    indicator.hidden = !active
    if (!active) return
    const place = () => {
      indicator.style.width = active.offsetWidth + 'px'
      indicator.style.height = active.offsetHeight + 'px'
      indicator.style.transform = 'translate(' + active.offsetLeft + 'px,' + active.offsetTop + 'px)'
    }
    place()
    const observer = new ResizeObserver(place)
    observer.observe(nav)
    nav.querySelectorAll('button').forEach((button) => observer.observe(button))
    return () => observer.disconnect()
  }, [section])
  return ref
}
