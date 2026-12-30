'use client'

import {
  Button,
  Columns,
  Empty,
  LineChart,
  List,
  Num,
  Page,
  Panel,
  Row,
  Section,
  Seg,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { ExThumb } from '@/components/ExThumb'
import { RecordItem, Spark } from '@/components/RecordItem'
import { addDays, DAY_MS, daysBetween, parseIso, relDay, shortDate, today } from '@/lib/dates'
import {
  allRecords,
  type ExerciseRecords,
  exerciseRecords,
  groupMoments,
  predictWeight,
} from '@/lib/records'
import { exTitle, mondayOf } from '@/lib/training'
import { useTraining } from '@/stores'
import s from './You.module.css'

const WEEKS = 12
const n1 = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

/** Every lift's best, and the latest ones. */
export function RecordsScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const { byEx, moments } = useMemo(() => allRecords(S), [S])
  const [more, setMore] = useState(false)
  const t = today()
  const month = moments.filter((e) => e.d.slice(0, 7) === t.slice(0, 7)).length
  const weeks = useMemo(() => {
    const start = addDays(mondayOf(t), -(WEEKS - 1) * 7)
    return Array.from({ length: WEEKS }, (_, i) => {
      const from = addDays(start, i * 7)
      const to = addDays(from, 7)
      return { from, n: moments.filter((m) => m.d >= from && m.d < to).length }
    })
  }, [moments, t])
  const lifts = useMemo(() => {
    const last = (r: ExerciseRecords) => r.events[r.events.length - 1]?.d ?? ''
    return byEx
      .filter((r) => r.sessions > 0)
      .sort((a, b) => last(b).localeCompare(last(a)) || b.sessions - a.sessions)
  }, [byEx])

  return (
    <Page title="Records" back={() => router.back()}>
      {moments.length ? (
        <>
          <Panel style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <Num value={month} size={56} />
              <p className="k-2" style={{ margin: 0 }}>
                new {month === 1 ? 'best' : 'bests'} this month, {moments.length} in all
              </p>
            </div>
            <Columns
              label="New bests in each of the last twelve weeks"
              height={72}
              data={weeks.map((w, i) => ({
                label: i === WEEKS - 1 ? 'now' : i % 3 ? '' : shortDate(w.from),
                value: w.n,
                on: i === WEEKS - 1,
              }))}
            />
          </Panel>
          <Section title="Latest">
            <List inset={66} label="Latest bests">
              {moments.slice(0, more ? 30 : 6).map((m) => (
                <RecordItem key={`${m.workoutId}-${m.exId}`} m={m} />
              ))}
            </List>
            {more || moments.length <= 6 ? null : (
              <Button block onClick={() => setMore(true)}>
                Show more
              </Button>
            )}
          </Section>
        </>
      ) : (
        <Empty
          title="Nothing to beat yet"
          action={
            <Button kind="solid" href="/plan/">
              See this week
            </Button>
          }
        >
          The first time you do a lift sets the mark. Beat it next time and it shows up here.
        </Empty>
      )}
      {lifts.length ? (
        <Section title="All your lifts">
          <List inset={66} label="All your lifts">
            {lifts.map((r) => {
              const best = r.repsOnly ? r.best.reps : r.best.e1rm
              return (
                <Row
                  key={r.exId}
                  lead={<ExThumb id={r.exId} size={52} />}
                  title={exTitle(r.exId)}
                  sub={
                    best?.set && !r.repsOnly
                      ? `${n1(best.set.w)} kg for ${best.set.r}`
                      : `${best?.value ?? 0} reps`
                  }
                  end={
                    <Spark
                      points={r.points
                        .map((p) => (r.repsOnly ? p.reps : p.e1rm))
                        .filter((v): v is number => v != null)
                        .slice(-10)}
                    />
                  }
                  href={`/records/exercise/?id=${r.exId}`}
                  chevron={false}
                />
              )
            })}
          </List>
        </Section>
      ) : null}
    </Page>
  )
}

type Range = 'm3' | 'y1' | 'all'

/** One lift: its curve, its bests, and what you could lift for any number of reps. */
export function LiftRecordsScreen() {
  const router = useRouter()
  const id = useSearchParams().get('id') ?? ''
  const S = useTraining((t) => t.S)
  const r = useMemo(() => exerciseRecords(S, id), [S, id])
  const [range, setRange] = useState<Range>('all')
  const name = exTitle(id)
  if (!r)
    return (
      <Page title={name} back={() => router.back()}>
        <Empty
          title="Not done yet"
          action={
            <Button kind="solid" href={`/exercise/guide/?ex=${id}`}>
              See how it is done
            </Button>
          }
        >
          The first time sets the mark. After that, every best is kept here.
        </Empty>
      </Page>
    )
  const from = range === 'm3' ? addDays(today(), -91) : range === 'y1' ? addDays(today(), -365) : ''
  const pts = r.points
    .filter((p) => p.d >= from)
    .map((p) => ({ d: p.d, y: r.repsOnly ? p.reps : p.e1rm }))
    .filter((p): p is { d: string; y: number } => !!p.y)
  const best = r.repsOnly ? r.best.reps : r.best.e1rm
  const long = daysBetween(r.first, today())
  const moments = groupMoments(r.events).reverse()
  const most = r.points.reduce((a, p) => ((p.reps ?? 0) > (a.reps ?? 0) ? p : a), r.points[0])
  const top = Math.max(r.repMax[0]?.w ?? 0, r.best.e1rm?.value ?? 0) || 1
  const tile = (label: string, value: number, unit: string, note?: string) => (
    <Panel key={label}>
      <span className="k-small k-2">{label}</span>
      <span>
        <Num value={value} decimals={Number.isInteger(value) ? 0 : 1} size={26} /> {unit}
      </span>
      {note ? <span className="k-small k-2">{note}</span> : null}
    </Panel>
  )
  return (
    <Page
      title={name}
      back={() => router.back()}
      foot={
        <>
          <Button kind="solid" size="l" grow href={`/stats/?id=${id}`}>
            Where it is heading
          </Button>
          <Button size="l" href={`/exercise/guide/?ex=${id}`}>
            How to
          </Button>
        </>
      }
    >
      <div>
        <p className={s.big}>
          <Num
            value={best?.value ?? 0}
            decimals={!r.repsOnly && best && !Number.isInteger(best.value) ? 1 : 0}
            size={64}
          />
          <span>{r.repsOnly ? 'reps' : 'kg once'}</span>
        </p>
        <p className="k-2" style={{ margin: '2px 0 0' }}>
          {r.repsOnly
            ? `Your most, on ${shortDate(best?.d ?? r.last)}`
            : best?.set
              ? `Worked out from ${n1(best.set.w)} kg for ${best.set.r} on ${shortDate(best.d)}`
              : ''}
        </p>
      </div>
      <Panel style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        {pts.length > 1 ? (
          <LineChart
            label={`${name} over ${pts.length} sessions, from ${n1(pts[0].y)} to ${n1(pts[pts.length - 1].y)} ${r.repsOnly ? 'reps' : 'kg'}`}
            height={168}
            data={pts.map((p, i) => ({
              x: (parseIso(p.d).getTime() - Date.now()) / DAY_MS,
              y: p.y,
              label: i === 0 || i === pts.length - 1 ? shortDate(p.d) : undefined,
            }))}
            format={(v) => (r.repsOnly ? `${Math.round(v)} reps` : `${Math.round(v)} kg`)}
          />
        ) : (
          <p className="k-2" style={{ margin: 0 }}>
            {pts.length ? 'Only one session in this time.' : 'No sessions in this time.'}
          </p>
        )}
        {long > 91 ? (
          <Seg
            label="How far back"
            options={[
              { value: 'm3', label: '3 months' },
              { value: 'y1', label: 'A year' },
              { value: 'all', label: 'All' },
            ]}
            value={range}
            onChange={setRange}
          />
        ) : null}
      </Panel>
      <div className={s.two}>
        {r.best.weight && !r.repsOnly
          ? tile(
              'Heaviest',
              r.best.weight.value,
              'kg',
              `${r.best.weight.set ? `for ${r.best.weight.set.r}, ` : ''}${shortDate(r.best.weight.d)}`,
            )
          : null}
        {tile('Most reps', most?.reps ?? 0, '', most ? shortDate(most.d) : undefined)}
        {r.best.volume && !r.repsOnly
          ? tile(
              'Most in a session',
              Math.round(r.best.volume.value),
              'kg',
              shortDate(r.best.volume.d),
            )
          : null}
        {tile('Sessions', r.sessions, '', `since ${shortDate(r.first)}`)}
      </div>
      {r.repMax.length ? (
        <Section title="Your best for each number of reps">
          <Panel>
            {r.repMax.map((m) => {
              const could = r.best.e1rm ? predictWeight(r.best.e1rm.value, m.reps) : 0
              return (
                <div key={m.reps} className={s.reps}>
                  <span>
                    <b className="k-num">{m.reps}</b> <small>{m.reps === 1 ? 'rep' : 'reps'}</small>
                  </span>
                  <span
                    aria-hidden="true"
                    style={{
                      position: 'relative',
                      height: 8,
                      borderRadius: 4,
                      background: 'var(--k-fill)',
                    }}
                  >
                    {could > m.w ? (
                      <span
                        style={{
                          position: 'absolute',
                          inset: 0,
                          right: `${100 - Math.min(100, (could / top) * 100)}%`,
                          borderRadius: 4,
                          background: 'var(--k-coach)',
                          opacity: 0.35,
                        }}
                      />
                    ) : null}
                    <span
                      style={{
                        position: 'absolute',
                        inset: 0,
                        right: `${100 - Math.min(100, (m.w / top) * 100)}%`,
                        borderRadius: 4,
                        background: 'var(--k-ink)',
                      }}
                    />
                  </span>
                  <span style={{ textAlign: 'right', minWidth: 104 }}>
                    <b className="k-num">{n1(m.w)} kg</b>
                    {could > m.w + 0.4 ? <small> or {n1(could)}</small> : null}
                  </span>
                </div>
              )
            })}
            {r.repMax.some(
              (m) => r.best.e1rm && predictWeight(r.best.e1rm.value, m.reps) > m.w + 0.4,
            ) ? (
              <p className="k-small k-2" style={{ margin: '8px 0 0' }}>
                The second number is what your strongest set says you could do.
              </p>
            ) : null}
          </Panel>
        </Section>
      ) : null}
      {moments.length ? (
        <Section title="Each time you beat it">
          <List label="Each time you beat it">
            {moments.slice(0, 12).map((m) => (
              <RecordItem key={m.workoutId} m={m} on />
            ))}
          </List>
        </Section>
      ) : (
        <p className="k-2" style={{ margin: 0 }}>
          Last done {relDay(r.last).toLowerCase()}. Beat any of these next time and it shows up
          here.
        </p>
      )}
    </Page>
  )
}
