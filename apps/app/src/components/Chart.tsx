'use client'

import { useId } from 'react'

export type XY = { x: number; y: number }

const W = 300

/** A quiet line: what happened, and optionally what is likely next with its range. */
export function LineChart({
  data,
  dots = [],
  next = [],
  band = [],
  labels,
  label,
  format,
  height = 116,
  color = '#FFD98A',
}: {
  data: XY[]
  dots?: XY[]
  /** The forecast, drawn dashed from the last point. */
  next?: XY[]
  band?: { x: number; lo: number; hi: number }[]
  /** Under the left end, the right end, and (with a forecast) the last known point. */
  labels: [string, string, string?]
  /** The whole chart in words. */
  label: string
  format: (v: number) => string
  height?: number
  color?: string
}) {
  const id = useId()
  const all = [...data, ...dots, ...next]
  const xs = all.map((p) => p.x)
  const ys = [...all.map((p) => p.y), ...band.flatMap((b) => [b.lo, b.hi])]
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const pad = (Math.max(...ys) - Math.min(...ys)) * 0.12 || 1
  const y0 = Math.min(...ys) - pad
  const y1 = Math.max(...ys) + pad
  const X = (x: number) => 4 + ((x - x0) / (x1 - x0 || 1)) * (W - 8)
  const Y = (y: number) => height - ((y - y0) / (y1 - y0)) * height
  const path = (ps: XY[]) =>
    ps.map((p, i) => `${i ? 'L' : 'M'}${X(p.x).toFixed(1)} ${Y(p.y).toFixed(1)}`).join('')
  const tail = data[data.length - 1]
  const end = next[next.length - 1]
  return (
    <figure style={{ margin: 0 }} role="img" aria-label={label}>
      <div style={{ display: 'flex', gap: 8 }}>
        <svg
          viewBox={`0 0 ${W} ${height}`}
          preserveAspectRatio="none"
          style={{ flex: 1, minWidth: 0, height, overflow: 'visible' }}
          aria-hidden="true"
        >
          <defs>
            <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0" stopColor={color} stopOpacity="0.22" />
              <stop offset="1" stopColor={color} stopOpacity="0" />
            </linearGradient>
          </defs>
          {band.length ? (
            <path
              d={`${path(band.map((b) => ({ x: b.x, y: b.hi })))}${path(
                [...band].reverse().map((b) => ({ x: b.x, y: b.lo })),
              ).replace('M', 'L')}Z`}
              fill={color}
              opacity="0.13"
            />
          ) : null}
          {data.length > 1 ? (
            <path
              d={`${path(data)}L${X(tail.x)} ${height}L${X(data[0].x)} ${height}Z`}
              fill={`url(#${id})`}
            />
          ) : null}
          {dots.map((p, i) => (
            <path
              key={i}
              d={`M${X(p.x)} ${Y(p.y)}h0`}
              stroke="rgba(255,255,255,0.32)"
              strokeWidth="4"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ))}
          <path
            d={path(data)}
            fill="none"
            stroke={color}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            vectorEffect="non-scaling-stroke"
          />
          {next.length && tail ? (
            <path
              d={path([tail, ...next])}
              fill="none"
              stroke={color}
              strokeWidth="2"
              strokeDasharray="2 6"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
          {tail ? (
            <path
              d={`M${X(tail.x)} ${Y(tail.y)}h0`}
              stroke="#FFFFFF"
              strokeWidth="8"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          ) : null}
        </svg>
        <div
          className="sy-mono"
          aria-hidden="true"
          style={{
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'space-between',
            fontSize: 10.5,
            color: 'var(--sy-ink-dim)',
            textAlign: 'right',
          }}
        >
          <span>{format(y1 - pad)}</span>
          <span>{format(y0 + pad)}</span>
        </div>
      </div>
      <div
        className="sy-mono"
        aria-hidden="true"
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          fontSize: 10.5,
          color: 'var(--sy-ink-dim)',
          marginTop: 8,
        }}
      >
        <span>{labels[0]}</span>
        {labels[2] && end ? <span>{labels[2]}</span> : null}
        <span>{labels[1]}</span>
      </div>
    </figure>
  )
}

/** A bar for each day or week, with the target as a dashed line. */
export function Bars({
  data,
  goal,
  label,
  color = '#FFD98A',
  height = 84,
}: {
  data: { label: string; value: number; on?: boolean }[]
  goal?: number
  label: string
  color?: string
  height?: number
}) {
  const max = Math.max(goal ?? 0, ...data.map((d) => d.value), 1)
  return (
    <figure style={{ margin: 0 }} role="img" aria-label={label}>
      <div
        aria-hidden="true"
        style={{ position: 'relative', display: 'flex', alignItems: 'flex-end', gap: 5, height }}
      >
        {goal ? (
          <span
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: (goal / max) * height,
              borderTop: '1px dashed rgba(255,255,255,0.3)',
            }}
          />
        ) : null}
        {data.map((d, i) => (
          <span
            key={i}
            style={{
              flex: 1,
              height: Math.max(3, (d.value / max) * height),
              borderRadius: 5,
              background: d.value ? color : 'rgba(255,255,255,0.08)',
              opacity: d.on === false ? 0.45 : 1,
            }}
          />
        ))}
      </div>
      <div
        className="sy-mono"
        aria-hidden="true"
        style={{ display: 'flex', gap: 5, marginTop: 7, fontSize: 9.5, color: 'var(--sy-ink-dim)' }}
      >
        {data.map((d, i) => (
          <span key={i} style={{ flex: 1, textAlign: 'center', minWidth: 0 }}>
            {d.label}
          </span>
        ))}
      </div>
    </figure>
  )
}
