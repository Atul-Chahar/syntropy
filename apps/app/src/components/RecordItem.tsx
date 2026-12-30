'use client'

import { Icon, Row } from '@syntropy/ui/kit'
import { ExThumb } from '@/components/ExThumb'
import { shortDate } from '@/lib/dates'
import { exTitle } from '@/lib/ex'
import { fmtGain, type RecordMoment } from '@/lib/records'
import { recordWords } from '@/lib/recordWords'

/** One lift's best from one session. `on` shows the date in place of the exercise. */
export function RecordItem({ m, on }: { m: RecordMoment; on?: boolean }) {
  const top = m.events[0]
  return (
    <Row
      lead={
        on ? (
          <Icon name="trophy" size={22} style={{ color: 'var(--k-yellow-text)' }} />
        ) : (
          <ExThumb id={m.exId} size={52} />
        )
      }
      title={on ? shortDate(m.d) : exTitle(m.exId)}
      sub={recordWords(top)}
      end={top.prev > 0 ? fmtGain(top.kind, top.value, top.prev) : undefined}
      chevron={false}
      href={on ? `/workout/summary/?id=${m.workoutId}` : `/records/exercise/?id=${m.exId}`}
    />
  )
}

/** A line small enough for a list row. */
export function Spark({
  points,
  width = 56,
  height = 26,
}: {
  points: number[]
  width?: number
  height?: number
}) {
  if (points.length < 2) return <span style={{ width }} />
  const lo = Math.min(...points)
  const hi = Math.max(...points)
  const xy = points.map((v, i) => [
    3 + (i / (points.length - 1)) * (width - 6),
    hi === lo ? height / 2 : height - 4 - ((v - lo) / (hi - lo)) * (height - 8),
  ])
  const [x, y] = xy[xy.length - 1]
  return (
    <svg width={width} height={height} aria-hidden="true">
      <polyline
        points={xy.map((p) => p.map((v) => v.toFixed(1)).join(',')).join(' ')}
        fill="none"
        stroke="var(--k-ink-3)"
        strokeWidth={2}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={x} cy={y} r={3} fill="var(--k-ink)" />
    </svg>
  )
}
