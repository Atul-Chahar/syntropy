'use client'

import { Icon } from '@syntropy/ui/kit'
import type { DayStatus } from '@/lib/training'
import s from './WeekStrip.module.css'

const L = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const FULL = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']

export interface StripDay {
  key: string
  weekday: number
  status: DayStatus
  name?: string
  ran?: boolean
}

/** Seven days: what is done, what is today, what is to come. */
export function WeekStrip({
  days,
  value,
  onPick,
  today,
}: {
  days: StripDay[]
  value?: string
  onPick?: (key: string) => void
  today?: string
}) {
  const inner = (d: StripDay) => (
    <>
      <span>{L[d.weekday]}</span>
      <b data-status={d.status} data-ran={d.ran || undefined}>
        {d.status === 'done' ? <Icon name="check" size={18} stroke={3} /> : null}
        {d.status !== 'done' && d.name ? <i /> : null}
      </b>
    </>
  )
  const label = (d: StripDay) =>
    `${FULL[d.weekday]}, ${d.name ?? 'rest'}${d.status === 'done' ? ', done' : d.status === 'missed' ? ', missed' : ''}`
  return (
    <ol className={s.strip} aria-label="Week">
      {days.map((d) => (
        <li key={d.key}>
          {onPick ? (
            <button
              type="button"
              aria-label={label(d)}
              aria-pressed={value === d.key}
              data-today={d.key === today || undefined}
              onClick={() => onPick(d.key)}
            >
              {inner(d)}
            </button>
          ) : (
            <span role="img" aria-label={label(d)} className={s.flat}>
              {inner(d)}
            </span>
          )}
        </li>
      ))}
    </ol>
  )
}
