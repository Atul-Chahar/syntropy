'use client'

import { Icon } from '@syntropy/ui/kit'
import { useEffect, useRef, useState } from 'react'
import { tap } from '@/platform/haptics'
import s from './Workout.module.css'

/** A number you can read from across the gym. Tap it to type, hold a button to run. */
export function BigStep({
  value,
  onChange,
  step,
  min = 0,
  max = 999,
  unit,
  label,
  show,
  size = 56,
}: {
  value: number
  onChange: (v: number) => void
  step: number
  min?: number
  max?: number
  unit: string
  label: string
  /** What to show in place of the bare number. */
  show?: string
  size?: number
}) {
  const [text, setText] = useState<string | null>(null)
  const now = useRef(value)
  now.current = value
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const ran = useRef(false)
  useEffect(() => () => clearTimeout(timer.current), [])
  const to = (v: number) => {
    const n = Math.min(max, Math.max(min, Math.round(v * 100) / 100))
    if (n === now.current) return
    now.current = n
    tap()
    onChange(n)
  }
  // Land on round steps: 71 goes to 72.5, not to 73.5.
  const by = (d: 1 | -1) => {
    const k = now.current / step
    to((d > 0 ? Math.floor(k + 1e-6) + 1 : Math.ceil(k - 1e-6) - 1) * step)
  }
  const hold = (d: 1 | -1) => {
    ran.current = false
    let wait = 380
    const run = () => {
      ran.current = true
      by(d)
      wait = Math.max(70, wait * 0.8)
      timer.current = setTimeout(run, wait)
    }
    timer.current = setTimeout(run, wait)
  }
  const btn = (d: 1 | -1) => (
    <button
      type="button"
      className={s.stepBtn}
      aria-label={`${d > 0 ? 'More' : 'Less'} ${label}`}
      disabled={d > 0 ? value >= max : value <= min}
      onPointerDown={() => hold(d)}
      onPointerUp={() => clearTimeout(timer.current)}
      onPointerLeave={() => clearTimeout(timer.current)}
      onPointerCancel={() => clearTimeout(timer.current)}
      onContextMenu={(e) => e.preventDefault()}
      onClick={() => {
        if (!ran.current) by(d)
        ran.current = false
      }}
    >
      <Icon name={d > 0 ? 'plus' : 'minus'} size={26} stroke={2.4} />
    </button>
  )
  const shown = text ?? show ?? String(value)
  return (
    <div className={s.big} role="group" aria-label={label}>
      {btn(-1)}
      <label className={s.bigMid}>
        <input
          className="k-num"
          style={{
            fontSize: shown.length > 5 ? size * 0.55 : shown.length > 4 ? size * 0.84 : size,
          }}
          inputMode="decimal"
          enterKeyHint="done"
          aria-label={`${label}, ${unit}`}
          value={shown}
          onFocus={(e) => {
            setText(String(value))
            const el = e.currentTarget
            requestAnimationFrame(() => el.select())
          }}
          onChange={(e) =>
            setText(
              e.target.value
                .replace(',', '.')
                .replace(/[^\d.-]/g, '')
                .slice(0, 6),
            )
          }
          onBlur={() => {
            const n = Number.parseFloat(text ?? '')
            if (Number.isFinite(n)) to(n)
            setText(null)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter') e.currentTarget.blur()
            if (e.key === 'ArrowUp') by(1)
            if (e.key === 'ArrowDown') by(-1)
          }}
        />
        <span>{unit}</span>
      </label>
      {btn(1)}
    </div>
  )
}
