'use client'

import { Button, Empty, Icon, List, Page, Panel, Row, Section } from '@syntropy/ui/kit'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { iso, monthShort, parseIso, today, weekdayName } from '@/lib/dates'
import { allRecords } from '@/lib/records'
import { clock } from '@/lib/run'
import { workoutMinutes } from '@/lib/training'
import { useRuns, useTraining } from '@/stores'
import s from './Summary.module.css'

type Item = {
  id: string
  d: string
  t: number
  kind: 'lift' | 'run'
  title: string
  sub: string
  bests: number
  href: string
}
const MONTH = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
]

/** Every session and run, month by month. */
export function HistoryScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const runs = useRuns((r) => r.runs)
  const [months, setMonths] = useState(3)
  const items = useMemo<Item[]>(() => {
    const n = new Map<string, number>()
    for (const m of allRecords(S).moments) n.set(m.workoutId, (n.get(m.workoutId) ?? 0) + 1)
    return [
      ...S.workouts.map((w): Item => {
        const sets = w.entries.reduce((a, e) => a + e.sets.filter((x) => x.done).length, 0)
        return {
          id: w.id,
          d: w.d,
          t: w.start || parseIso(w.d).getTime(),
          kind: 'lift',
          title: w.name,
          sub: `${workoutMinutes(w)} minutes, ${sets} sets`,
          bests: n.get(w.id) ?? 0,
          href: `/workout/summary/?id=${w.id}`,
        }
      }),
      ...runs.map(
        (r): Item => ({
          id: r.id,
          d: r.d,
          t: r.start,
          kind: 'run',
          title: `${(r.meters / 1000).toFixed(1)} km run`,
          sub: clock(r.sec),
          bests: 0,
          href: `/run/?id=${r.id}`,
        }),
      ),
    ].sort((a, b) => b.t - a.t)
  }, [S, runs])
  const by = useMemo(() => {
    const m = new Map<string, Item[]>()
    for (const i of items) {
      const k = i.d.slice(0, 7)
      m.set(k, [...(m.get(k) ?? []), i])
    }
    return [...m]
  }, [items])

  return (
    <Page title="History" back={() => router.back()}>
      {items.length ? null : (
        <Empty
          title="Nothing here yet"
          action={
            <Button kind="solid" href="/plan/">
              See this week
            </Button>
          }
        >
          Every session and run you finish is kept here.
        </Empty>
      )}
      {by.slice(0, months).map(([k, list]) => (
        <Section
          key={k}
          title={`${MONTH[Number(k.slice(5)) - 1]}${k.slice(0, 4) === today().slice(0, 4) ? '' : ` ${k.slice(0, 4)}`}`}
        >
          <Panel>
            <Month month={k} items={list} />
          </Panel>
          <List inset={62} label={`Sessions in ${MONTH[Number(k.slice(5)) - 1]}`}>
            {list.map((i) => (
              <Row
                key={i.id}
                lead={
                  <span className={s.day}>
                    <b className="k-num">{Number(i.d.slice(8))}</b>
                    <small>{weekdayName(i.d).slice(0, 3)}</small>
                  </span>
                }
                title={i.title}
                sub={i.sub}
                end={
                  i.bests ? (
                    <span
                      role="img"
                      aria-label={`${i.bests} new ${i.bests === 1 ? 'best' : 'bests'}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 5,
                        color: 'var(--k-yellow-text)',
                      }}
                    >
                      <Icon name="trophy" size={18} />
                      {i.bests}
                    </span>
                  ) : undefined
                }
                href={i.href}
              />
            ))}
          </List>
        </Section>
      ))}
      {by.length > months ? (
        <Button block onClick={() => setMonths(months + 3)}>
          Earlier months
        </Button>
      ) : null}
    </Page>
  )
}

function Month({ month, items }: { month: string; items: Item[] }) {
  const first = parseIso(`${month}-01`)
  const days = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate()
  const lead = (first.getDay() + 6) % 7
  const kinds = new Map<string, Set<string>>()
  for (const i of items) kinds.set(i.d, (kinds.get(i.d) ?? new Set()).add(i.kind))
  return (
    <div
      className={s.month}
      role="img"
      aria-label={`Active on ${kinds.size} days in ${monthShort(`${month}-01`)}`}
    >
      {['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d, i) => (
        <span key={i} className={s.wd}>
          {d}
        </span>
      ))}
      {Array.from({ length: lead }, (_, i) => (
        <i key={i} />
      ))}
      {Array.from({ length: days }, (_, i) => {
        const d = iso(new Date(first.getFullYear(), first.getMonth(), i + 1, 12))
        const k = kinds.get(d)
        return (
          <span
            key={d}
            className="k-num"
            data-kind={k ? (k.size > 1 ? 'both' : [...k][0]) : undefined}
            data-today={d === today()}
          >
            {i + 1}
          </span>
        )
      })}
    </div>
  )
}
