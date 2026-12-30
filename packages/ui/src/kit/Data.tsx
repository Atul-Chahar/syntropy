'use client'

import { animate, motion, useMotionValue, useTransform } from 'motion/react'
import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react'
import { cx } from '../link'
import s from './Data.module.css'
import { settle } from './motion'

const show = (v: number, d: number) =>
  v.toLocaleString('en-IN', { minimumFractionDigits: d, maximumFractionDigits: d })

/** A number that counts to its new value. */
export function Num({
  value,
  decimals = 0,
  size,
  className,
  style,
}: {
  value: number
  decimals?: number
  size?: number
  className?: string
  style?: CSSProperties
}) {
  const mv = useMotionValue(value)
  useEffect(() => {
    const c = animate(mv, value, { type: 'spring', bounce: 0, duration: 0.6 })
    return () => c.stop()
  }, [value, mv])
  const text = useTransform(mv, (v) => show(v, decimals))
  return (
    <motion.span className={cx('k-num', className)} style={{ fontSize: size, ...style }}>
      {text}
    </motion.span>
  )
}

export type Tone = 'ink' | 'coach' | 'blue' | 'yellow' | 'red' | 'green' | 'sky'
export const tone = (t: Tone) => `var(--k-${t})`

export function Bar({
  value,
  color = 'ink',
  height = 8,
  label,
}: {
  /** 0..1 */
  value: number
  color?: Tone
  height?: number
  label?: string
}) {
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <div
      className={s.bar}
      style={{ '--h': `${height}px` } as CSSProperties}
      role={label ? 'progressbar' : undefined}
      aria-label={label}
      aria-valuenow={label ? Math.round(v * 100) : undefined}
    >
      <motion.span
        initial={false}
        animate={{ width: `${v * 100}%` }}
        transition={{ type: 'spring', bounce: 0, duration: 0.7 }}
        style={{ background: tone(color) }}
      />
    </div>
  )
}

/** One macro: how much, out of how much, and a bar. */
export function Macro({
  name,
  value,
  target,
  color,
}: {
  name: string
  value: number
  target?: number
  color: Tone
}) {
  return (
    <div className={s.macro}>
      <span className="k-small k-2">{name}</span>
      <span className={s.macroTop}>
        <Num value={Math.round(value)} size={20} />
        <span className="k-tiny k-2">{target ? `of ${Math.round(target)} g` : 'g'}</span>
      </span>
      {target ? (
        <Bar value={value / target} color={color} height={6} label={`${name}, share of target`} />
      ) : null}
    </div>
  )
}

export function Shimmer({
  w = '100%',
  h = 16,
  r = 8,
}: {
  w?: number | string
  h?: number
  r?: number
}) {
  return (
    <span
      aria-hidden="true"
      className={s.shimmer}
      style={{ width: w, height: h, borderRadius: r }}
    />
  )
}

export type Pt = { x: number; y: number; label?: string }

/**
 * A line over time. Touch it to read a day. A dashed continuation shows a forecast, with a soft
 * band for how sure it is.
 */
export function LineChart({
  data,
  dots,
  forecast,
  band,
  goal,
  height = 170,
  color = 'ink',
  format = (v) => show(v, 1),
  onPick,
  at: fixed,
  label,
}: {
  data: Pt[]
  /** Raw points drawn faintly behind the line. */
  dots?: Pt[]
  forecast?: Pt[]
  band?: { x: number; lo: number; hi: number }[]
  goal?: number
  height?: number
  color?: Tone
  format?: (v: number) => string
  onPick?: (p: Pt | null) => void
  /** Marks one x, such as the week a slider points at. */
  at?: number
  label: string
}) {
  const box = useRef<SVGSVGElement>(null)
  const [w, setW] = useState(320)
  const [pick, setPick] = useState<Pt | null>(null)
  useEffect(() => {
    if (!box.current) return
    const o = new ResizeObserver(([e]) => setW(e.contentRect.width || 320))
    o.observe(box.current)
    return () => o.disconnect()
  }, [])
  const g = useMemo(() => {
    const all = [...data, ...(dots ?? []), ...(forecast ?? [])]
    const ys = [
      ...all.map((p) => p.y),
      ...(band ?? []).flatMap((b) => [b.lo, b.hi]),
      ...(goal == null ? [] : [goal]),
    ]
    if (!ys.length) return null
    const x0 = Math.min(...all.map((p) => p.x))
    const x1 = Math.max(...all.map((p) => p.x))
    let y0 = Math.min(...ys)
    let y1 = Math.max(...ys)
    const pad = (y1 - y0 || Math.abs(y1) * 0.1 || 1) * 0.12
    y0 -= pad
    y1 += pad
    const X = (x: number) => 4 + ((x - x0) / (x1 - x0 || 1)) * (w - 8)
    const Y = (y: number) => 10 + (1 - (y - y0) / (y1 - y0)) * (height - 34)
    // Monotone curve, so the line never invents a peak.
    const path = (pts: Pt[]) => {
      if (!pts.length) return ''
      const q = pts.map((p) => [X(p.x), Y(p.y)])
      if (q.length === 1) return `M${q[0][0]} ${q[0][1]}h.01`
      const m = q.map((_, i) => {
        if (i === 0 || i === q.length - 1) {
          const [a, b] = i === 0 ? [q[0], q[1]] : [q[i - 1], q[i]]
          return (b[1] - a[1]) / (b[0] - a[0] || 1)
        }
        const l = (q[i][1] - q[i - 1][1]) / (q[i][0] - q[i - 1][0] || 1)
        const r = (q[i + 1][1] - q[i][1]) / (q[i + 1][0] - q[i][0] || 1)
        return l * r <= 0 ? 0 : (2 * l * r) / (l + r)
      })
      let d = `M${q[0][0].toFixed(1)} ${q[0][1].toFixed(1)}`
      for (let i = 1; i < q.length; i++) {
        const h = (q[i][0] - q[i - 1][0]) / 3
        d += `C${(q[i - 1][0] + h).toFixed(1)} ${(q[i - 1][1] + m[i - 1] * h).toFixed(1)} ${(q[i][0] - h).toFixed(1)} ${(q[i][1] - m[i] * h).toFixed(1)} ${q[i][0].toFixed(1)} ${q[i][1].toFixed(1)}`
      }
      return d
    }
    return { X, Y, path }
  }, [data, dots, forecast, band, goal, height, w])

  const at = (clientX: number) => {
    const r = box.current?.getBoundingClientRect()
    if (!r || !g) return
    const all = [...data, ...(forecast ?? [])]
    const px = clientX - r.left
    let best = all[0]
    for (const p of all) if (Math.abs(g.X(p.x) - px) < Math.abs(g.X(best.x) - px)) best = p
    setPick(best)
    onPick?.(best)
  }
  const end = () => {
    setPick(null)
    onPick?.(null)
  }
  const tail = data.at(-1)
  const marked =
    fixed == null
      ? pick
      : [...(tail ? [tail] : []), ...(forecast ?? [])].reduce<Pt | null>(
          (a, p) => (!a || Math.abs(p.x - fixed) < Math.abs(a.x - fixed) ? p : a),
          null,
        )
  const ahead = marked && tail && marked.x > tail.x ? 'var(--k-coach)' : tone(color)
  return (
    <svg
      ref={box}
      className={s.chart}
      height={height}
      role="img"
      aria-label={label}
      onPointerDown={(e) => at(e.clientX)}
      onPointerMove={(e) => (e.pressure > 0 || e.pointerType === 'mouse') && at(e.clientX)}
      onPointerUp={end}
      onPointerLeave={end}
      onPointerCancel={end}
    >
      {g ? (
        <>
          {goal != null ? (
            <g>
              <line
                x1={0}
                x2={w}
                y1={g.Y(goal)}
                y2={g.Y(goal)}
                stroke="var(--k-ink-3)"
                strokeWidth={1.5}
                strokeDasharray="1 6"
                strokeLinecap="round"
              />
              <text x={0} y={g.Y(goal) - 7} fontSize={12.5} fill="var(--k-ink-2)">
                Goal {format(goal)}
              </text>
            </g>
          ) : null}
          {band && band.length > 1 ? (
            <path
              d={`M${band.map((b) => `${g.X(b.x)} ${g.Y(b.hi)}`).join('L')}L${[...band]
                .reverse()
                .map((b) => `${g.X(b.x)} ${g.Y(b.lo)}`)
                .join('L')}Z`}
              fill="var(--k-coach)"
              opacity={0.16}
            />
          ) : null}
          {(dots ?? []).map((p, i) => (
            <circle
              key={i}
              cx={g.X(p.x)}
              cy={g.Y(p.y)}
              r={2.4}
              fill="var(--k-ink-3)"
              opacity={0.45}
            />
          ))}
          <motion.path
            d={g.path(data)}
            fill="none"
            stroke={tone(color)}
            strokeWidth={3}
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0 }}
            animate={{ pathLength: 1 }}
            transition={{ duration: 0.7, ease: [0.3, 0, 0, 1] }}
          />
          {forecast && tail ? (
            <path
              d={g.path([tail, ...forecast])}
              fill="none"
              stroke="var(--k-coach)"
              strokeWidth={3}
              strokeLinecap="round"
              strokeDasharray="0.1 8"
            />
          ) : null}
          {tail && marked !== tail ? (
            <circle
              cx={g.X(tail.x)}
              cy={g.Y(tail.y)}
              r={5.5}
              fill={tone(color)}
              stroke="var(--k-surface)"
              strokeWidth={3}
            />
          ) : null}
          {marked ? (
            <g>
              <line
                x1={g.X(marked.x)}
                x2={g.X(marked.x)}
                y1={0}
                y2={height - 20}
                stroke="var(--k-line)"
                strokeWidth={2}
              />
              <circle
                cx={g.X(marked.x)}
                cy={g.Y(marked.y)}
                r={7}
                fill={ahead}
                stroke="var(--k-surface)"
                strokeWidth={3}
              />
            </g>
          ) : null}
          {data[0]?.label ? (
            <text x={0} y={height - 2} fontSize={12.5} fill="var(--k-ink-2)">
              {data[0].label}
            </text>
          ) : null}
          {(forecast?.at(-1) ?? tail)?.label && data.length > 1 ? (
            <text x={w} y={height - 2} fontSize={12.5} textAnchor="end" fill="var(--k-ink-2)">
              {(forecast?.at(-1) ?? tail)?.label}
            </text>
          ) : null}
        </>
      ) : null}
    </svg>
  )
}

/** A few bars with names under them: days, weeks. */
export function Columns({
  data,
  height = 96,
  color = 'ink',
  goal,
  label,
}: {
  data: { label: string; value: number; on?: boolean }[]
  height?: number
  color?: Tone
  goal?: number
  label: string
}) {
  const top = Math.max(goal ?? 0, ...data.map((d) => d.value), 1)
  return (
    <div className={s.bars} role="img" aria-label={label}>
      {data.map((d, i) => (
        <span key={i} className={s.barCol}>
          <span style={{ height, width: '100%', display: 'grid', placeItems: 'end center' }}>
            <motion.i
              initial={{ height: 4 }}
              animate={{ height: Math.max(4, (d.value / top) * height) }}
              transition={{ ...settle, delay: i * 0.02 }}
              style={{ background: d.on === false || !d.value ? undefined : tone(color) }}
            />
          </span>
          <span className="k-tiny k-2">{d.label}</span>
        </span>
      ))}
    </div>
  )
}

/** A ring for one share of a whole. */
export function Dish({
  value,
  size = 64,
  stroke = 7,
  color = 'ink',
  children,
  label,
}: {
  value: number
  size?: number
  stroke?: number
  color?: Tone
  children?: React.ReactNode
  label?: string
}) {
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const v = Math.max(0, Math.min(1, value || 0))
  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      style={{
        position: 'relative',
        width: size,
        height: size,
        flexShrink: 0,
        display: 'grid',
        placeItems: 'center',
      }}
    >
      <svg
        width={size}
        height={size}
        style={{ position: 'absolute', transform: 'rotate(-90deg)' }}
        aria-hidden="true"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke="var(--k-fill-2)"
          strokeWidth={stroke}
        />
        <motion.circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={tone(color)}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={c}
          initial={{ strokeDashoffset: c }}
          animate={{ strokeDashoffset: c * (1 - v) }}
          transition={{ type: 'spring', bounce: 0, duration: 0.8 }}
          opacity={v ? 1 : 0}
        />
      </svg>
      <span style={{ position: 'relative' }}>{children}</span>
    </span>
  )
}
