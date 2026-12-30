'use client'

import { Button, Empty, List, Num, Page, Panel, RoundButton, Row, Section } from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { CoachFace } from '@/coach/CoachFace'
import { ExThumb } from '@/components/ExThumb'
import { RecordItem } from '@/components/RecordItem'
import { shortDate, weekdayName } from '@/lib/dates'
import { groupMoments, workoutRecords } from '@/lib/records'
import { bestsLine } from '@/lib/recordWords'
import { entryMode, isWarmup, setText } from '@/lib/session'
import { exTitle, isBwExercise, workoutMinutes } from '@/lib/training'
import { useTraining } from '@/stores'
import type { SetRow, TrainingState, Workout } from '@/stores/training'
import s from './Summary.module.css'

const doneSets = (w: Workout) =>
  w.entries.reduce((a, e) => a + e.sets.filter((x) => x.done && !isWarmup(x)).length, 0)

/** "75 kg for 8, 8 and 7", or each set when the weights differ. */
function setsLine(id: string, sets: SetRow[]): string {
  const done = sets.filter((x) => x.done && !isWarmup(x))
  if (!done.length) return 'Skipped'
  const mode = entryMode({ id, sets } as never)
  const bw = isBwExercise(id)
  if (mode === 'reps' && done.every((x) => x.w === done[0].w)) {
    const reps = done.map((x) => x.r)
    const list =
      reps.length > 1 ? `${reps.slice(0, -1).join(', ')} and ${reps.at(-1)}` : String(reps[0])
    return done[0].w ? `${done[0].w} kg for ${list}` : `${list} reps`
  }
  return done.map((x) => setText(x, mode, bw)).join(', ')
}

/** What the coach has to say about a session, from what is in it. */
export function sessionSays(S: TrainingState, w: Workout, bests: number): string {
  const same = S.workouts.filter((x) => x.name === w.name && x.start < w.start)
  const before = same.at(-1)
  const all = w.entries.flatMap((e) => e.sets.filter((x) => !isWarmup(x)))
  const left = all.filter((x) => !x.done).length
  const hard = all.filter((x) => x.done && x.rpe === 10).length
  if (hard >= 3)
    return 'You went all out on a lot of sets. Eat well, sleep, and leave a rep in you next time.'
  if (left > 2 && left >= all.length / 3)
    return `You left ${left} sets. That is fine once. If time is short, tell me and I make it shorter.`
  if (before && w.vol && before.vol) {
    const d = w.vol - before.vol
    if (d > 50)
      return `You moved ${Math.round(d).toLocaleString('en-IN')} kg more than last time. That is how it is done.`
    if (d < -before.vol * 0.12)
      return 'A bit less than last time. Some days are like that. Showing up counts.'
  }
  if (bests) return 'Next time we build on this. Rest these muscles for two days.'
  if (!same.length) return 'First time through this one. Now I know where you start.'
  return 'Solid work. Do the same again and it goes up by itself.'
}

/** After a session, and any session looked up later. */
export function SummaryScreen() {
  const router = useRouter()
  const id = useSearchParams().get('id')
  const S = useTraining((t) => t.S)
  const last = useTraining((t) => t.lastSummary)
  const w = S.workouts.find((x) => x.id === id) ?? (id ? undefined : last?.workout)
  const bests = useMemo(() => (w ? groupMoments(workoutRecords(S, w.id)) : []), [S, w])
  if (!w)
    return (
      <Page back={() => router.push('/plan/')}>
        <Empty
          title="That session is not here"
          action={
            <Button kind="solid" href="/history/">
              See all sessions
            </Button>
          }
        >
          It may have been removed.
        </Empty>
      </Page>
    )
  const fresh = last?.workout.id === w.id
  const n = S.workouts.findIndex((x) => x.id === w.id) + 1
  const mins = workoutMinutes(w)
  const ask = encodeURIComponent(
    `How did my ${w.name} on ${shortDate(w.d)} go, and what should I change next time?`,
  )
  const tonnes = (w.vol ?? 0) / 1000
  return (
    <Page
      bare
      foot={
        fresh ? (
          <>
            <Button kind="solid" size="l" grow onClick={() => router.push('/')}>
              Done
            </Button>
            <Button size="l" href={`/coach/chat/?q=${ask}`}>
              Talk about it
            </Button>
          </>
        ) : (
          <Button kind="solid" size="l" block href={`/coach/chat/?q=${ask}`}>
            Talk about it
          </Button>
        )
      }
    >
      <div className={s.stage}>
        <div className={s.figure}>
          <Coach3D move={fresh ? 'cheer' : bests.length ? 'flex' : 'idle'} />
        </div>
        <div className={s.close}>
          <RoundButton
            kind="surface"
            icon="close"
            label="Close"
            onClick={() => (fresh ? router.push('/plan/') : router.back())}
          />
        </div>
      </div>
      <div>
        <h1 className="k-hero" style={{ fontSize: 32 }}>
          {bests.length ? `${bestsLine(bests)}${fresh ? ' today' : ''}` : w.name}
        </h1>
        <p className="k-2" style={{ margin: '5px 0 0' }}>
          {fresh && n
            ? `${bests.length ? `${w.name}. ` : ''}That was session number ${n}.`
            : `${bests.length ? `${w.name}, ` : ''}${weekdayName(w.d)} ${shortDate(w.d)}`}
        </p>
      </div>
      <dl className={s.three}>
        <div>
          <dt>{mins === 1 ? 'minute' : 'minutes'}</dt>
          <dd>
            <Num value={mins} size={34} />
          </dd>
        </div>
        <div>
          <dt>sets</dt>
          <dd>
            <Num value={doneSets(w)} size={34} />
          </dd>
        </div>
        <div>
          <dt>{tonnes >= 1 ? 'tonnes lifted' : 'kg lifted'}</dt>
          <dd>
            <Num
              value={tonnes >= 1 ? tonnes : (w.vol ?? 0)}
              decimals={tonnes >= 1 ? 1 : 0}
              size={34}
            />
          </dd>
        </div>
      </dl>
      <Panel>
        <div className={s.says}>
          <CoachFace size={40} mood="happy" />
          <p>{sessionSays(S, w, bests.length)}</p>
        </div>
      </Panel>
      {bests.length ? (
        <Section title="New bests" link={{ label: 'All records', href: '/records/' }}>
          <List inset={66} label="New bests">
            {bests.map((m) => (
              <RecordItem key={m.exId} m={m} />
            ))}
          </List>
        </Section>
      ) : null}
      <Section title="What you did">
        <List inset={66} label="Exercises">
          {w.entries.map((e, i) => (
            <Row
              key={`${e.id}-${i}`}
              lead={<ExThumb id={e.id} size={52} />}
              title={exTitle(e.id)}
              sub={setsLine(e.id, e.sets)}
              href={`/exercise/guide/?ex=${e.id}`}
              chevron={false}
            />
          ))}
        </List>
      </Section>
    </Page>
  )
}
