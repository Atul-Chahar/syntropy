'use client'

import {
  Bar,
  Button,
  Chips,
  Empty,
  LineChart,
  List,
  Num,
  Page,
  Panel,
  RoundButton,
  Row,
  Section,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { type CSSProperties, useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { ExThumb } from '@/components/ExThumb'
import { DAY_MS, iso, shortDate } from '@/lib/dates'
import { EX } from '@/lib/ex'
import { type Forecast, forecastLift, milestone } from '@/lib/forecast'
import { SLOT_INFO, slotOf } from '@/lib/plan'
import { predictWeight } from '@/lib/records'
import { clock, runOutlook } from '@/lib/run'
import { stepFor } from '@/lib/session'
import { exTitle } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { useRuns, useTraining } from '@/stores'
import type { TrainingState } from '@/stores/training'
import s from './You.module.css'

/** The big lifts first, then by how often they were done. */
export function liftsOf(S: TrainingState): { id: string; n: number }[] {
  const n = new Map<string, number>()
  for (const w of S.workouts)
    for (const e of w.entries)
      if (e.sets.some((x) => x.done && x.w > 0)) n.set(e.id, (n.get(e.id) ?? 0) + 1)
  const big = (id: string) =>
    (SLOT_INFO[slotOf(id)]?.compound ? 1 : 0) + (EX[id]?.eq === 'barbell' ? 0.5 : 0)
  return [...n].map(([id, k]) => ({ id, n: k })).sort((a, b) => big(b.id) - big(a.id) || b.n - a.n)
}
/** The reps the plan asks for, so the forecast speaks about sets you do. */
export const repsFor = (S: TrainingState, id: string) =>
  Math.min(12, S.routines.flatMap((r) => r.ex).find((e) => e.id === id)?.reps ?? 5)
export const roundTo = (v: number, step: number) => Math.round(v / step) * step

function why(f: Forecast, S: TrainingState): string {
  const since = Date.now() - 28 * DAY_MS
  const week =
    S.workouts.filter((w) => w.start > since && w.entries.some((e) => e.id === f.exId)).length / 4
  const often = week >= 1.6 ? 'twice a week' : week >= 0.6 ? 'once a week' : 'more often'
  if (f.trend === 'up')
    return week < 0.6
      ? 'You do this less than once a week now. Do it every week and the shaded range is where you land.'
      : `Keep doing it ${often} and the shaded range is where you should land.`
  if (f.trend === 'down')
    return 'This one is slipping. Usually that is food or sleep, not effort. Tell me what changed.'
  return 'This one has stood still for a while. A new rep range or one more set a week often gets it moving.'
}

/** Where each lift is heading: slide ahead week by week. */
export function ForecastScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const runs = useRuns((r) => r.runs)
  const q = useSearchParams().get('id')
  const lifts = useMemo(() => {
    const all = liftsOf(S)
    return {
      ready: all.flatMap(({ id }) => {
        const f = forecastLift(S, id, 8)
        return f ? [f] : []
      }),
      soon: all.filter((x) => x.n < 4).slice(0, 4),
    }
  }, [S])
  const [id, setId] = useState(q)
  const [week, setWeek] = useState(8)
  const f = lifts.ready.find((x) => x.exId === id) ?? lifts.ready[0]
  const run = useMemo(() => runOutlook(runs), [runs])
  const ahead = useMemo(
    () =>
      lifts.ready
        .flatMap((x) => {
          const reps = repsFor(S, x.exId)
          const m = milestone(x, reps)
          return m ? [{ id: x.exId, reps, ...m }] : []
        })
        .slice(0, 6),
    [lifts, S],
  )

  if (!f)
    return (
      <Page title="Heading for" back={() => router.back()}>
        <Empty
          title="Not yet"
          action={
            <Button kind="solid" href="/plan/">
              See this week
            </Button>
          }
        >
          Do a lift four times and I can tell you where it is going.
        </Empty>
        {lifts.soon.length ? <Soon list={lifts.soon} /> : null}
      </Page>
    )

  const reps = repsFor(S, f.exId)
  const step = stepFor(f.exId) / (stepFor(f.exId) === 1 ? 1 : 2)
  const x = (t: number) => (t - Date.now()) / DAY_MS
  const at = (v: number) => (reps === 1 ? v : v / (1 + reps / 30))
  const tail = f.points[f.points.length - 1]
  const w = week ? f.weeks[week - 1] : null
  const value = roundTo(predictWeight(w?.y ?? f.now, reps), step)
  const give = w ? Math.max(1, Math.round(at(w.hi - w.y))) : 0
  return (
    <Page
      title="Heading for"
      back={() => router.back()}
      end={
        <RoundButton
          kind="surface"
          icon="trophy"
          label="Your records"
          href={`/records/exercise/?id=${f.exId}`}
        />
      }
      foot={
        <Button
          kind="solid"
          size="l"
          block
          href={`/coach/chat/?q=${encodeURIComponent(`What would get my ${exTitle(f.exId).toLowerCase()} up faster?`)}`}
        >
          What would get me there faster?
        </Button>
      }
    >
      <Chips
        label="Lift"
        scroll
        raised
        options={lifts.ready.slice(0, 10).map((l) => ({ value: l.exId, label: exTitle(l.exId) }))}
        value={[f.exId]}
        onToggle={(v) => {
          tap()
          setId(v)
        }}
      />
      <div aria-live="polite">
        <p className={s.big}>
          <Num value={value} size={64} decimals={Number.isInteger(value) ? 0 : 1} />
          <span>{reps === 1 ? 'kg once' : `kg for ${reps}`}</span>
        </p>
        <p className="k-2" style={{ margin: '2px 0 0' }}>
          {w
            ? `Around ${shortDate(iso(new Date(w.t)))}, give or take ${give} kg`
            : 'What you can do now'}
        </p>
      </div>
      <Panel>
        <LineChart
          label={`${exTitle(f.exId)}: ${Math.round(at(f.now))} kg for ${reps} now, likely ${Math.round(at(f.weeks[7].y))} kg in eight weeks`}
          height={196}
          data={f.points.map((p, i) => ({
            x: x(p.t),
            y: at(p.y),
            label: i ? undefined : shortDate(p.d),
          }))}
          forecast={f.weeks.map((k, i) => ({
            x: x(k.t),
            y: at(k.y),
            label: i === 7 ? 'in 8 weeks' : undefined,
          }))}
          band={[
            { x: x(tail.t), lo: at(tail.y), hi: at(tail.y) },
            ...f.weeks.map((k) => ({ x: x(k.t), lo: at(k.lo), hi: at(k.hi) })),
          ]}
          at={w ? x(w.t) : x(tail.t)}
          format={(v) => `${Math.round(v)} kg`}
        />
        <label className={s.slide}>
          <input
            type="range"
            min={0}
            max={8}
            step={1}
            value={week}
            aria-label="Weeks ahead"
            aria-valuetext={week ? `${week} weeks ahead` : 'today'}
            style={{ '--at': `${(week / 8) * 100}%` } as CSSProperties}
            onChange={(e) => {
              tap()
              setWeek(Number(e.target.value))
            }}
          />
          <div className="k-small k-2">
            <span>Today</span>
            <span>Slide to look ahead</span>
            <span>8 weeks</span>
          </div>
        </label>
      </Panel>
      <div className={s.says}>
        <CoachFace size={40} />
        <p>{why(f, S)}</p>
      </div>
      {ahead.length ? (
        <Section title="Round numbers coming up">
          <List inset={66} label="Round numbers coming up">
            {ahead.map((m) => (
              <Row
                key={m.id}
                lead={<ExThumb id={m.id} size={52} />}
                title={`${m.w} kg for ${m.reps}`}
                sub={exTitle(m.id)}
                end={shortDate(iso(new Date(m.t)))}
                chevron={false}
                onClick={() => {
                  setId(m.id)
                  setWeek(Math.min(8, Math.max(1, Math.round((m.t - Date.now()) / (7 * DAY_MS)))))
                  document.querySelector('main')?.scrollIntoView({ block: 'start' })
                  window.scrollTo({ top: 0, behavior: 'smooth' })
                }}
              />
            ))}
          </List>
        </Section>
      ) : null}
      {run ? (
        <Section title="What you could run now" link={{ label: 'Running', href: '/run/' }}>
          <div className={s.two}>
            {run.times.slice(0, 2).map((t) => (
              <Panel key={t.label}>
                <b className="k-num" style={{ fontSize: 30 }}>
                  {clock(t.sec)}
                </b>
                <span className="k-small k-2">{t.label}</span>
              </Panel>
            ))}
          </div>
        </Section>
      ) : null}
      {lifts.soon.length ? <Soon list={lifts.soon} /> : null}
    </Page>
  )
}

const Soon = ({ list }: { list: { id: string; n: number }[] }) => (
  <Section title="Almost ready to predict">
    <List inset={66} label="Almost ready to predict">
      {list.map((x) => (
        <Row
          key={x.id}
          lead={<ExThumb id={x.id} size={52} />}
          title={exTitle(x.id)}
          sub={
            <>
              {`${4 - x.n} more ${4 - x.n === 1 ? 'session' : 'sessions'}`}
              <span style={{ display: 'block', paddingTop: 7 }}>
                <Bar value={x.n / 4} height={5} label={`${x.n} of 4 sessions`} />
              </span>
            </>
          }
          href={`/exercise/guide/?ex=${x.id}`}
          chevron={false}
        />
      ))}
    </List>
  </Section>
)
