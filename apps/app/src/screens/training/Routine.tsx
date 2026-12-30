'use client'

import { fatigueOf } from '@syntropy/core/recovery'
import {
  BottomSheet,
  GlassCard,
  Icon,
  IconButton,
  PillButton,
  RowStepper,
  Screen,
  Segmented,
  TextField,
} from '@syntropy/ui'
import { AnimatePresence, motion } from 'motion/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { BottomBar, ModalHeader } from '@/components/BottomBar'
import { ExerciseMedia } from '@/components/ExerciseMedia'
import { PickExercise } from '@/components/PickExercise'
import { talkDraft } from '@/lib/draftTalk'
import { exTitle } from '@/lib/ex'
import { estimateMinutes } from '@/lib/plan'
import { planInput, startRows } from '@/lib/planApply'
import { MON_FIRST, WEEKDAYS } from '@/lib/planEdit'
import { buildSession, fitTo, freshSlots, readAsk } from '@/lib/quickSession'
import { entryMode, newRow, stepFor, swapRow } from '@/lib/session'
import { fmtW, isBwExercise } from '@/lib/training'
import { useDictation } from '@/lib/useDictation'
import { success, tap } from '@/platform/haptics'
import { toast, useProfile, useTraining } from '@/stores'
import type { Routine, RoutineEx, TrainingState } from '@/stores/training'

const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)
const QUICK: [string, string][] = [
  ['fresh', 'Whatever is rested'],
  ['chest', 'Chest'],
  ['back', 'Back'],
  ['shoulders', 'Shoulders'],
  ['arms', 'Arms'],
  ['legs', 'Legs'],
  ['glutes', 'Glutes'],
  ['core', 'Core'],
  ['full body', 'Full body'],
]
const TIMES = [20, 30, 45, 60]
const nearest = (m: number) =>
  TIMES.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), TIMES[0])
const daysOf = (S: TrainingState, id: string) =>
  MON_FIRST.filter((d) => [S.week[String(d)]].flat().includes(id))
const CHANGE =
  /\b(swap|instead|replace|remove|drop|without|add|more|less|no|not|only|change|easier|harder|shorter|longer|first|last|after|before)\b/i

const chip = (on: boolean) => ({
  height: 44,
  padding: '0 15px',
  borderRadius: 22,
  font: 'inherit',
  fontSize: 13.5,
  whiteSpace: 'nowrap' as const,
  cursor: 'pointer',
  background: on ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
  color: on ? '#0A0A0A' : '#FFFFFF',
  border: '1px solid rgba(255,255,255,0.1)',
})

/** One session: said, tapped together from muscles, or built exercise by exercise. */
export function RoutineScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const S = useTraining((s) => s.S)
  const profile = useProfile()
  const existing = S.routines.find((r) => r.id === q.get('id'))
  const [r, setR] = useState<Routine>(
    () =>
      existing ?? {
        id: uid(),
        name: '',
        emoji: 'barbell',
        ex: q.get('ex') ? [newRow(q.get('ex') as string, S)] : [],
      },
  )
  const [picks, setPicks] = useState<string[]>([])
  const [minutes, setMinutes] = useState(() =>
    nearest(existing ? estimateMinutes({ ex: existing.ex }) : profile.sessionMin || 45),
  )
  const [pick, setPick] = useState<'add' | number | null>(null)
  const [say, setSay] = useState('')
  const [answer, setAnswer] = useState('')
  const [busy, setBusy] = useState(false)
  const [daysOpen, setDaysOpen] = useState(false)
  const [days, setDays] = useState<number[]>(() => (existing ? daysOf(S, existing.id) : []))
  const input = useMemo(() => planInput(profile), [profile])
  const ids = useMemo(() => r.ex.map((e) => e.id), [r.ex])

  const rows = (ex: RoutineEx[]) => {
    setR((x) => ({ ...x, ex }))
    setPicks([])
  }
  const patch = (i: number, p: Partial<RoutineEx>) =>
    rows(r.ex.map((e, j) => (j === i ? { ...e, ...p } : e)))
  const move = (i: number, d: -1 | 1) => {
    const ex = [...r.ex]
    const j = i + d
    if (j < 0 || j >= ex.length) return
    ;[ex[i], ex[j]] = [ex[j], ex[i]]
    rows(ex)
  }

  const make = (words: string[], min: number) => {
    setPicks(words)
    if (!words.length) return setR((x) => ({ ...x, ex: [] }))
    const fresh = words.includes('fresh')
    const a = readAsk(words.filter((w) => w !== 'fresh').join(' and '), input.equipment)
    const slots = fresh
      ? freshSlots(fatigueOf(S.workouts as never, Date.now()) as Record<string, number>)
      : a.slots
    setR((x) => ({
      ...x,
      name: fresh ? 'Fresh muscles' : a.name,
      ex: buildSession(slots, min, input, S),
    }))
  }
  // "Build a session for it" from Recovery and the coach.
  const train = q.get('train')
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the screen opens
  useEffect(() => {
    if (train && !existing) make([train], minutes)
  }, [])

  const ask = async (text: string) => {
    const t = text.trim()
    if (!t || busy) return
    setAnswer('')
    const a = readAsk(t, input.equipment)
    const m = a.minutes ?? minutes
    if (!(r.ex.length && CHANGE.test(t)) && !a.open) {
      const made = buildSession(
        a.slots,
        m,
        { ...input, ...(a.equipment ? { equipment: a.equipment } : {}) },
        S,
      )
      if (made.length) {
        rows(made)
        setR((x) => ({ ...x, name: a.name }))
        setMinutes(nearest(m))
        setSay('')
        return tap()
      }
    }
    setBusy(true)
    const res = await talkDraft(
      `${t}. About ${m} minutes.`,
      { routines: [{ ...r, name: r.name || 'Session' }], week: {} },
      'session',
    )
    setBusy(false)
    if (!res.ok) return setAnswer(res.message)
    if ('plan' in res) {
      const ex = res.plan.routines.find((x) => x.id === r.id)?.ex
      if (ex) {
        const before = r
        rows(ex)
        setR((x) => ({ ...x, name: x.name || 'Session' }))
        success()
        toast('Session changed', {
          icon: 'check',
          action: { label: 'Undo', run: () => setR(before) },
        })
      }
    }
    setSay('')
    setAnswer(res.say)
  }
  const mic = useDictation(say, setSay, (t) => void ask(t))

  const final = (): Routine => ({ ...r, name: r.name.trim() || 'Session' })
  const save = () => {
    const T = useTraining.getState()
    T.saveRoutine(final())
    for (const d of MON_FIRST) {
      const has = daysOf(T.S, r.id).includes(d)
      if (days.includes(d) && !has) T.setDay(d, r.id)
      else if (!days.includes(d) && has) T.setDay(d, null)
    }
    success()
    toast('Routine saved')
    router.push('/plan/')
  }
  const start = () => {
    if (S.active) toast(`${S.active.name} is still running`)
    else startRows(final().name, r.ex)
    router.push('/workout/')
  }

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="close" label="Close" onClick={() => router.back()} />}
        title={existing ? 'Edit session' : 'Build a session'}
        sub={r.ex.length ? `ABOUT ${estimateMinutes({ ex: r.ex })} MIN` : undefined}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void ask(say)
        }}
      >
        <label
          className="sy-glass"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 4,
            minHeight: 56,
            padding: '0 6px 0 16px',
            borderRadius: 'var(--sq-22)',
          }}
        >
          <span className="sy-sr-only">Say what you want to train</span>
          <input
            value={say}
            onChange={(e) => setSay(e.target.value)}
            disabled={busy}
            placeholder={
              busy
                ? 'Coach is changing it…'
                : mic.on
                  ? 'Listening…'
                  : r.ex.length
                    ? 'Tell me what to change'
                    : 'Back and biceps, only dumbbells'
            }
            autoComplete="off"
            enterKeyHint="send"
            style={{
              flexGrow: 1,
              minWidth: 0,
              height: 44,
              border: 0,
              outline: 'none',
              background: 'transparent',
              font: 'inherit',
              fontSize: 15,
              color: '#FFFFFF',
            }}
          />
          <IconButton
            icon={mic.on ? 'stop' : 'mic'}
            label={mic.on ? 'Stop listening' : 'Speak'}
            variant="plain"
            onClick={() => void mic.toggle()}
          />
          {say.trim() ? (
            <IconButton
              icon="arrowUp"
              label="Send"
              variant="plain"
              onClick={() => void ask(say)}
              disabled={busy}
            />
          ) : null}
        </label>
      </form>
      {answer ? (
        <p role="status" style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: '#FFE9BD' }}>
          {answer}
        </p>
      ) : null}
      {existing || (r.ex.length && !picks.length) ? null : (
        <div
          role="group"
          aria-label="Muscles"
          style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}
        >
          {QUICK.map(([v, label]) => {
            const on = picks.includes(v)
            return (
              <button
                key={v}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  tap()
                  make(
                    v === 'fresh'
                      ? on
                        ? []
                        : [v]
                      : on
                        ? picks.filter((x) => x !== v)
                        : [...picks.filter((x) => x !== 'fresh'), v],
                    minutes,
                  )
                }}
                style={chip(on)}
              >
                {label}
              </button>
            )
          })}
        </div>
      )}
      {r.ex.length ? (
        <>
          <Segmented
            label="How long, in minutes"
            height={44}
            fill
            value={String(minutes)}
            onChange={(v) => {
              const m = Number(v)
              setMinutes(m)
              if (picks.length) make(picks, m)
              else rows(fitTo(r.ex, m))
            }}
            options={TIMES.map((t) => ({
              value: String(t),
              label: t === 60 ? '60 min' : String(t),
            }))}
          />
          <TextField
            label="Name"
            placeholder="Push, Legs, Upper A…"
            value={r.name}
            onChange={(e) => setR({ ...r, name: e.target.value })}
          />
        </>
      ) : picks.length ? (
        <p style={{ margin: 0, fontSize: 14, color: 'var(--sy-ink-mid)' }}>
          Your gym has nothing for that. Pick another muscle, or change your equipment in the plan
          builder.
        </p>
      ) : null}
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <AnimatePresence initial={false}>
          {r.ex.map((e, i) => {
            const mode = entryMode({ id: e.id, target: e })
            const bw = isBwExercise(e.id)
            const steppers: [string, string, number, number, number, number, keyof RoutineEx][] =
              mode === 'cardio'
                ? [['Minutes', 'minutes', e.min ?? 20, 5, 5, 180, 'min']]
                : [
                    ['Sets', 'sets', e.sets, 1, 1, 10, 'sets'],
                    mode === 'time'
                      ? ['Seconds', 'seconds', e.sec ?? 40, 5, 5, 600, 'sec']
                      : ['Reps', 'reps', e.reps, 1, 1, 50, 'reps'],
                    [
                      bw ? 'Added kg' : 'Weight, kg',
                      'weight',
                      e.weight,
                      stepFor(e.id),
                      bw ? -100 : 0,
                      500,
                      'weight',
                    ],
                  ]
            return (
              <motion.div
                key={`${e.id}-${i}`}
                layout
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, height: 0 }}
              >
                <GlassCard
                  radius={26}
                  padding="12px 10px 12px 12px"
                  style={{ display: 'flex', flexDirection: 'column', gap: 6 }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                    <Link
                      href={`/exercise/guide/?ex=${e.id}`}
                      aria-label={`See how ${exTitle(e.id)} is done`}
                    >
                      <ExerciseMedia exId={e.id} size={64} radius={18} />
                    </Link>
                    <span style={{ flex: 1, fontSize: 16, letterSpacing: '-0.02em', minWidth: 0 }}>
                      {exTitle(e.id)}
                    </span>
                    <IconButton
                      icon="trash"
                      label={`Remove ${exTitle(e.id)}`}
                      iconSize={17}
                      variant="plain"
                      onClick={() => {
                        const before = r
                        rows(r.ex.filter((_, j) => j !== i))
                        toast(`${exTitle(e.id)} removed`, {
                          action: { label: 'Undo', run: () => setR(before) },
                        })
                      }}
                    />
                  </div>
                  {steppers.map(([text, label, value, step, min, max, key]) => (
                    <div
                      key={key}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: 13.5, color: 'var(--sy-ink-mid)' }}>{text}</span>
                      <RowStepper
                        label={label}
                        value={value}
                        step={step}
                        min={min}
                        max={max}
                        display={key === 'weight' ? fmtW(value, bw) : undefined}
                        onChange={(v) =>
                          patch(i, {
                            [key]: v,
                            ...(key === 'reps' && e.repsMin && e.repsMin > v ? { repsMin: v } : {}),
                          })
                        }
                      />
                    </div>
                  ))}
                  <div style={{ display: 'flex', alignItems: 'center' }}>
                    <PillButton
                      variant="ghost"
                      icon="swap"
                      height={44}
                      fontSize={13}
                      onClick={() => setPick(i)}
                      style={{ padding: '0 8px', marginRight: 'auto' }}
                    >
                      Swap
                    </PillButton>
                    <IconButton
                      icon="chevronLeft"
                      label={`Move ${exTitle(e.id)} up`}
                      iconSize={16}
                      variant="plain"
                      disabled={!i}
                      onClick={() => move(i, -1)}
                      style={{ transform: 'rotate(90deg)' }}
                    />
                    <IconButton
                      icon="chevronLeft"
                      label={`Move ${exTitle(e.id)} down`}
                      iconSize={16}
                      variant="plain"
                      disabled={i === r.ex.length - 1}
                      onClick={() => move(i, 1)}
                      style={{ transform: 'rotate(-90deg)' }}
                    />
                  </div>
                </GlassCard>
              </motion.div>
            )
          })}
        </AnimatePresence>
        <PillButton
          variant="outline"
          icon="plus"
          height={52}
          block
          onClick={() => setPick('add')}
          style={{ borderStyle: 'dashed', borderColor: 'rgba(255,255,255,0.3)' }}
        >
          Add exercise
        </PillButton>
        {r.ex.length ? (
          <PillButton
            variant="ghost"
            icon="calendar"
            height={48}
            block
            onClick={() => setDaysOpen(true)}
          >
            {days.length
              ? MON_FIRST.filter((d) => days.includes(d))
                  .map((d) => WEEKDAYS[d])
                  .join(', ')
              : 'Choose its days'}
          </PillButton>
        ) : null}
      </div>
      {existing ? (
        <PillButton
          variant="ghost"
          icon="trash"
          height={44}
          onClick={() => {
            const { routines, week } = S
            useTraining.getState().deleteRoutine(existing.id)
            toast('Routine deleted', {
              action: {
                label: 'Undo',
                run: () =>
                  useTraining.getState().update((x) => {
                    x.routines = routines
                    x.week = week
                  }),
              },
            })
            router.back()
          }}
          style={{ alignSelf: 'center', color: 'var(--sy-ink-soft)' }}
        >
          Delete routine
        </PillButton>
      ) : null}
      {r.ex.length ? (
        <>
          <div style={{ height: 96 }} />
          <BottomBar>
            <PillButton variant="glass" icon="play" onClick={start}>
              Start now
            </PillButton>
            <PillButton icon="check" block onClick={save}>
              Save
            </PillButton>
          </BottomBar>
        </>
      ) : null}
      <PickExercise
        open={pick != null}
        swap={typeof pick === 'number' ? r.ex[pick]?.id : null}
        not={ids}
        onClose={() => setPick(null)}
        onPick={(id) => {
          if (typeof pick === 'number')
            rows(r.ex.map((e, j) => (j === pick ? swapRow(e, id, S) : e)))
          else rows([...r.ex, newRow(id, S)])
          setPick(null)
        }}
      />
      <BottomSheet open={daysOpen} onClose={() => setDaysOpen(false)} title="On which days?">
        <div style={{ display: 'grid', gap: 6 }}>
          {MON_FIRST.map((d) => {
            const on = days.includes(d)
            const now = [S.week[String(d)]]
              .flat()
              .map((x) => S.routines.find((y) => y.id === x)?.name)
              .filter(Boolean)
              .join(' and ')
            return (
              <button
                key={d}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  tap()
                  setDays(on ? days.filter((x) => x !== d) : [...days, d])
                }}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  minHeight: 52,
                  padding: '0 16px',
                  borderRadius: 'var(--sq-18)',
                  font: 'inherit',
                  fontSize: 14.5,
                  color: '#FFFFFF',
                  cursor: 'pointer',
                  background: on ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${on ? 'rgba(255,217,138,0.4)' : 'rgba(255,255,255,0.07)'}`,
                }}
              >
                <span>{WEEKDAYS[d]}</span>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 8,
                    fontSize: 12.5,
                    color: 'var(--sy-ink-soft)',
                  }}
                >
                  {on
                    ? now && existing && !daysOf(S, existing.id).includes(d)
                      ? `Instead of ${now}`
                      : ''
                    : now || 'Rest'}
                  {on ? <Icon name="check" size={18} style={{ color: '#9FC46E' }} /> : null}
                </span>
              </button>
            )
          })}
          <PillButton block onClick={() => setDaysOpen(false)}>
            Done
          </PillButton>
        </div>
      </BottomSheet>
    </Screen>
  )
}
