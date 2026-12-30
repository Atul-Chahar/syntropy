'use client'

import { Columns, Dish, List, Num, Page, Panel, RoundButton, Row, Seg } from '@syntropy/ui/kit'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { addDays, dayName, fmt, iso, parseIso, shortDate, today } from '@/lib/dates'
import { type DayStat, useDayStats } from '@/lib/foodHistory'
import { mondayOf } from '@/lib/training'
import s from './Food.module.css'

/** Close to the target is green. Going over is only a different colour, never an alarm. */
const colour = (d: DayStat) => {
  const r = d.kcal / Math.max(1, d.target)
  return r > 1.1 ? 'yellow' : r >= 0.9 ? 'green' : 'ink'
}

export function FoodHistoryScreen() {
  const router = useRouter()
  const [view, setView] = useState<'week' | 'month'>('month')
  const [back, setBack] = useState(0)
  const t = today()
  const dates = useMemo(() => {
    if (view === 'week') {
      const mon = addDays(mondayOf(t), -back * 7)
      return Array.from({ length: 7 }, (_, i) => addDays(mon, i))
    }
    const b = parseIso(t)
    const y = b.getFullYear()
    const m = b.getMonth() - back
    const n = new Date(y, m + 1, 0).getDate()
    return Array.from({ length: n }, (_, i) => iso(new Date(y, m, i + 1, 12)))
  }, [view, back, t])
  const stats = useDayStats(dates)
  const logged = stats.filter((d) => d.meals && d.date <= t)
  const avg = (k: 'kcal' | 'protein') =>
    logged.length ? logged.reduce((a, d) => a + d[k], 0) / logged.length : 0
  const near = logged.filter((d) => colour(d) === 'green').length
  const first = parseIso(dates[0])
  const open = (d: string) => router.push(d === t ? '/food/' : `/food/?d=${d}`)
  const name =
    view === 'month'
      ? first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' })
      : `${shortDate(dates[0])} to ${shortDate(dates[6])}`

  return (
    <Page title="All days" back={() => router.back()}>
      <Seg
        label="Show"
        options={[
          { value: 'month', label: 'Month' },
          { value: 'week', label: 'Week' },
        ]}
        value={view}
        onChange={(v) => {
          setView(v)
          setBack(0)
        }}
      />
      <Panel>
        <div className={s.months} style={{ margin: '-6px -8px 12px' }}>
          <RoundButton
            kind="plain"
            icon="chevronLeft"
            label="Earlier"
            onClick={() => setBack(back + 1)}
          />
          <h2 className="k-head">{name}</h2>
          <RoundButton
            kind="plain"
            icon="chevronRight"
            label="Later"
            disabled={!back}
            onClick={() => setBack(back - 1)}
          />
        </div>
        {view === 'month' ? (
          <>
            <div className={s.cal}>
              {'MTWTFSS'.split('').map((w, i) => (
                <span key={i} aria-hidden="true">
                  {w}
                </span>
              ))}
              {Array.from({ length: (first.getDay() + 6) % 7 }, (_, i) => (
                <i key={i} />
              ))}
              {stats.map((d) => (
                <button
                  key={d.date}
                  type="button"
                  disabled={d.date > t}
                  aria-label={`${shortDate(d.date)}, ${d.meals ? `${Math.round(d.kcal)} of ${d.target} kcal` : 'nothing logged'}`}
                  onClick={() => open(d.date)}
                >
                  {d.meals ? (
                    <Dish size={42} stroke={4.5} value={d.kcal / d.target} color={colour(d)}>
                      <b className="k-small" style={{ fontWeight: d.date === t ? 760 : 560 }}>
                        {parseIso(d.date).getDate()}
                      </b>
                    </Dish>
                  ) : (
                    <span className="k-small" style={{ fontWeight: d.date === t ? 760 : 430 }}>
                      {parseIso(d.date).getDate()}
                    </span>
                  )}
                </button>
              ))}
            </div>
            <div className={s.key}>
              <span>
                <i style={{ background: 'var(--k-green)' }} />
                Near target
              </span>
              <span>
                <i style={{ background: 'var(--k-ink)' }} />
                Under
              </span>
              <span>
                <i style={{ background: 'var(--k-yellow)' }} />
                Over
              </span>
            </div>
          </>
        ) : (
          <Columns
            label="Calories each day"
            height={150}
            data={stats.map((d, i) => ({ label: 'MTWTFSS'[i], value: d.kcal }))}
          />
        )}
      </Panel>

      <div className={s.facts}>
        <div>
          <Num value={Math.round(avg('kcal'))} size={26} />
          <span className="k-small k-2">kcal a day</span>
        </div>
        <div>
          <Num value={Math.round(avg('protein'))} size={26} />
          <span className="k-small k-2">g protein a day</span>
        </div>
        <div>
          <span>
            <Num value={near} size={26} />
            <span className="k-2"> of {logged.length}</span>
          </span>
          <span className="k-small k-2">days near target</span>
        </div>
      </div>

      {logged.length ? (
        <List label="Days">
          {[...logged].reverse().map((d) => (
            <Row
              key={d.date}
              href={d.date === t ? '/food/' : `/food/?d=${d.date}`}
              title={d.date === t ? 'Today' : `${dayName(d.date)}, ${shortDate(d.date)}`}
              sub={`${Math.round(d.protein)} g protein, ${d.meals} ${d.meals === 1 ? 'meal' : 'meals'}`}
              end={
                <span className="k-small k-2">
                  <b className="k-num" style={{ fontSize: 18, color: 'var(--k-ink)' }}>
                    {fmt(Math.round(d.kcal))}
                  </b>{' '}
                  of {fmt(d.target)}
                </span>
              }
            />
          ))}
        </List>
      ) : null}
    </Page>
  )
}
