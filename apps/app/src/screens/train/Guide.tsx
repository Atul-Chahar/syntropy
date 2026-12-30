'use client'

import { musclesOf } from '@syntropy/core/muscles'
import {
  Button,
  Empty,
  List,
  Num,
  Page,
  Panel,
  RoundButton,
  Row,
  Section,
  Sheet,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { CoachFace } from '@/coach/CoachFace'
import { CUES } from '@/coach/cues'
import { moveFor } from '@/coach/forExercise'
import { LiftChart } from '@/components/DataChart'
import { ExVideo, hasVideo } from '@/components/ExVideo'
import { daysBetween, shortDate, today } from '@/lib/dates'
import { EX } from '@/lib/ex'
import { startRows } from '@/lib/planApply'
import { exerciseRecords } from '@/lib/records'
import { addExercise, isWarmup, newRow, swapExercise } from '@/lib/session'
import { exTitle, isBwExercise, prevFor } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { toast, useTraining } from '@/stores'
import { PickExercise } from './Finder'
import s from './Guide.module.css'

const PLAIN: Record<string, string> = {
  'upper-back': 'back',
  trapezius: 'traps',
  deltoids: 'shoulders',
  gluteal: 'glutes',
  quadriceps: 'thighs',
  hamstring: 'hamstrings',
  forearm: 'forearms',
  'lower-back': 'lower back',
  adductors: 'inner thighs',
  'hip-flexors': 'hips',
  tibialis: 'shins',
  obliques: 'sides',
  serratus: 'ribs',
  'cardiovascular system': 'heart and lungs',
}

/** "Works your back most, then your biceps." */
export function worksLine(id: string): string {
  const m = Object.entries(musclesOf(EX[id] as never) as Record<string, number>)
    .filter(([, v]) => v > 0.05)
    .sort((a, b) => b[1] - a[1])
    .map(([k]) => PLAIN[k] ?? k)
  const [a, b, c] = [...new Set(m)]
  if (!a) return 'Works your whole body.'
  if (!b) return `Works your ${a}.`
  return c
    ? `Works your ${a} most, then your ${b} and ${c}.`
    : `Works your ${a} most, then your ${b}.`
}

/** How an exercise is done, what you did last time, and where it is heading. */
export function GuideScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const S = useTraining((t) => t.S)
  const A = S.active
  const i = q.get('i') != null ? Number(q.get('i')) : -1
  const id = q.get('ex') || q.get('id') || A?.entries[i]?.id || ''
  const { move, exact } = moveFor(id)
  const video = hasVideo(id)
  const [seen, setSeen] = useState<'coach' | 'video'>(exact || !video ? 'coach' : 'video')
  const [slow, setSlow] = useState(false)
  const [rear, setRear] = useState(false)
  const [sheet, setSheet] = useState<'swap' | 'day' | null>(null)
  const cues = exact || !video ? CUES[move] : undefined
  const steps = useMemo(() => (EX[id]?.st ?? []).filter((x) => !/^repeat/i.test(x.trim())), [id])
  const rec = useMemo(() => exerciseRecords(S, id), [S, id])
  const last = prevFor(S, id).filter((x) => !isWarmup(x))
  const top = last.reduce((a, b) => (b.w > a.w ? b : a), last[0])
  const lastDay = rec?.last
  const bw = isBwExercise(id)
  if (!EX[id])
    return (
      <Page back={() => router.back()}>
        <Empty
          title="That exercise is not here"
          action={
            <Button kind="solid" href="/library/">
              Look through all exercises
            </Button>
          }
        >
          It may have been one of your own that was removed.
        </Empty>
      </Page>
    )
  const at = A?.entries.findIndex((e) => e.id === id) ?? -1
  const inIt = A && at >= 0
  const best = rec?.repsOnly ? rec.best.reps?.set : (rec?.best.e1rm?.set ?? rec?.best.weight?.set)
  const amount = (w: number, r: number) => (
    <>
      {bw && !w ? null : (
        <>
          <Num value={w} size={24} decimals={Number.isInteger(w) ? 0 : 1} /> kg for{' '}
        </>
      )}
      {bw && !w ? <Num value={r} size={24} /> : r}
      {bw && !w ? ' reps' : ''}
    </>
  )
  const shown = cues ? cues.steps : steps

  return (
    <Page
      bare
      foot={
        inIt ? (
          <>
            <Button
              kind="solid"
              grow
              size="l"
              onClick={() => {
                useTraining.getState().setCurrent(at)
                router.push('/workout/')
              }}
            >
              Back to the workout
            </Button>
            <Button size="l" onClick={() => setSheet('swap')}>
              Swap it
            </Button>
          </>
        ) : A ? (
          <Button
            kind="solid"
            size="l"
            block
            onClick={() => {
              addExercise(id)
              router.push('/workout/')
            }}
          >
            Add to this workout
          </Button>
        ) : (
          <>
            <Button
              kind="solid"
              grow
              size="l"
              onClick={() => {
                if (startRows(exTitle(id), [newRow(id, S)])) router.push('/workout/')
              }}
            >
              Start with this
            </Button>
            <Button size="l" onClick={() => setSheet('day')}>
              Add to a day
            </Button>
          </>
        )
      }
    >
      <div className={s.stage}>
        {seen === 'video' ? (
          <div className={s.video}>
            <ExVideo id={id} onFail={() => setSeen('coach')} />
          </div>
        ) : (
          <div className={s.figure}>
            <Coach3D
              move={move}
              look="form"
              turn
              speed={slow ? 0.4 : 1}
              view={rear ? { yaw: 150 } : undefined}
              label={`The coach doing a ${exTitle(id).toLowerCase()}. Drag to turn.`}
            />
          </div>
        )}
        <div className={s.back}>
          <RoundButton
            kind="surface"
            icon="chevronLeft"
            iconSize={24}
            label="Back"
            onClick={() => router.back()}
          />
        </div>
        <div className={s.views}>
          {video ? (
            <button
              type="button"
              aria-pressed={seen === 'video'}
              onClick={() => {
                tap()
                setSeen(seen === 'video' ? 'coach' : 'video')
              }}
            >
              Video
            </button>
          ) : null}
          {seen === 'coach' ? (
            <>
              <button
                type="button"
                aria-pressed={slow}
                onClick={() => {
                  tap()
                  setSlow(!slow)
                }}
              >
                Slow
              </button>
              <button
                type="button"
                aria-pressed={rear}
                onClick={() => {
                  tap()
                  setRear(!rear)
                }}
              >
                From behind
              </button>
            </>
          ) : null}
        </div>
      </div>

      <div>
        <h1 className="k-hero" style={{ fontSize: 30 }}>
          {exTitle(id)}
        </h1>
        <p className="k-2" style={{ margin: '5px 0 0' }}>
          {worksLine(id)}
        </p>
      </div>

      <ol className={s.steps}>
        {shown.map((x, n) => (
          <li key={x}>
            <b className="k-num">{n + 1}</b>
            <span>{x}</span>
          </li>
        ))}
      </ol>

      {cues ? (
        <Panel>
          <div className={s.says}>
            <CoachFace size={38} />
            <p>{cues.watch}</p>
          </div>
        </Panel>
      ) : null}

      {top ? (
        <div className={s.two}>
          <Panel>
            <span className="k-small k-2">
              {lastDay
                ? daysBetween(lastDay, today()) === 0
                  ? 'Today'
                  : `Last time, ${shortDate(lastDay)}`
                : 'Last time'}
            </span>
            <div style={{ marginTop: 6 }}>{amount(top.w, top.r)}</div>
          </Panel>
          {best ? (
            <Panel>
              <span className="k-small k-2">Your best</span>
              <div style={{ marginTop: 6 }}>{amount(best.w, best.r)}</div>
            </Panel>
          ) : null}
        </div>
      ) : null}

      {rec ? (
        <Section
          title="Where it is heading"
          link={{ label: 'All records', href: `/records/exercise/?id=${id}` }}
        >
          <LiftChart
            exId={id}
            empty={
              <p className="k-2" style={{ margin: 0 }}>
                Do it {Math.max(1, 4 - rec.sessions)} more{' '}
                {4 - rec.sessions === 1 ? 'time' : 'times'} and I can tell you where it is going.
              </p>
            }
          />
        </Section>
      ) : null}

      <PickExercise
        open={sheet === 'swap'}
        swap={id}
        not={A?.entries.map((e) => e.id)}
        onClose={() => setSheet(null)}
        onPick={(x) => {
          swapExercise(at, x)
          router.push('/workout/')
        }}
      />
      <Sheet open={sheet === 'day'} onClose={() => setSheet(null)} title="Add it to">
        <List label="Your sessions">
          {S.routines.map((r) => {
            const has = r.ex.some((e) => e.id === id)
            return (
              <Row
                key={r.id}
                title={r.name}
                sub={has ? 'Already in it' : `${r.ex.length} exercises`}
                chevron={false}
                onClick={
                  has
                    ? undefined
                    : () => {
                        const T = useTraining.getState()
                        T.saveRoutine({ ...r, ex: [...r.ex, newRow(id, S)] })
                        setSheet(null)
                        toast(`Added to ${r.name}`, {
                          action: { label: 'Undo', run: () => T.saveRoutine(r) },
                        })
                      }
                }
              />
            )
          })}
          <Row title="A new session" chevron href={`/routine/?new=1&ex=${id}`} />
        </List>
      </Sheet>
    </Page>
  )
}
