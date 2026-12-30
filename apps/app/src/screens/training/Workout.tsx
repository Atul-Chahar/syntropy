'use client'

import {
  BottomSheet,
  GlassCard,
  Icon,
  IconButton,
  type IconName,
  PillButton,
  RowStepper,
  Screen,
  Tag,
} from '@syntropy/ui'
import { motion } from 'motion/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { ExerciseMedia } from '@/components/ExerciseMedia'
import { PickExercise } from '@/components/PickExercise'
import { announceRecords } from '@/components/RecordBits'
import { coachLine, lastTime } from '@/lib/liveCoach'
import { recordSets } from '@/lib/records'
import { addRest, skipRest, startRest } from '@/lib/rest'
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
  swapExercise,
} from '@/lib/session'
import {
  elapsed,
  exTitle,
  fmtW,
  isBwExercise,
  sessionNumber,
  setsProgress,
  tagsFor,
} from '@/lib/training'
import { useDictation } from '@/lib/useDictation'
import { useNow } from '@/lib/useNow'
import { success, tap, thud } from '@/platform/haptics'
import { toast, useSettings, useTraining, useUi } from '@/stores'
import type { SetRow } from '@/stores/training'

function RestRing({ left, total }: { left: number; total: number }) {
  const r = 58
  const c = 2 * Math.PI * r
  const frac = total ? Math.max(0, Math.min(1, left / total)) : 0
  const ticks = Array.from({ length: 60 }, (_, i) => {
    const a = (i / 60) * Math.PI * 2 - Math.PI / 2
    return {
      i,
      x1: 68 + 66 * Math.cos(a),
      y1: 68 + 66 * Math.sin(a),
      x2: 68 + 62 * Math.cos(a),
      y2: 68 + 62 * Math.sin(a),
    }
  })
  return (
    <svg width="136" height="136" viewBox="0 0 136 136" aria-hidden="true">
      <defs>
        <linearGradient id="rest-g" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#E10731" />
          <stop offset="1" stopColor="#F0560F" />
        </linearGradient>
      </defs>
      {ticks.map((t) => (
        <line
          key={t.i}
          x1={t.x1}
          y1={t.y1}
          x2={t.x2}
          y2={t.y2}
          stroke="#FFFFFF"
          strokeOpacity={t.i % 5 === 0 ? 0.3 : 0.12}
          strokeWidth="1"
        />
      ))}
      <circle cx="68" cy="68" r={r} fill="none" stroke="rgba(255,255,255,0.07)" strokeWidth="5" />
      <motion.circle
        cx="68"
        cy="68"
        r={r}
        fill="none"
        stroke="url(#rest-g)"
        strokeWidth="5"
        strokeLinecap="round"
        strokeDasharray={c}
        animate={{ strokeDashoffset: c * (1 - frac) }}
        transition={{ duration: 0.9, ease: 'linear' }}
        transform="rotate(-90 68 68)"
      />
    </svg>
  )
}

const mmss = (s: number) =>
  `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(Math.floor(s % 60)).padStart(2, '0')}`

const num = (t: string) => {
  const v = Number(t.replace(',', '.'))
  return t.trim() && Number.isFinite(v) ? v : null
}
const FEEL = [
  { rpe: 7, label: 'Easy' },
  { rpe: 8, label: 'Good' },
  { rpe: 9, label: 'Hard' },
  { rpe: 10, label: 'All out' },
]
type Field = 'w' | 'r' | 'rpe' | 'sec' | 'min' | 'speed'

export function WorkoutScreen() {
  const router = useRouter()
  const S = useTraining((s) => s.S)
  const A = S.active
  const setRow = useTraining((s) => s.setRow)
  const addSet = useTraining((s) => s.addSet)
  const setCurrent = useTraining((s) => s.setCurrent)
  const finish = useTraining((s) => s.finish)
  const discard = useTraining((s) => s.discard)
  const rest = useUi((u) => u.rest)
  const now = useNow(500)
  const restSec = useSettings((x) => x.restSec)
  // What is being typed, until it is a number.
  const [draft, setDraft] = useState<Partial<Record<Field, string>>>({})
  const [sel, setSel] = useState<number | null>(null)
  const [last, setLast] = useState<{ i: number; si: number } | null>(null)
  const [sheet, setSheet] = useState<'more' | 'list' | 'add' | 'swap' | 'finish' | null>(null)
  const [heard, setHeard] = useState('')
  const [holdFrom, setHoldFrom] = useState<number | null>(null)
  const heardRef = useRef<(t: string) => void>(() => {})
  const mic = useDictation('', setHeard, (t) => heardRef.current(t))

  const restLeft = rest ? Math.max(0, (rest.endsAt - now) / 1000) : 0
  useEffect(() => {
    if (rest && restLeft <= 0) {
      success()
      skipRest()
    }
  }, [rest, restLeft])

  const cur = A?.cur ?? 0
  const entry = A?.entries[cur]
  const prev = useMemo(() => (entry ? lastTime(S, entry) : []), [S, entry])
  // Sets in this session that broke a record wear a trophy in place of their number.
  const recs = useMemo(
    () => (entry ? recordSets(S, entry.id, entry.sets) : new Set<number>()),
    [S, entry],
  )
  // biome-ignore lint/correctness/useExhaustiveDependencies: another exercise starts clean
  useEffect(() => {
    setSel(null)
    setDraft({})
    setHoldFrom(null)
  }, [cur, entry?.id])
  const taken = useMemo(() => A?.entries.map((e) => e.id) ?? [], [A?.entries])
  if (A && !entry) {
    return (
      <Screen>
        <GlassCard
          tone="crimson"
          padding={20}
          style={{ marginTop: 40, display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <span style={{ fontSize: 21, letterSpacing: '-0.03em' }}>
            Nothing in this session yet
          </span>
          <span style={{ fontSize: 14, color: 'var(--sy-ink-mid)' }}>
            Add exercises one by one, or build a session first.
          </span>
        </GlassCard>
        <PillButton icon="plus" onClick={() => setSheet('add')}>
          Add an exercise
        </PillButton>
        <PillButton
          variant="ghost"
          onClick={() => {
            discard()
            router.replace('/plan/')
          }}
        >
          Close the session
        </PillButton>
        <PickExercise
          open={sheet === 'add'}
          onClose={() => setSheet(null)}
          onPick={(id) => {
            addExercise(id)
            setSheet(null)
          }}
        />
      </Screen>
    )
  }
  if (!A || !entry) {
    return (
      <Screen>
        <GlassCard padding={20} style={{ marginTop: 40 }}>
          <p style={{ margin: 0, color: 'var(--sy-ink-mid)' }}>
            No session running. Start one from your plan.
          </p>
        </GlassCard>
        <PillButton href="/plan/" icon="dumbbell">
          Open plan
        </PillButton>
      </Screen>
    )
  }

  const bw = isBwExercise(entry.id)
  const mode = entryMode(entry)
  const nextIdx = entry.sets.findIndex((s) => !s.done)
  // The set with open fields: the next one, or any other one that was tapped.
  const activeIdx = sel != null && entry.sets[sel] ? sel : nextIdx
  const openAt = (from: number) =>
    A.entries.findIndex((e, i) => i >= from && i !== cur && e.sets.some((x) => !x.done))
  const nextAt = openAt(cur + 1) >= 0 ? openAt(cur + 1) : openAt(0)
  const nextEntry = nextAt >= 0 ? A.entries[nextAt] : undefined
  const prog = setsProgress(A)
  const tags = tagsFor(entry.id)
  const nextRow = nextIdx >= 0 ? entry.sets[nextIdx] : null
  const row = activeIdx >= 0 ? entry.sets[activeIdx] : null
  const secs = S.exRest?.[entry.id] ?? restSec
  const plates = row && mode === 'reps' ? platesFor(S, entry.id, row.w) : null
  const holdSec = holdFrom ? Math.max(0, Math.floor((now - holdFrom) / 1000)) : 0
  const nextLabel = nextRow
    ? setText(nextRow, mode, bw)
    : nextEntry
      ? exTitle(nextEntry.id)
      : 'All sets done'

  const type = (key: Field, text: string) => {
    setDraft((d) => ({ ...d, [key]: text }))
    const v = num(text)
    if (v == null || activeIdx < 0) return
    if (key === 'w') return setWeightOn(cur, activeIdx, Math.min(500, Math.max(bw ? -100 : 0, v)))
    const at = {
      r: [1, 100],
      rpe: [6, 10],
      sec: [1, 3600],
      min: [1, 600],
      speed: [0, 40],
    }[key]
    if (v < at[0] || v > at[1]) return
    setRow(cur, activeIdx, { [key]: key === 'speed' || key === 'rpe' ? v : Math.round(v) })
  }
  const pick = (i: number) => {
    tap()
    setDraft({})
    setSel(i === activeIdx && sel != null ? null : i)
  }
  const complete = (i: number, over: Partial<SetRow> = {}) => {
    const patch: Partial<SetRow> = { ...over, done: true }
    if (patch.w != null) setWeightOn(cur, i, patch.w)
    setRow(cur, i, patch)
    const rows = entry.sets.map((s, j) => (j === i ? { ...s, ...patch } : s))
    if (!announceRecords(S, entry.id, rows, i)) thud()
    setDraft({})
    setSel(null)
    setHeard('')
    setHoldFrom(null)
    setLast({ i: cur, si: i })
    const open = rows.findIndex((s) => !s.done)
    const wait = isWarmup(rows[i]) ? Math.min(45, secs) : secs
    if (open >= 0) startRest(`Next: set ${open + 1} of ${rows.length}`, wait)
    else if (nextEntry) {
      startRest(`Next: ${exTitle(nextEntry.id)}`, wait)
      setTimeout(() => setCurrent(nextAt), 500)
    } else success()
  }
  const toggle = (i: number) => {
    if (!entry.sets[i].done) return complete(i)
    tap()
    setRow(cur, i, { done: false })
  }
  heardRef.current = (t) => {
    const said = readSet(t, mode)
    if (!said) return toast('Try “72.5 for 8”, or “done”')
    if (said.kind === 'skip') return skipRest()
    if (said.kind === 'next') return nextAt >= 0 ? setCurrent(nextAt) : undefined
    if (nextIdx < 0 && sel == null) return toast('Every set is done')
    if (said.kind === 'done') return complete(activeIdx)
    const { kind: _, ...values } = said
    complete(activeIdx, values)
  }
  const felt = last ? A.entries[last.i]?.sets[last.si] : undefined
  const fields: { key: Field; head: string; label: string; width: number }[] =
    mode === 'cardio'
      ? [
          { key: 'min', head: 'MIN', label: 'Minutes', width: 56 },
          { key: 'speed', head: 'KM/H', label: 'Speed in kilometres an hour', width: 44 },
        ]
      : [
          { key: 'w', head: 'KG', label: 'Weight in kilograms', width: 56 },
          mode === 'time'
            ? { key: 'sec', head: 'SEC', label: 'Seconds', width: 44 }
            : { key: 'r', head: 'REPS', label: 'Reps', width: 44 },
        ]
  const cols = [
    ...fields,
    { key: 'rpe' as Field, head: 'RPE', label: 'Effort, 6 to 10', width: 40 },
  ]

  const doFinish = () => {
    skipRest()
    const s = finish()
    router.replace(s?.workout.entries.length ? `/workout/summary/?id=${s.workout.id}` : '/plan/')
  }

  return (
    <Screen>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            className="sy-mono"
            style={{
              fontSize: 11,
              letterSpacing: '0.06em',
              color: 'var(--sy-ink-soft)',
              display: 'flex',
              gap: 8,
              alignItems: 'center',
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: 3,
                background: '#F0560F',
                animation: 'sy-pulse 1.4s ease-in-out infinite',
              }}
            />
            {A.name.toUpperCase()} · {elapsed(A, now)}
          </div>
          <h1 style={{ margin: 0, fontSize: 28, fontWeight: 300, letterSpacing: '-0.04em' }}>
            Session {sessionNumber(S)}
          </h1>
        </div>
        <button
          type="button"
          onClick={() => (prog.done && prog.done === prog.total ? doFinish() : setSheet('finish'))}
          style={{
            height: 44,
            padding: '0 20px',
            borderRadius: 22,
            display: 'flex',
            alignItems: 'center',
            fontSize: 14,
            font: 'inherit',
            cursor: 'pointer',
            color: '#FFD98A',
            border: '1px solid rgba(255,217,138,0.35)',
            background: 'rgba(240,86,15,0.08)',
          }}
        >
          Finish
        </button>
      </header>

      <GlassCard
        as="section"
        aria-label="Rest timer"
        padding={16}
        style={{ display: 'flex', gap: 18, alignItems: 'center' }}
      >
        <div style={{ position: 'relative', width: 136, height: 136, flexShrink: 0 }}>
          <RestRing left={restLeft} total={rest?.total ?? 1} />
          <div
            style={{
              position: 'absolute',
              inset: 0,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4,
            }}
          >
            <span className="sy-dot" style={{ fontSize: 30, lineHeight: 1 }}>
              {rest ? mmss(restLeft) : 'GO'}
            </span>
            <span
              className="sy-mono"
              style={{ fontSize: 11, letterSpacing: '0.08em', color: 'var(--sy-ink-soft)' }}
            >
              {rest ? 'REST' : 'READY'}
            </span>
          </div>
        </div>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 12, flexGrow: 1, minWidth: 0 }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            <div className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
              {nextIdx >= 0 ? `NEXT · SET ${nextIdx + 1} OF ${entry.sets.length}` : 'NEXT'}
            </div>
            <div
              style={{
                fontSize: 16,
                letterSpacing: '-0.02em',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {nextLabel}
            </div>
            <div style={{ fontSize: 12, color: 'var(--sy-ink-soft)' }}>
              {entry.plan?.kind && entry.plan.kind !== 'off'
                ? 'Progression applied'
                : 'Target RPE 8'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <button
              type="button"
              onClick={() => (rest ? addRest(15) : startRest('Rest', secs))}
              style={{
                height: 44,
                flexGrow: 1,
                borderRadius: 22,
                fontSize: 13,
                font: 'inherit',
                color: '#FFFFFF',
                cursor: 'pointer',
                background: 'rgba(255,255,255,0.06)',
                border: '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {rest ? '+15 s' : 'Rest'}
            </button>
            <button
              type="button"
              onClick={skipRest}
              disabled={!rest}
              style={{
                height: 44,
                flexGrow: 1,
                borderRadius: 22,
                fontSize: 13,
                font: 'inherit',
                cursor: 'pointer',
                background: '#FFFFFF',
                color: '#0A0A0A',
                border: 0,
                fontWeight: 500,
                opacity: rest ? 1 : 0.5,
              }}
            >
              Skip
            </button>
          </div>
        </div>
      </GlassCard>

      {rest && last && felt?.done && !isWarmup(felt) && felt.r ? (
        <div
          role="group"
          aria-label="How was that set?"
          style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
        >
          <span style={{ fontSize: 13, color: 'var(--sy-ink-mid)', padding: '0 4px' }}>
            How was that set?
          </span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 6 }}>
            {FEEL.map((f) => {
              const on = felt.rpe === f.rpe
              return (
                <button
                  key={f.rpe}
                  type="button"
                  aria-pressed={on}
                  onClick={() => {
                    tap()
                    setRow(last.i, last.si, { rpe: on ? undefined : f.rpe })
                  }}
                  style={{
                    height: 44,
                    padding: 0,
                    borderRadius: 22,
                    font: 'inherit',
                    fontSize: 13.5,
                    cursor: 'pointer',
                    background: on ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                    color: on ? '#0A0A0A' : '#FFFFFF',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  {f.label}
                </button>
              )
            })}
          </div>
        </div>
      ) : null}

      <GlassCard
        as="section"
        aria-label="Current exercise"
        padding="18px 12px 12px"
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'flex-start',
            padding: '0 6px',
            gap: 12,
          }}
        >
          <Link
            href={`/exercise/guide/?ex=${entry.id}`}
            aria-label={`See how ${exTitle(entry.id)} is done`}
            style={{ position: 'relative', flexShrink: 0 }}
          >
            <ExerciseMedia key={entry.id} exId={entry.id} size={84} radius={22} />
          </Link>
          <div
            style={{ display: 'flex', flexDirection: 'column', gap: 8, minWidth: 0, flexGrow: 1 }}
          >
            <h2 style={{ margin: 0, fontSize: 20, fontWeight: 400, letterSpacing: '-0.03em' }}>
              <Link
                href={`/workout/exercise/?i=${cur}`}
                style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
              >
                {exTitle(entry.id)}
                <Icon name="chevronRight" size={16} style={{ color: 'var(--sy-ink-dim)' }} />
              </Link>
            </h2>
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {tags.primary.map((t) => (
                <Tag key={t} tone="ember">
                  {t}
                </Tag>
              ))}
              {tags.secondary.map((t) => (
                <Tag key={t}>{t}</Tag>
              ))}
            </div>
          </div>
          <IconButton
            icon="more"
            label="Exercise options"
            variant="outline"
            onClick={() => setSheet('more')}
            style={{ borderColor: 'rgba(255,255,255,0.1)' }}
          />
        </div>
        <div
          className="sy-mono"
          aria-hidden="true"
          style={{
            display: 'grid',
            gridTemplateColumns: '26px minmax(0,1fr) 56px 44px 40px 44px',
            gap: 5,
            padding: '0 9px',
            fontSize: 10,
            letterSpacing: '0.08em',
            color: 'var(--sy-ink-dim)',
          }}
        >
          <span>SET</span>
          <span>PREV</span>
          {cols.map((c) => (
            <span key={c.key} style={{ textAlign: 'center' }}>
              {c.head}
            </span>
          ))}
          <span />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {entry.sets.map((row, i) => {
            const active = i === activeIdx
            const warm = row.phase === 'warmup' || row.warmup
            const n = warm
              ? 'W'
              : String(
                  entry.sets.slice(0, i + 1).filter((s) => !(s.phase === 'warmup' || s.warmup))
                    .length,
                )
            const p = prev[i]
            const fg = row.done ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.4)'
            const show = (k: Field) => (k === 'w' ? fmtW(row.w, bw) : String(row[k] ?? '–'))
            return (
              <div
                key={i}
                style={{
                  display: 'grid',
                  gridTemplateColumns: '26px minmax(0,1fr) 56px 44px 40px 44px',
                  gap: 5,
                  alignItems: 'center',
                  height: 54,
                  padding: '0 8px',
                  borderRadius: 'var(--sq-18)',
                  background: active ? 'rgba(255,255,255,0.07)' : 'transparent',
                  border: `1px solid ${active ? 'rgba(255,217,138,0.28)' : 'transparent'}`,
                  transition: 'background 250ms',
                }}
              >
                {recs.has(i) ? (
                  <span
                    role="img"
                    aria-label={`Set ${n}, new record`}
                    style={{ display: 'flex', color: '#FFD98A' }}
                  >
                    <Icon name="trophy" size={15} />
                  </span>
                ) : (
                  <span
                    className="sy-mono"
                    style={{ fontSize: 12, color: warm ? '#FFD98A' : 'var(--sy-ink-mid)' }}
                  >
                    {n}
                  </span>
                )}
                <span
                  className="sy-mono"
                  style={{
                    fontSize: 10.5,
                    lineHeight: 1.3,
                    color: 'var(--sy-ink-dim)',
                    minWidth: 0,
                  }}
                >
                  {p ? setText(p, mode, bw) : '–'}
                </span>
                {cols.map((c) =>
                  active ? (
                    <input
                      key={c.key}
                      className="sy-mono"
                      aria-label={`${c.label}, set ${n}`}
                      inputMode="decimal"
                      value={draft[c.key] ?? (row[c.key] == null ? '' : String(row[c.key]))}
                      placeholder={c.key === 'rpe' ? '8' : '0'}
                      onFocus={(e) => e.target.select()}
                      onChange={(e) => type(c.key, e.target.value)}
                      onBlur={() => setDraft({})}
                      style={{
                        width: c.width,
                        height: 44,
                        borderRadius: 'var(--sq-12)',
                        border: `1px solid ${c === cols[0] ? 'rgba(255,217,138,0.5)' : 'rgba(255,255,255,0.14)'}`,
                        background: 'rgba(255,255,255,0.06)',
                        textAlign: 'center',
                        fontSize: 13,
                        outline: 'none',
                        padding: 0,
                        color: '#FFFFFF',
                      }}
                    />
                  ) : (
                    <button
                      key={c.key}
                      type="button"
                      className="sy-mono"
                      aria-label={`Change set ${n}, ${c.label}: ${show(c.key)}`}
                      onClick={() => pick(i)}
                      style={{
                        height: 44,
                        padding: 0,
                        border: 0,
                        background: 'transparent',
                        fontSize: 13,
                        color: fg,
                        cursor: 'pointer',
                      }}
                    >
                      {show(c.key)}
                    </button>
                  ),
                )}
                <button
                  type="button"
                  onClick={() => toggle(i)}
                  aria-pressed={row.done}
                  aria-label={`Mark set ${n} ${row.done ? 'not done' : 'done'}`}
                  style={{
                    width: 44,
                    height: 44,
                    borderRadius: 22,
                    padding: 0,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    border: `1px solid ${row.done ? '#9FC46E' : 'rgba(255,255,255,0.14)'}`,
                    background: row.done ? '#9FC46E' : 'transparent',
                    color: row.done ? '#0A0A0A' : 'var(--sy-ink-dim)',
                    transition: 'background 200ms',
                  }}
                >
                  <Icon name="check" size={18} stroke={2} />
                </button>
              </div>
            )
          })}
        </div>
        {plates ? (
          <p
            style={{
              margin: 0,
              padding: '0 8px',
              fontSize: 12.5,
              color: 'var(--sy-ink-mid)',
            }}
          >
            {plates.side.length
              ? `On each side: ${plates.side.join(' + ')} kg. The bar is ${plates.bar} kg.`
              : `Just the bar, ${plates.bar} kg.`}
            {plates.rest ? ` ${plates.rest} kg a side cannot be made with normal plates.` : ''}
          </p>
        ) : null}
        <p
          aria-live="polite"
          style={{
            margin: 0,
            padding: '10px 12px',
            borderRadius: 'var(--sq-16)',
            fontSize: 13.5,
            lineHeight: 1.45,
            background: 'rgba(255,217,138,0.07)',
            color: '#FFE9BD',
          }}
        >
          {mic.on
            ? heard || 'Listening. Say what you did, like “72.5 for 8”.'
            : coachLine(S, entry, activeIdx)}
        </p>
        <div style={{ display: 'flex', gap: 8 }}>
          {row ? (
            <>
              <PillButton
                height={52}
                icon="check"
                block
                onClick={() => {
                  if (sel != null && row.done) {
                    tap()
                    return setSel(null)
                  }
                  if (mode !== 'time') return complete(activeIdx)
                  if (holdFrom) return complete(activeIdx, { sec: Math.max(1, holdSec) })
                  thud()
                  setHoldFrom(Date.now())
                }}
              >
                {sel != null && row.done
                  ? 'Save changes'
                  : mode === 'time'
                    ? holdFrom
                      ? `Stop at ${holdSec} s`
                      : 'Start the clock'
                    : 'Set done'}
              </PillButton>
              <IconButton
                icon={mic.on ? 'stop' : 'mic'}
                size={52}
                label={mic.on ? 'Stop listening' : 'Say what you lifted'}
                onClick={() => {
                  setHeard('')
                  void mic.toggle()
                }}
              />
            </>
          ) : (
            <PillButton
              height={52}
              block
              onClick={() => (nextAt >= 0 ? setCurrent(nextAt) : doFinish())}
            >
              {nextEntry ? `On to ${exTitle(nextEntry.id)}` : 'Finish and save'}
            </PillButton>
          )}
        </div>
        <div style={{ display: 'flex', justifyContent: 'center', gap: 4 }}>
          <PillButton
            variant="ghost"
            icon="plus"
            height={44}
            fontSize={13}
            onClick={() => addSet(cur)}
          >
            Add set
          </PillButton>
          <PillButton
            variant="ghost"
            icon="swap"
            height={44}
            fontSize={13}
            onClick={() => setSheet('swap')}
          >
            Swap exercise
          </PillButton>
        </div>
      </GlassCard>

      {nextEntry ? (
        <section aria-label="Up next" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <div
            className="sy-mono"
            style={{
              fontSize: 11,
              letterSpacing: '0.06em',
              color: 'var(--sy-ink-dim)',
              padding: '0 4px',
            }}
          >
            UP NEXT
          </div>
          <GlassCard
            onClick={() => setCurrent(nextAt)}
            radius={22}
            padding="0 18px"
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: 60,
            }}
          >
            <span style={{ fontSize: 15 }}>{exTitle(nextEntry.id)}</span>
            <span className="sy-mono" style={{ fontSize: 12, color: 'var(--sy-ink-soft)' }}>
              {nextEntry.sets.length} × {nextEntry.target?.reps ?? nextEntry.sets[0]?.r}
            </span>
          </GlassCard>
        </section>
      ) : null}
      <div
        style={{ textAlign: 'center', fontSize: 12, color: 'var(--sy-ink-dim)' }}
        className="sy-mono"
      >
        {prog.done} / {prog.total} SETS · EXERCISE {cur + 1} / {A.entries.length}
      </div>

      <PillButton variant="ghost" height={44} fontSize={13.5} onClick={() => setSheet('list')}>
        All exercises
      </PillButton>

      <BottomSheet open={sheet === 'more'} onClose={() => setSheet(null)} title={exTitle(entry.id)}>
        <div style={{ display: 'grid', gap: 8 }}>
          {(
            [
              ['play', 'See how it is done', () => router.push(`/exercise/guide/?ex=${entry.id}`)],
              ['swap', 'Swap it for another', () => setSheet('swap')],
              ...(mode === 'reps' && !bw
                ? [
                    [
                      'flame',
                      'Add a warm-up set',
                      () => {
                        addWarmup(cur)
                        setSel(null)
                        setSheet(null)
                      },
                    ],
                  ]
                : []),
              ...(entry.sets.length > 1
                ? [
                    [
                      'minus',
                      `Remove set ${(row ? activeIdx : entry.sets.length - 1) + 1}`,
                      () => {
                        removeSet(cur, row ? activeIdx : entry.sets.length - 1)
                        setSel(null)
                        setSheet(null)
                      },
                    ],
                  ]
                : []),
              [
                'trash',
                'Take it out today',
                () => {
                  const was = entry
                  const at = cur
                  removeExercise(cur)
                  setLast(null)
                  setSheet(null)
                  toast(`${exTitle(was.id)} is out`, {
                    action: {
                      label: 'Undo',
                      run: () =>
                        useTraining.getState().update((x) => {
                          if (!x.active) return
                          x.active.entries.splice(at, 0, was)
                          x.active.cur = at
                        }),
                    },
                  })
                },
              ],
            ] as [IconName, string, () => void][]
          ).map(([icon, label, run]) => (
            <PillButton key={label} variant="glass" height={52} icon={icon} block onClick={run}>
              {label}
            </PillButton>
          ))}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingTop: 6,
            }}
          >
            <span style={{ fontSize: 14.5 }}>Rest after each set</span>
            <RowStepper
              label="rest"
              value={secs}
              step={15}
              min={15}
              max={600}
              display={mmss(secs)}
              onChange={(v) =>
                useTraining.getState().update((x) => {
                  x.exRest = { ...x.exRest, [entry.id]: v }
                })
              }
            />
          </div>
        </div>
      </BottomSheet>
      <PickExercise
        open={sheet === 'add' || sheet === 'swap'}
        swap={sheet === 'swap' ? entry.id : null}
        not={taken}
        onClose={() => setSheet(null)}
        onPick={(id) => {
          if (sheet === 'swap') swapExercise(cur, id)
          else addExercise(id)
          setLast(null)
          setSheet(null)
          skipRest()
        }}
      />
      <BottomSheet
        open={sheet === 'list'}
        onClose={() => setSheet(null)}
        title="Exercises in this session"
      >
        <div style={{ display: 'grid', gap: 6 }}>
          {A.entries.map((e, i) => {
            const d = e.sets.filter((s) => s.done).length
            const move = (to: number) => {
              const list = [...A.entries]
              ;[list[i], list[to]] = [list[to], list[i]]
              setLast(null)
              orderExercises(list)
            }
            return (
              <div
                key={`${e.id}-${i}`}
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0,1fr) 44px 44px',
                  alignItems: 'center',
                  borderRadius: 'var(--sq-18)',
                  background: i === cur ? 'rgba(255,255,255,0.1)' : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${i === cur ? 'rgba(255,217,138,0.4)' : 'rgba(255,255,255,0.07)'}`,
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setCurrent(i)
                    setSheet(null)
                  }}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    gap: 10,
                    minHeight: 54,
                    padding: '0 6px 0 16px',
                    border: 0,
                    background: 'transparent',
                    textAlign: 'left',
                    font: 'inherit',
                    cursor: 'pointer',
                    color: '#FFFFFF',
                  }}
                >
                  <span style={{ fontSize: 14.5 }}>{exTitle(e.id)}</span>
                  <span
                    className="sy-mono"
                    style={{
                      fontSize: 12,
                      color: d === e.sets.length ? '#9FC46E' : 'var(--sy-ink-soft)',
                    }}
                  >
                    {d}/{e.sets.length}
                  </span>
                </button>
                <IconButton
                  icon="chevronLeft"
                  label={`Move ${exTitle(e.id)} up`}
                  iconSize={16}
                  variant="plain"
                  disabled={!i}
                  onClick={() => move(i - 1)}
                  style={{ transform: 'rotate(90deg)' }}
                />
                <IconButton
                  icon="chevronLeft"
                  label={`Move ${exTitle(e.id)} down`}
                  iconSize={16}
                  variant="plain"
                  disabled={i === A.entries.length - 1}
                  onClick={() => move(i + 1)}
                  style={{ transform: 'rotate(-90deg)' }}
                />
              </div>
            )
          })}
          <PillButton
            variant="outline"
            icon="plus"
            height={52}
            block
            onClick={() => setSheet('add')}
          >
            Add an exercise
          </PillButton>
        </div>
      </BottomSheet>
      <BottomSheet
        open={sheet === 'finish'}
        onClose={() => setSheet(null)}
        title={prog.done < prog.total ? 'Finish early?' : 'Finish session'}
      >
        <p
          style={{
            margin: '0 0 16px',
            fontSize: 14,
            lineHeight: 1.5,
            color: 'var(--sy-ink-mid)',
          }}
        >
          {prog.done === 0
            ? 'No sets are checked off yet.'
            : prog.done < prog.total
              ? `${prog.total - prog.done} sets are still unchecked. Unchecked sets are not saved.`
              : 'Every set is done. Nicely worked.'}
        </p>
        <div style={{ display: 'grid', gap: 8 }}>
          <PillButton icon="check" block onClick={doFinish} disabled={prog.done === 0}>
            Finish and save
          </PillButton>
          <PillButton
            variant="ghost"
            height={48}
            block
            onClick={() => {
              const was = A
              skipRest()
              discard()
              router.replace('/plan/')
              toast('Session discarded', {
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
            Discard session
          </PillButton>
        </div>
      </BottomSheet>
    </Screen>
  )
}
