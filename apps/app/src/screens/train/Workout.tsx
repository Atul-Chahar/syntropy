'use client'

import {
  Button,
  Empty,
  Icon,
  List,
  Num,
  Page,
  RoundButton,
  Row,
  Sheet,
  Stepper,
} from '@syntropy/ui/kit'
import { AnimatePresence, Reorder } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { CoachFace } from '@/coach/CoachFace'
import { moveFor } from '@/coach/forExercise'
import { ExThumb } from '@/components/ExThumb'
import { coachLine, lastTime } from '@/lib/liveCoach'
import { recordSets } from '@/lib/records'
import { announceRecords } from '@/lib/recordWords'
import { skipRest, startRest } from '@/lib/rest'
import {
  addExercise,
  addWarmup,
  entryMode,
  isWarmup,
  orderExercises,
  platesFor,
  readSet,
  removeExercise,
  removeSet,
  setText,
  setWeightOn,
  stepFor,
  swapExercise,
} from '@/lib/session'
import { exTitle, isBwExercise, setsProgress } from '@/lib/training'
import { useDictation } from '@/lib/useDictation'
import { useNow } from '@/lib/useNow'
import { success, tap, thud } from '@/platform/haptics'
import { toast, useSettings, useTraining, useUi } from '@/stores'
import type { Entry, SetRow } from '@/stores/training'
import { BigStep } from './BigStep'
import { PickExercise } from './Finder'
import { PlatesView } from './PlatesView'
import { RestScreen } from './Rest'
import s from './Workout.module.css'

const minutes = (from: number, now: number) => {
  const m = Math.floor((now - from) / 60000)
  return m < 1 ? 'just started' : m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}

export function WorkoutScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const A = S.active
  const { setRow, addSet, setCurrent, finish, discard } = useTraining.getState()
  const rest = useUi((u) => u.rest)
  const restSec = useSettings((x) => x.restSec)
  const now = useNow(5000)
  const [sel, setSel] = useState<number | null>(null)
  const [done, setDone] = useState<{ i: number; si: number } | null>(null)
  const [sheet, setSheet] = useState<'list' | 'more' | 'finish' | 'add' | 'swap' | null>(null)
  const [heard, setHeard] = useState('')
  const strip = useRef<HTMLDivElement>(null)

  const cur = A ? Math.min(A.cur, Math.max(0, A.entries.length - 1)) : 0
  const entry = A?.entries[cur]
  const prev = useMemo(() => (entry ? lastTime(S, entry) : []), [S, entry])
  const recs = useMemo(
    () => (entry ? recordSets(S, entry.id, entry.sets) : new Set<number>()),
    [S, entry],
  )
  const next = entry?.sets.findIndex((x) => !x.done) ?? -1
  const si = sel != null && entry?.sets[sel] ? sel : next
  const row = entry && si >= 0 ? entry.sets[si] : null

  // biome-ignore lint/correctness/useExhaustiveDependencies: a new exercise starts at its first open set
  useEffect(() => setSel(null), [cur, A?.entries.length])
  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the chosen set in view when it changes
  useEffect(() => {
    const el = strip.current?.children[Math.max(0, si)] as HTMLElement | undefined
    el?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [si, cur])

  const heardRef = useRef<(t: string) => void>(() => {})
  const mic = useDictation('', setHeard, (t) => heardRef.current(t))

  if (!A || !entry) return <Nothing live={!!A} />

  const mode = entryMode(entry)
  const bw = isBwExercise(entry.id)
  const help = /assisted/i.test(exTitle(entry.id))
  const plates = row && mode === 'reps' ? platesFor(S, entry.id, row.w) : null
  const prog = setsProgress(A)
  const allDone = prog.done === prog.total
  const following = A.entries.findIndex((e, i) => i !== cur && e.sets.some((x) => !x.done))
  const secs = S.exRest?.[entry.id] ?? restSec

  const patch = (p: Partial<SetRow>) => {
    if (p.w != null) setWeightOn(cur, si, p.w)
    const { w: _, ...more } = p
    if (Object.keys(more).length) setRow(cur, si, more)
  }
  const complete = (over: Partial<SetRow> = {}) => {
    if (!row) return
    const p: Partial<SetRow> = { ...over, done: true }
    if (p.w != null) setWeightOn(cur, si, p.w)
    setRow(cur, si, p)
    const rows = entry.sets.map((x, j) => (j === si ? { ...x, ...p } : x))
    if (!announceRecords(S, entry.id, rows, si)) thud()
    setSel(null)
    setHeard('')
    setDone({ i: cur, si })
    const last = rows.every((x) => x.done)
    const go = last ? A.entries.findIndex((e, i) => i > cur && e.sets.some((x) => !x.done)) : cur
    const to = go < 0 ? following : go
    if (last && to < 0) return success()
    const up = last ? A.entries[to] : entry
    startRest(
      last ? exTitle(up.id) : `Set ${rows.findIndex((x) => !x.done) + 1} of ${rows.length}`,
      isWarmup(row) ? Math.min(45, secs) : secs,
    )
    if (last) setCurrent(to)
  }
  heardRef.current = (t) => {
    const said = readSet(t, mode)
    if (!said) return toast('Try “72.5 for 8”, or “done”')
    if (said.kind === 'skip' || said.kind === 'next') {
      if (following >= 0) setCurrent(following)
      return
    }
    if (said.kind === 'done') return complete()
    const { kind: _, ...values } = said
    complete(values)
  }

  const end = () => {
    skipRest()
    const r = finish()
    router.replace(r?.workout.entries.length ? `/workout/summary/?id=${r.workout.id}` : '/plan/')
  }
  const askFinish = () => (allDone && prog.done ? end() : setSheet('finish'))
  const leave = () => {
    tap()
    router.push('/plan/')
  }

  const bar = (
    <>
      <header className={s.top}>
        <RoundButton
          kind="plain"
          icon="chevronDown"
          iconSize={25}
          label="Leave the workout running"
          onClick={leave}
        />
        <span className="k-clip">
          <b>{A.name}</b>
          <span className="k-2">, {minutes(A.start, now)}</span>
        </span>
        <button type="button" className={s.finish} onClick={askFinish}>
          Finish
        </button>
      </header>
      <button
        type="button"
        className={s.track}
        aria-label={`${prog.done} of ${prog.total} sets done. Show all exercises`}
        onClick={() => setSheet('list')}
      >
        {A.entries.map((e, i) => (
          <span key={`${e.id}-${i}`} style={{ flex: e.sets.length }}>
            {e.sets.map((x, j) => (
              <i key={j} data-on={x.done} data-now={!x.done && i === cur && j === next} />
            ))}
          </span>
        ))}
      </button>
    </>
  )

  return (
    <div className={s.page}>
      {bar}
      <main className={s.body}>
        <div className={s.head}>
          <button
            type="button"
            className={s.demo}
            style={plates ? { width: 118, height: 104 } : { width: 140, height: 140 }}
            aria-label={`See how ${exTitle(entry.id)} is done`}
            onClick={() => router.push(`/exercise/guide/?ex=${entry.id}&i=${cur}`)}
          >
            <Coach3D move={moveFor(entry.id).move} look="form" />
          </button>
          <div className={s.name}>
            <h1 className="k-title">{exTitle(entry.id)}</h1>
            <span className="k-small k-2">
              {row
                ? isWarmup(row)
                  ? 'Warm-up'
                  : `Set ${entry.sets.slice(0, si + 1).filter((x) => !isWarmup(x)).length} of ${entry.sets.filter((x) => !isWarmup(x)).length}`
                : 'All sets done'}
            </span>
          </div>
          <RoundButton
            icon="more"
            iconSize={20}
            label={`Change ${exTitle(entry.id)}`}
            onClick={() => setSheet('more')}
          />
        </div>

        <div className={s.sets} ref={strip} role="group" aria-label="Sets">
          {entry.sets.map((x, i) => {
            const p = prev[i]
            const n = entry.sets.slice(0, i + 1).filter((y) => !isWarmup(y)).length
            return (
              <button
                key={i}
                type="button"
                className={s.set}
                data-now={i === si}
                data-done={x.done}
                aria-pressed={i === si}
                onClick={() => {
                  tap()
                  setSel(i === si && sel != null ? null : i)
                }}
              >
                <span>
                  {isWarmup(x) ? 'Warm-up' : n}
                  {recs.has(i) ? (
                    <Icon
                      name="trophy"
                      size={17}
                      stroke={2.2}
                      style={{ color: 'var(--k-coach-text)' }}
                    />
                  ) : x.done ? (
                    <Icon name="check" size={18} stroke={2.8} style={{ color: 'var(--k-green)' }} />
                  ) : null}
                </span>
                <b>{setText(x, mode, bw)}</b>
                <small>{p ? `was ${setText(p, mode, bw)}` : ' '}</small>
              </button>
            )
          })}
          <button
            type="button"
            className={s.add}
            aria-label="Add a set"
            onClick={() => {
              tap()
              addSet(cur)
            }}
          >
            <Icon name="plus" size={22} stroke={2.4} />
          </button>
        </div>

        {row ? (
          <div className={s.panel}>
            {plates ? <PlatesView plates={plates} /> : null}
            {mode === 'cardio' ? (
              <>
                <BigStep
                  value={row.min ?? 0}
                  step={1}
                  max={300}
                  unit="minutes"
                  label="Time"
                  onChange={(min) => patch({ min })}
                />
                <hr />
                <BigStep
                  value={row.speed ?? 0}
                  step={0.5}
                  max={40}
                  unit="km an hour"
                  label="Speed"
                  onChange={(speed) => patch({ speed })}
                />
              </>
            ) : (
              <>
                {mode === 'time' && !row.w && bw ? null : (
                  <>
                    <BigStep
                      value={row.w}
                      step={stepFor(entry.id)}
                      min={bw ? -100 : 0}
                      max={500}
                      show={bw && !row.w ? '0' : undefined}
                      unit={
                        help ? 'kg of help' : bw ? 'kg added' : plates ? 'kg with the bar' : 'kg'
                      }
                      label="Weight"
                      onChange={(w) => patch({ w })}
                    />
                    <hr />
                  </>
                )}
                {mode === 'time' ? (
                  <BigStep
                    value={row.sec ?? 0}
                    step={5}
                    max={900}
                    unit="seconds"
                    label="Time"
                    onChange={(sec) => patch({ sec })}
                  />
                ) : (
                  <BigStep
                    value={row.r}
                    step={1}
                    min={1}
                    max={100}
                    unit="reps"
                    label="Reps"
                    onChange={(r) => patch({ r })}
                  />
                )}
              </>
            )}
          </div>
        ) : (
          <DoneCard entry={entry} />
        )}

        <p className={s.line} aria-live="polite">
          <CoachFace size={38} mood={mic.on ? 'listen' : row ? 'open' : 'happy'} />
          <span>
            {mic.on
              ? heard || 'I am listening. Say what you did, like “72.5 for 8”.'
              : coachLine(S, entry, si)}
          </span>
        </p>
      </main>

      <footer className={s.foot}>
        {!row ? (
          <Button
            kind="coach"
            grow
            onClick={() => (following >= 0 ? setCurrent(following) : end())}
          >
            {following >= 0 ? `On to ${exTitle(A.entries[following].id)}` : 'Finish workout'}
          </Button>
        ) : row.done ? (
          <>
            <Button kind="surface" onClick={() => setRow(cur, si, { done: false })}>
              Undo
            </Button>
            <Button kind="solid" grow onClick={() => setSel(null)}>
              Save changes
            </Button>
          </>
        ) : mode === 'time' ? (
          <Hold onDone={(sec) => complete({ sec })} goal={row.sec ?? 0} onSkip={() => complete()} />
        ) : (
          <>
            <Button kind="coach" grow onClick={() => complete()}>
              Set done
            </Button>
            <RoundButton
              kind={mic.on ? 'coach' : 'surface'}
              icon="mic"
              iconSize={25}
              className={s.mic}
              label={mic.on ? 'Stop listening' : 'Say what you lifted'}
              onClick={() => {
                setHeard('')
                void mic.toggle()
              }}
            />
          </>
        )}
      </footer>

      <AnimatePresence>
        {rest ? (
          <RestScreen key="rest" A={A} done={done}>
            {bar}
          </RestScreen>
        ) : null}
      </AnimatePresence>

      <Sheet
        open={sheet === 'list'}
        onClose={() => setSheet(null)}
        title={A.name}
        foot={
          <Button size="l" icon="plus" block onClick={() => setSheet('add')}>
            Add an exercise
          </Button>
        }
      >
        <Exercises
          entries={A.entries}
          cur={cur}
          onGo={(i) => {
            setCurrent(i)
            skipRest()
            setSheet(null)
          }}
        />
      </Sheet>

      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={exTitle(entry.id)}>
        <List label="Change this exercise">
          <Row
            title="See how it is done"
            chevron
            lead={<Icon name="play" size={22} />}
            onClick={() => router.push(`/exercise/guide/?ex=${entry.id}&i=${cur}`)}
          />
          <Row
            title="Swap it"
            sub="The machine is taken, or it does not feel right"
            chevron={false}
            lead={<Icon name="swap" size={22} />}
            onClick={() => setSheet('swap')}
          />
          {mode === 'reps' && !bw ? (
            <Row
              title="Add a warm-up set"
              chevron={false}
              lead={<Icon name="flame" size={22} />}
              onClick={() => {
                addWarmup(cur)
                setSheet(null)
              }}
            />
          ) : null}
          {entry.sets.length > 1 && row ? (
            <Row
              title={isWarmup(row) ? 'Remove this warm-up' : 'Remove this set'}
              chevron={false}
              lead={<Icon name="minus" size={22} />}
              onClick={() => {
                removeSet(cur, si)
                setSel(null)
                setSheet(null)
              }}
            />
          ) : null}
          <Row
            title="Take it out today"
            chevron={false}
            lead={<Icon name="trash" size={22} />}
            onClick={() => {
              const was = entry
              const at = cur
              removeExercise(cur)
              setSheet(null)
              toast(`${exTitle(was.id)} is out`, {
                action: {
                  label: 'Undo',
                  run: () =>
                    useTraining.getState().update((x) => {
                      x.active?.entries.splice(at, 0, was)
                      if (x.active) x.active.cur = at
                    }),
                },
              })
            }}
          />
        </List>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <span>
            <b style={{ fontWeight: 620 }}>Rest after each set</b>
          </span>
          <Stepper
            label="Rest"
            value={secs}
            step={15}
            min={15}
            max={600}
            display={
              secs % 60
                ? `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`
                : `${secs / 60} min`
            }
            onChange={(v) =>
              useTraining.getState().update((x) => {
                x.exRest = { ...x.exRest, [entry.id]: v }
              })
            }
          />
        </div>
      </Sheet>

      <PickExercise
        open={sheet === 'add' || sheet === 'swap'}
        swap={sheet === 'swap' ? entry.id : null}
        not={A.entries.map((e) => e.id)}
        onClose={() => setSheet(null)}
        onPick={(id) => {
          if (sheet === 'swap') swapExercise(cur, id)
          else addExercise(id)
          setSheet(null)
          skipRest()
        }}
      />

      <Sheet
        open={sheet === 'finish'}
        onClose={() => setSheet(null)}
        title={prog.done ? `Finish ${A.name}?` : 'Nothing logged yet'}
      >
        <p style={{ margin: 0 }} className="k-2">
          {prog.done
            ? `${prog.total - prog.done} ${prog.total - prog.done === 1 ? 'set is' : 'sets are'} left. What you did is saved, the rest is left out.`
            : 'Close it and nothing is saved, or keep it running.'}
        </p>
        <div style={{ display: 'grid', gap: 10 }}>
          {prog.done ? (
            <Button kind="solid" size="l" block onClick={end}>
              Finish and save
            </Button>
          ) : null}
          <Button size="l" block onClick={() => setSheet(null)}>
            Keep going
          </Button>
          <Button
            kind="danger"
            size="l"
            block
            onClick={() => {
              const was = A
              skipRest()
              discard()
              router.replace('/plan/')
              toast('Workout thrown away', {
                action: {
                  label: 'Undo',
                  run: () =>
                    useTraining.getState().update((x) => {
                      x.active = was
                    }),
                },
              })
            }}
          >
            {prog.done ? 'Throw this workout away' : 'Close it'}
          </Button>
        </div>
      </Sheet>
    </div>
  )
}

/** Every exercise of the session: jump to one, or drag to change the order. */
function Exercises({
  entries,
  cur,
  onGo,
}: {
  entries: Entry[]
  cur: number
  onGo: (i: number) => void
}) {
  return (
    <Reorder.Group
      axis="y"
      values={entries}
      onReorder={orderExercises}
      style={{ listStyle: 'none', margin: 0, padding: 0 }}
    >
      {entries.map((e, i) => {
        const n = e.sets.filter((x) => x.done).length
        return (
          <Reorder.Item
            key={`${e.id}${e.rid ?? ''}`}
            value={e}
            style={{ background: 'var(--k-raised)', borderRadius: 18 }}
          >
            <Row
              lead={<ExThumb id={e.id} size={54} />}
              title={exTitle(e.id)}
              sub={
                n === e.sets.length
                  ? 'Done'
                  : n
                    ? `${n} of ${e.sets.length} sets done`
                    : `${e.sets.length} sets`
              }
              end={
                i === cur ? (
                  <span className="k-small" style={{ fontWeight: 620 }}>
                    Now
                  </span>
                ) : (
                  <Icon name="drag" size={20} style={{ color: 'var(--k-ink-2)' }} />
                )
              }
              chevron={false}
              onClick={() => onGo(i)}
            />
          </Reorder.Item>
        )
      })}
    </Reorder.Group>
  )
}

function DoneCard({ entry }: { entry: Entry }) {
  const work = entry.sets.filter((x) => x.done && !isWarmup(x))
  const kg = work.reduce((a, x) => a + Math.max(0, x.w) * (x.r ?? 0), 0)
  return (
    <div
      className={s.panel}
      style={{ flexDirection: 'row', justifyContent: 'space-around', textAlign: 'center' }}
    >
      <div>
        <Num value={work.length} size={40} />
        <div className="k-2 k-small">{work.length === 1 ? 'set' : 'sets'}</div>
      </div>
      {kg > 0 ? (
        <div>
          <Num value={kg} size={40} />
          <div className="k-2 k-small">kg moved</div>
        </div>
      ) : null}
    </div>
  )
}

/** A stopwatch for planks and holds. */
function Hold({
  goal,
  onDone,
  onSkip,
}: {
  goal: number
  onDone: (sec: number) => void
  onSkip: () => void
}) {
  const [from, setFrom] = useState<number | null>(null)
  const now = useNow(from ? 200 : 60000)
  const sec = from ? Math.max(0, Math.floor((now - from) / 1000)) : 0
  const hit = useRef(false)
  useEffect(() => {
    if (from && !hit.current && goal > 0 && sec >= goal) {
      hit.current = true
      success()
    }
  }, [from, sec, goal])
  return from ? (
    <Button kind="coach" grow onClick={() => onDone(Math.max(1, sec))}>
      <span style={{ fontVariantNumeric: 'tabular-nums' }}>
        Stop at {sec} s{goal > sec ? `, ${goal - sec} to go` : ''}
      </span>
    </Button>
  ) : (
    <>
      <Button
        kind="coach"
        grow
        onClick={() => {
          thud()
          setFrom(Date.now())
        }}
      >
        Start the clock
      </Button>
      <RoundButton
        kind="surface"
        icon="check"
        iconSize={25}
        className={s.mic}
        label="Set done"
        onClick={onSkip}
      />
    </>
  )
}

/** No session, or one with nothing in it yet. */
function Nothing({ live }: { live: boolean }) {
  const router = useRouter()
  const [add, setAdd] = useState(false)
  return (
    <Page
      bare={false}
      title={live ? 'Your workout' : undefined}
      back={() => router.push('/plan/')}
      end={
        live ? (
          <Button
            kind="plain"
            onClick={() => {
              useTraining.getState().discard()
              router.replace('/plan/')
            }}
          >
            Close it
          </Button>
        ) : undefined
      }
    >
      <Empty
        title={live ? 'What are we training?' : 'No workout is running'}
        action={
          <div style={{ display: 'grid', gap: 10, width: '100%' }}>
            {live ? (
              <Button kind="solid" size="l" onClick={() => setAdd(true)}>
                Pick an exercise
              </Button>
            ) : (
              <Button kind="solid" size="l" href="/plan/">
                Go to Train
              </Button>
            )}
            <Button size="l" href="/routine/?new=1">
              Build one with me
            </Button>
          </div>
        }
      >
        {live
          ? 'Pick exercises one by one, or tell me and I put it together.'
          : 'Start today’s session, or build one from a sentence.'}
      </Empty>
      <PickExercise
        open={add}
        onClose={() => setAdd(false)}
        onPick={(id) => {
          addExercise(id)
          setAdd(false)
        }}
      />
    </Page>
  )
}
