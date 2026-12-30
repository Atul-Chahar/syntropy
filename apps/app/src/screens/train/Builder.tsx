'use client'

import { fatigueOf } from '@syntropy/core/recovery'
import { Button, Chips, Empty, List, Page, RoundButton, Row, Seg, Sheet } from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { AskBar, Asked } from '@/components/AskBar'
import { talkDraft } from '@/lib/draftTalk'
import { estimateMinutes } from '@/lib/plan'
import { planInput, startRows } from '@/lib/planApply'
import { MON_FIRST, WEEKDAYS } from '@/lib/planEdit'
import { buildSession, fitTo, freshSlots, readAsk } from '@/lib/quickSession'
import { newRow } from '@/lib/session'
import { success, tap } from '@/platform/haptics'
import { toast, useProfile, useTraining } from '@/stores'
import type { Routine, RoutineEx, TrainingState } from '@/stores/training'
import s from './Builder.module.css'
import { ExerciseList } from './ExerciseList'

const QUICK = [
  { value: 'fresh', label: 'Whatever is rested' },
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'arms', label: 'Arms' },
  { value: 'legs', label: 'Legs' },
  { value: 'glutes', label: 'Glutes' },
  { value: 'core', label: 'Core' },
  { value: 'full body', label: 'Full body' },
]
const TIMES = [20, 30, 45, 60]
const nearest = (m: number) =>
  TIMES.reduce((a, b) => (Math.abs(b - m) < Math.abs(a - m) ? b : a), TIMES[0])
const newId = () => `r${Date.now().toString(36)}`
const daysOf = (S: TrainingState, id: string) =>
  MON_FIRST.filter((d) => [S.week[String(d)]].flat().includes(id))

/** One session: said, tapped together, or an existing one being changed. */
export function BuilderScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const S = useTraining((t) => t.S)
  const profile = useProfile()
  const saved = S.routines.find((r) => r.id === q.get('id'))
  const [id] = useState(() => saved?.id ?? newId())
  const [name, setName] = useState(saved?.name ?? '')
  const [rows, setRows] = useState<RoutineEx[]>(() => {
    if (saved) return saved.ex
    const ex = q.get('ex')
    return ex ? [newRow(ex, S)] : []
  })
  const [picks, setPicks] = useState<string[]>([])
  // "Build a session for it" from Recovery and the coach.
  const train = q.get('train')
  // biome-ignore lint/correctness/useExhaustiveDependencies: once, when the screen opens
  useEffect(() => {
    if (train && !saved) make([train], minutes)
  }, [])
  const [kit, setKit] = useState<string[] | undefined>()
  const [minutes, setMinutes] = useState(() =>
    nearest(saved ? estimateMinutes({ ex: saved.ex }) : profile.sessionMin || 45),
  )
  const [asked, setAsked] = useState<{ you: string; coach?: string }>()
  const [busy, setBusy] = useState(false)
  const [sheet, setSheet] = useState<'days' | 'more' | null>(null)
  const [days, setDays] = useState<string[]>(() => (saved ? daysOf(S, id).map(String) : []))
  const input = useMemo(
    () => ({ ...planInput(profile), ...(kit?.length ? { equipment: kit } : {}) }),
    [profile, kit],
  )
  const est = estimateMinutes({ ex: rows })
  const changed =
    !!saved && (saved.name !== name.trim() || JSON.stringify(saved.ex) !== JSON.stringify(rows))

  const make = (words: string[], min: number) => {
    setPicks(words)
    if (!words.length) return setRows([])
    const fresh = words.includes('fresh')
    const a = readAsk(words.filter((w) => w !== 'fresh').join(' and '), input.equipment)
    const slots = fresh
      ? freshSlots(fatigueOf(S.workouts as never, Date.now()) as Record<string, number>)
      : a.slots
    setRows(buildSession(slots, min, input, S))
    setName(fresh ? 'Fresh muscles' : a.name)
  }
  const time = (v: string) => {
    const m = Number(v)
    setMinutes(m)
    if (picks.length) make(picks, m)
    else if (rows.length) setRows(fitTo(rows, m))
  }
  const ask = async (text: string) => {
    const a = readAsk(text, planInput(profile).equipment)
    const edit =
      rows.length > 0 &&
      /\b(swap|instead|replace|remove|drop|without|add|more|less|no|not|only|change|easier|harder|shorter|longer|first|last|after|before)\b/i.test(
        text,
      )
    if (!edit && !a.open) {
      const m = a.minutes ?? minutes
      setMinutes(nearest(m))
      setKit(a.equipment)
      setPicks([])
      const made = buildSession(
        a.slots,
        m,
        { ...planInput(profile), ...(a.equipment ? { equipment: a.equipment } : {}) },
        S,
      )
      if (made.length) {
        setRows(made)
        setName(a.name)
        setAsked({ you: text })
        return tap()
      }
    }
    setAsked({ you: text })
    setBusy(true)
    const r = await talkDraft(
      `${text}. About ${a.minutes ?? minutes} minutes.`,
      { routines: [{ id, name: name || 'Session', ex: rows }], week: {} },
      'session',
    )
    setBusy(false)
    if (!r.ok) return setAsked({ you: text, coach: r.message })
    if ('plan' in r) {
      setRows(r.plan.routines.find((x) => x.id === id)?.ex ?? rows)
      setPicks([])
      if (!name) setName('Session')
      success()
    }
    setAsked({ you: text, coach: r.say })
  }

  const routine = (): Routine => ({ ...saved, id, name: name.trim() || 'Session', ex: rows })
  const save = (on: string[]) => {
    const T = useTraining.getState()
    T.saveRoutine(routine())
    for (const d of MON_FIRST) {
      const has = daysOf(T.S, id).includes(d)
      if (on.includes(String(d))) T.setDay(d, id)
      else if (has) T.setDay(d, null)
    }
    success()
    toast(saved ? 'Saved' : `${routine().name} is in your week`, { icon: 'check' })
    router.push('/plan/')
  }
  const start = () => {
    if (S.active) {
      toast(`${S.active.name} is still running`)
      return router.push('/workout/')
    }
    if (saved && !changed) useTraining.getState().start([id])
    else startRows(name.trim() || 'Session', rows)
    router.push('/workout/')
  }

  return (
    <Page
      back={() => router.back()}
      end={
        saved ? (
          <RoundButton
            kind="plain"
            icon="more"
            iconSize={24}
            label="More"
            onClick={() => setSheet('more')}
          />
        ) : undefined
      }
      foot={
        rows.length ? (
          changed ? (
            <>
              <Button kind="solid" size="l" grow onClick={() => save(days)}>
                Save
              </Button>
              <Button size="l" onClick={start}>
                Start now
              </Button>
            </>
          ) : (
            <>
              <Button kind="solid" size="l" grow onClick={start}>
                Start now
              </Button>
              <Button size="l" onClick={() => setSheet('days')}>
                {saved ? 'Change days' : 'Save to my week'}
              </Button>
            </>
          )
        ) : undefined
      }
    >
      {rows.length ? (
        <input
          className={`k-hero ${s.name}`}
          aria-label="Name of the session"
          value={name}
          placeholder="Name it"
          onChange={(e) => setName(e.target.value.slice(0, 40))}
        />
      ) : (
        <h1 className="k-hero">What are we training?</h1>
      )}

      <Asked you={asked?.you} coach={asked?.coach} />
      <AskBar
        label="Say what you want to train"
        placeholder={rows.length ? 'Tell me what to change' : 'Back and biceps, only dumbbells'}
        busy={busy}
        onAsk={(t) => void ask(t)}
      />
      {saved || (rows.length && !picks.length) ? null : (
        <Chips
          label="Muscles"
          raised
          options={QUICK}
          value={picks}
          onToggle={(v) => {
            tap()
            make(
              v === 'fresh'
                ? picks.includes(v)
                  ? []
                  : [v]
                : picks.includes(v)
                  ? picks.filter((x) => x !== v)
                  : [...picks.filter((x) => x !== 'fresh'), v],
              minutes,
            )
          }}
        />
      )}
      {rows.length || picks.length ? (
        <Seg
          label="How long"
          options={TIMES.map((t) => ({ value: String(t), label: `${t} min` }))}
          value={String(minutes)}
          onChange={time}
        />
      ) : null}
      {rows.length ? (
        <>
          <ExerciseList
            rows={rows}
            equipment={kit}
            onChange={(r) => {
              setRows(r)
              setPicks([])
            }}
          />
          <p className={s.says}>
            <CoachFace size={36} />
            <span>
              {`About ${est} minutes. `}
              {rows.some((r) => S.exWeights[r.id])
                ? 'Weights come from your last sessions.'
                : 'Pick weights you could lift 12 times, and I take it from there.'}
            </span>
          </p>
        </>
      ) : picks.length ? (
        <Empty title="Your gym has nothing for that">
          Pick another muscle, or change your equipment in Edit my week.
        </Empty>
      ) : null}

      <Sheet
        open={sheet === 'days'}
        onClose={() => setSheet(null)}
        title="On which days?"
        foot={
          <Button
            kind="solid"
            size="l"
            block
            onClick={() => {
              setSheet(null)
              save(days)
            }}
          >
            {days.length ? 'Save' : 'Save without a day'}
          </Button>
        }
      >
        <List label="Days">
          {MON_FIRST.map((d) => {
            const now = [S.week[String(d)]]
              .flat()
              .map((x) => S.routines.find((r) => r.id === x)?.name)
              .filter(Boolean)
              .join(' and ')
            const on = days.includes(String(d))
            return (
              <Row
                key={d}
                title={WEEKDAYS[d]}
                sub={
                  on
                    ? now && !daysOf(S, id).includes(d)
                      ? `Instead of ${now}`
                      : undefined
                    : now || 'Rest'
                }
                aria-pressed={on}
                chevron={false}
                end={<span className={s.dot} data-on={on} />}
                onClick={() => {
                  tap()
                  setDays(on ? days.filter((x) => x !== String(d)) : [...days, String(d)])
                }}
              />
            )
          })}
        </List>
      </Sheet>
      <Sheet open={sheet === 'more'} onClose={() => setSheet(null)} title={name || 'Session'}>
        <List label="This session">
          <Row title="Change days" onClick={() => setSheet('days')} />
          <Row
            title="Delete this session"
            chevron={false}
            onClick={() => {
              const T = useTraining.getState()
              const { routines, week } = T.S
              T.deleteRoutine(id)
              router.push('/plan/')
              toast(`${name} is gone`, {
                action: {
                  label: 'Undo',
                  run: () =>
                    T.update((x) => {
                      x.routines = routines
                      x.week = week
                    }),
                },
              })
            }}
          />
        </List>
      </Sheet>
    </Page>
  )
}
