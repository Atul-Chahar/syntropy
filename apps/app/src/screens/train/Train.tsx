'use client'

import { Button, Icon, List, Page, Panel, RoundButton, Row, Section, Sheet } from '@syntropy/ui/kit'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { ExThumb } from '@/components/ExThumb'
import { WeekStrip } from '@/components/WeekStrip'
import { bodyParts, recoverySays } from '@/lib/bodyParts'
import { addDays, dayName, dayWord, iso, shortDate, today } from '@/lib/dates'
import { forecastLift, likelyWeight, milestone } from '@/lib/forecast'
import { estimateMinutes } from '@/lib/plan'
import { allRecords } from '@/lib/records'
import { runOutlook } from '@/lib/run'
import { doseText } from '@/lib/session'
import { exTitle, weekDays, workoutMinutes } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { toast, useRuns, useTraining } from '@/stores'
import type { Routine } from '@/stores/training'
import { liftsOf, repsFor } from '../you/Forecast'
import { MyWeek } from './MyWeek'
import s from './Train.module.css'

export function TrainScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const runs = useRuns((r) => r.runs)
  const now = today()
  const days = useMemo(() => weekDays(S), [S])
  const [sel, setSel] = useState(now)
  const [sheet, setSheet] = useState<'week' | 'more' | 'pick' | null>(null)
  const d = days.find((x) => x.date === sel) ?? days[0]
  const r = d.routines[0]
  const done = d.done[0]
  const parts = useMemo(() => bodyParts(S), [S])
  const run = useMemo(() => runOutlook(runs), [runs])
  const bests = useMemo(
    () => allRecords(S).moments.filter((m) => m.d.slice(0, 7) === now.slice(0, 7)).length,
    [S, now],
  )
  const ahead = useMemo(() => {
    let first: string | null = null
    for (const { id } of liftsOf(S).slice(0, 8)) {
      const f = forecastLift(S, id, 8)
      if (!f) continue
      const reps = repsFor(S, id)
      const m = milestone(f, reps)
      if (m) return `${exTitle(id)}, ${m.w} kg for ${reps} around ${shortDate(iso(new Date(m.t)))}`
      first ??= `${exTitle(id)}, about ${likelyWeight(f, reps, 8)} kg for ${reps} in eight weeks`
    }
    return first ?? 'After four sessions of a lift'
  }, [S])
  const next = useMemo(() => {
    for (let i = 1; i < 8; i++) {
      const at = addDays(now, i)
      const x = weekDays(S, at).find((k) => k.date === at)
      if (x?.routines[0]) return { date: at, r: x.routines[0] }
    }
    return null
  }, [S, now])

  const start = (ids: string[]) => {
    if (S.active) toast(`${S.active.name} is still running`)
    else useTraining.getState().start(ids)
    router.push('/workout/')
  }
  const move = (to: string | null) => {
    if (!r) return
    const T = useTraining.getState()
    const before = T.S.dayPlan
    T.update((x) => {
      x.dayPlan = { ...x.dayPlan, [d.date]: 'rest', ...(to ? { [to]: r.id } : {}) }
    })
    setSheet(null)
    toast(to ? `${r.name} is ${dayWord(to)} now` : 'Taken off this day', {
      action: {
        label: 'Undo',
        run: () =>
          T.update((x) => {
            x.dayPlan = before
          }),
      },
    })
  }

  return (
    <Page
      title="Train"
      tabs
      end={
        <Button kind="plain" size="s" onClick={() => setSheet('week')}>
          Edit my week
        </Button>
      }
    >
      <WeekStrip
        today={now}
        value={sel}
        onPick={(k) => {
          tap()
          setSel(k)
        }}
        days={days.map((x) => ({
          key: x.date,
          weekday: x.weekday,
          status: x.status,
          name: x.done[0]?.name ?? x.routines[0]?.name,
          ran: runs.some((k) => k.d === x.date),
        }))}
      />

      {done ? (
        <Panel>
          <div className={s.head}>
            <div>
              <h2>{done.name}</h2>
              <p className="k-2">
                {dayName(d.date)}, done in {workoutMinutes(done)} minutes
              </p>
            </div>
          </div>
          <ul className={s.ex}>
            {done.entries.slice(0, 5).map((e, i) => (
              <li key={`${e.id}-${i}`}>
                <Link href={`/exercise/guide/?ex=${e.id}`}>
                  <ExThumb id={e.id} />
                  <span>
                    <b>{exTitle(e.id)}</b>
                    <span className="k-small k-2">{e.sets.filter((x) => x.done).length} sets</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className={s.go}>
            <Button grow href={`/workout/summary/?id=${done.id}`}>
              See how it went
            </Button>
          </div>
        </Panel>
      ) : r ? (
        <Panel>
          <div className={s.head}>
            <div>
              <h2>{r.name}</h2>
              <p className="k-2">
                {d.status === 'missed' ? `Missed on ${dayName(d.date)}` : dayName(d.date)}, about{' '}
                {estimateMinutes(r)} minutes
              </p>
            </div>
            <RoundButton icon="more" label="Change this session" onClick={() => setSheet('more')} />
          </div>
          <Exercises r={r} />
          <div className={s.go}>
            <Button
              kind={d.status === 'planned' ? 'soft' : 'solid'}
              size="l"
              grow
              onClick={() => start(d.routines.map((x) => x.id))}
            >
              {S.active
                ? 'Back to your workout'
                : d.status === 'today'
                  ? `Start ${r.name}`
                  : d.status === 'missed'
                    ? 'Do it now'
                    : 'Do it today'}
            </Button>
          </div>
        </Panel>
      ) : (
        <Panel style={{ overflow: 'hidden' }}>
          <div className={s.rest}>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <h2 className="k-head" style={{ margin: 0, fontSize: 23 }}>
                {S.routines.length ? 'Rest day' : 'No plan yet'}
              </h2>
              <p className="k-2" style={{ margin: 0 }}>
                {S.routines.length
                  ? next
                    ? `${next.r.name} is next, ${dayWord(next.date)}.`
                    : 'Nothing is planned.'
                  : 'Two minutes of questions, and I make you one.'}
              </p>
              <div style={{ marginTop: 'auto' }}>
                {S.routines.length ? (
                  <Button onClick={() => setSheet('pick')}>Train anyway</Button>
                ) : (
                  <Button kind="solid" href="/onboarding/training/?edit=1">
                    Make my plan
                  </Button>
                )}
              </div>
            </div>
            <div>
              <Coach3D
                move={S.routines.length ? 'drink' : 'ready'}
                view={{ y: 1.12, h: 1.35 }}
                label=""
              />
            </div>
          </div>
        </Panel>
      )}

      <div className={s.tiles}>
        <Link href="/run/">
          <Icon name="run" size={26} />
          <b>Go for a run</b>
          <span className="k-small k-2">
            {run?.longestNextKm
              ? `Up to ${run.longestNextKm} km is a small step up`
              : 'Distance, pace and route'}
          </span>
        </Link>
        <Link href="/routine/?new=1">
          <Icon name="sparkle" size={26} />
          <b>Build a workout</b>
          <span className="k-small k-2">Say what you want, I put it together</span>
        </Link>
      </div>

      <Section title="How you are doing">
        <List inset={54} label="How you are doing">
          <Row
            lead={<Icon name="stats" size={24} />}
            title="Where your lifts are heading"
            sub={ahead}
            href="/stats/"
          />
          <Row
            lead={<Icon name="pulse" size={24} />}
            title="Recovery"
            sub={recoverySays(parts).split('. ')[0].replace(/\.$/, '')}
            href="/recovery/"
          />
          <Row
            lead={<Icon name="trophy" size={24} />}
            title="Records"
            sub={bests ? `${bests} new this month` : 'Your best in every lift'}
            href="/records/"
          />
          <Row
            lead={<Icon name="history" size={24} />}
            title="History"
            sub={`${S.workouts.length} ${S.workouts.length === 1 ? 'workout' : 'workouts'}${runs.length ? `, ${runs.length} runs` : ''}`}
            href="/history/"
          />
          <Row
            lead={<Icon name="search" size={24} />}
            title="All exercises"
            sub="See how each one is done"
            href="/library/"
          />
        </List>
      </Section>

      <MyWeek open={sheet === 'week'} onClose={() => setSheet(null)} />
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={r?.name ?? ''}>
        <List label="This session">
          <Row
            lead={<Icon name="pencil" size={22} />}
            title="Change what is in it"
            href={`/routine/?id=${r?.id ?? ''}`}
          />
          <Row
            lead={<Icon name="calendar" size={22} />}
            title={`Move it to ${dayWord(d.date < now ? now : addDays(d.date, 1))}`}
            chevron={false}
            onClick={() => move(d.date < now ? now : addDays(d.date, 1))}
          />
          <Row
            lead={<Icon name="moon" size={22} />}
            title="Rest this day"
            chevron={false}
            onClick={() => move(null)}
          />
          <Row
            lead={<Icon name="swap" size={22} />}
            title="Do another session"
            onClick={() => setSheet('pick')}
          />
        </List>
      </Sheet>
      <Sheet open={sheet === 'pick'} onClose={() => setSheet(null)} title="Which session?">
        <List label="Sessions">
          {S.routines.map((x) => (
            <Row
              key={x.id}
              title={x.name}
              sub={`About ${estimateMinutes(x)} minutes`}
              onClick={() => start([x.id])}
            />
          ))}
          <Row
            title="Whatever is rested"
            sub="I put one together"
            href="/routine/?new=1&train=fresh"
          />
        </List>
      </Sheet>
    </Page>
  )
}

const Exercises = ({ r }: { r: Routine }) => (
  <ul className={s.ex}>
    {r.ex.map((e) => (
      <li key={e.id}>
        <Link href={`/exercise/guide/?ex=${e.id}`}>
          <ExThumb id={e.id} />
          <span>
            <b>{exTitle(e.id)}</b>
            <span className="k-small k-2">{doseText(e)}</span>
          </span>
        </Link>
      </li>
    ))}
  </ul>
)
