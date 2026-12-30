'use client'

import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import {
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
  useEffect,
  useId,
  useMemo,
  useRef,
} from 'react'
import { Icon, type IconName } from '../icons/Icon'
import { cx } from '../link'
import s from './Controls.module.css'
import { project, quick, settle } from './motion'

export type Option<T extends string> = { value: T; label: string; icon?: IconName }

/** One of a few, side by side. */
export function Seg<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: Option<T>[]
  value: T
  onChange: (v: T) => void
  label: string
}) {
  const id = useId()
  return (
    <div className={s.seg} role="group" aria-label={label}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={s.segItem}
          aria-pressed={o.value === value}
          onClick={() => onChange(o.value)}
        >
          {o.value === value ? (
            <motion.span layoutId={id} className={s.thumb} transition={quick} />
          ) : null}
          <span>{o.label}</span>
        </button>
      ))}
    </div>
  )
}

/** Pick one or several from many. */
export function Chips<T extends string>({
  options,
  value,
  onToggle,
  label,
  scroll,
  raised,
}: {
  options: Option<T>[]
  value: T | T[] | null
  onToggle: (v: T) => void
  label: string
  scroll?: boolean
  /** Set when the chips sit on a sheet or panel instead of the ground. */
  raised?: boolean
}) {
  const on = (v: T) => (Array.isArray(value) ? value.includes(v) : value === v)
  return (
    <div
      className={cx(s.chips, scroll && s.scroll, raised && s.onRaised)}
      role="group"
      aria-label={label}
    >
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          className={s.chip}
          aria-pressed={on(o.value)}
          onClick={() => onToggle(o.value)}
        >
          {o.icon ? <Icon name={o.icon} size={17} stroke={2} /> : null}
          {o.label}
        </button>
      ))}
    </div>
  )
}

export function Toggle({
  checked,
  onChange,
  label,
}: {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      className={s.toggle}
      onClick={() => onChange(!checked)}
    >
      <span />
    </button>
  )
}

export function Field({
  label,
  hint,
  error,
  suffix,
  raised,
  hideLabel,
  ...input
}: InputHTMLAttributes<HTMLInputElement> & {
  label: string
  hint?: ReactNode
  error?: string
  suffix?: string
  raised?: boolean
  hideLabel?: boolean
}) {
  const id = useId()
  return (
    <div className={s.field}>
      <label htmlFor={id} className={hideLabel ? 'k-sr' : undefined}>
        {label}
      </label>
      <div className={s.inputWrap}>
        <input
          id={id}
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-d` : undefined}
          {...input}
          className={cx(s.input, raised && s.raised)}
        />
        {suffix ? <span className={s.suffix}>{suffix}</span> : null}
      </div>
      {error || hint ? (
        <span id={`${id}-d`} className={error ? s.error : s.hint}>
          {error ?? hint}
        </span>
      ) : null}
    </div>
  )
}

export function TextBox({
  label,
  hideLabel,
  raised,
  ...rest
}: TextareaHTMLAttributes<HTMLTextAreaElement> & {
  label: string
  hideLabel?: boolean
  raised?: boolean
}) {
  const id = useId()
  return (
    <div className={s.field}>
      <label htmlFor={id} className={hideLabel ? 'k-sr' : undefined}>
        {label}
      </label>
      <textarea id={id} {...rest} className={cx(s.input, raised && s.raised)} />
    </div>
  )
}

const tidy = (v: number) => Math.round(v * 1000) / 1000

export function Stepper({
  value,
  onChange,
  min = 0,
  max = 999,
  step = 1,
  display,
  label,
}: {
  value: number
  onChange: (v: number) => void
  min?: number
  max?: number
  step?: number
  display?: string
  label: string
}) {
  const to = (v: number) => onChange(tidy(Math.min(max, Math.max(min, v))))
  return (
    <div className={s.step} role="group" aria-label={label}>
      <button
        type="button"
        className={s.stepBtn}
        aria-label={`Less ${label}`}
        disabled={value <= min}
        onClick={() => to(value - step)}
      >
        <Icon name="minus" size={20} stroke={2.2} />
      </button>
      <span className={s.stepVal} aria-live="polite">
        {display ?? value}
      </span>
      <button
        type="button"
        className={s.stepBtn}
        aria-label={`More ${label}`}
        disabled={value >= max}
        onClick={() => to(value + step)}
      >
        <Icon name="plus" size={20} stroke={2.2} />
      </button>
    </div>
  )
}

const GAP = 13

/**
 * A ruler you push with a thumb. It keeps the finger's speed on release and lands on a mark;
 * `onTick` fires on every mark passed, for haptics.
 */
export function Dial({
  value,
  onChange,
  min,
  max,
  step,
  big = 5,
  label,
  format = String,
  onTick,
}: {
  value: number
  onChange: (v: number) => void
  min: number
  max: number
  step: number
  /** A labelled mark every `big` steps. */
  big?: number
  label: string
  format?: (v: number) => string
  onTick?: () => void
}) {
  const n = Math.round((max - min) / step)
  const at = (v: number) => -((v - min) / step) * GAP
  const x = useMotionValue(at(value))
  const held = useRef(false)
  const last = useRef(Math.round((value - min) / step))
  const run = useRef<ReturnType<typeof animate> | null>(null)
  const cb = useRef({ onChange, onTick })
  cb.current = { onChange, onTick }

  useEffect(() => {
    const i = Math.round((value - min) / step)
    if (i === last.current) return
    last.current = i
    run.current?.stop()
    run.current = animate(x, -i * GAP, settle)
  }, [value, min, step, x])

  useEffect(
    () =>
      x.on('change', (v) => {
        if (!held.current) return
        const i = Math.max(0, Math.min(n, Math.round(-v / GAP)))
        if (i === last.current) return
        last.current = i
        cb.current.onTick?.()
        cb.current.onChange(tidy(min + i * step))
      }),
    [x, n, min, step],
  )

  const grab = useRef({ x: 0, from: 0, t: 0, v: 0, px: 0 })
  const now = Math.round((value - min) / step)
  // Only the marks near the needle are in the page.
  const lo = Math.max(0, now - 26)
  const hi = Math.min(n, now + 26)
  const ticks = useMemo(() => Array.from({ length: hi - lo + 1 }, (_, i) => lo + i), [lo, hi])
  const nudge = (d: number) => onChange(tidy(Math.min(max, Math.max(min, value + d * step))))
  const tx = useTransform(x, (v) => v)

  return (
    <div
      className={s.dial}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={format(value)}
      onKeyDown={(e) => {
        const d = {
          ArrowRight: 1,
          ArrowUp: 1,
          ArrowLeft: -1,
          ArrowDown: -1,
          PageUp: big,
          PageDown: -big,
        }[e.key]
        if (d) {
          e.preventDefault()
          nudge(d)
        }
      }}
      onPointerDown={(e) => {
        run.current?.stop()
        held.current = true
        e.currentTarget.setPointerCapture(e.pointerId)
        grab.current = { x: e.clientX, from: x.get(), t: e.timeStamp, v: 0, px: e.clientX }
      }}
      onPointerMove={(e) => {
        if (!held.current || !e.currentTarget.hasPointerCapture(e.pointerId)) return
        const g = grab.current
        const dt = Math.max(1, e.timeStamp - g.t)
        g.v = 0.7 * (((e.clientX - g.px) / dt) * 1000) + 0.3 * g.v
        g.px = e.clientX
        g.t = e.timeStamp
        let to = g.from + e.clientX - g.x
        const end = -n * GAP
        if (to > 0) to *= 0.35
        if (to < end) to = end + (to - end) * 0.35
        x.set(to)
      }}
      onPointerUp={(e) => {
        const g = grab.current
        const v = e.timeStamp - g.t > 60 ? 0 : g.v
        const rest = x.get() + project(v, 0.994)
        const i = Math.max(0, Math.min(n, Math.round(-rest / GAP)))
        run.current = animate(x, -i * GAP, {
          type: 'spring',
          bounce: 0,
          duration: v ? 0.6 : 0.25,
          velocity: v,
          onComplete: () => {
            held.current = false
          },
        })
      }}
      onPointerCancel={() => {
        run.current = animate(x, -last.current * GAP, quick)
      }}
    >
      <motion.div className={s.dialTrack} style={{ x: tx }}>
        {ticks.map((i) => (
          <span key={i}>
            <span className={s.tick} data-big={i % big === 0} style={{ left: i * GAP }} />
            {i % big === 0 ? (
              <span className={s.tickLabel} style={{ left: i * GAP }}>
                {format(tidy(min + i * step))}
              </span>
            ) : null}
          </span>
        ))}
      </motion.div>
      <span className={s.needle} />
    </div>
  )
}
