'use client'

import { Button } from '@syntropy/ui/kit'
import { motion, useReducedMotion } from 'motion/react'
import { useEffect, useRef } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { moveFor } from '@/coach/forExercise'
import { nextLine } from '@/lib/liveCoach'
import { addRest, skipRest } from '@/lib/rest'
import { exTitle } from '@/lib/training'
import { useNow } from '@/lib/useNow'
import { success, tap } from '@/platform/haptics'
import { useTraining, useUi } from '@/stores'
import type { Active } from '@/stores/training'
import s from './Workout.module.css'

const FEEL = [
  { rpe: 7, label: 'Easy' },
  { rpe: 8, label: 'Good' },
  { rpe: 9, label: 'Hard' },
  { rpe: 10, label: 'All out' },
]
const clock = (x: number) => `${Math.floor(x / 60)}:${String(Math.ceil(x) % 60).padStart(2, '0')}`

/**
 * Between sets. The coach breathes with you, or shows the next exercise when there is one, and
 * asks the one question that makes the next weight better: how was it?
 */
export function RestScreen({
  A,
  done,
  children,
}: {
  A: Active
  /** The set that was just finished. */
  done: { i: number; si: number } | null
  /** The same bar as on the workout, so nothing jumps. */
  children: React.ReactNode
}) {
  const rest = useUi((u) => u.rest)
  const still = useReducedMotion()
  const now = useNow(200)
  const left = rest ? Math.max(0, (rest.endsAt - now) / 1000) : 0
  const beat = useRef(0)
  useEffect(() => {
    if (!rest) return
    if (left <= 0) {
      success()
      skipRest()
      return
    }
    const n = Math.ceil(left)
    if (n <= 3 && beat.current !== n) {
      beat.current = n
      tap()
    }
  }, [rest, left])

  const e = A.entries[A.cur]
  const si = e?.sets.findIndex((x) => !x.done) ?? -1
  const fresh = done != null && done.i !== A.cur
  const row = done ? A.entries[done.i]?.sets[done.si] : null
  const frac = rest ? left / Math.max(1, rest.total) : 0
  const r = 47
  const c = 2 * Math.PI * r
  return (
    <motion.div
      className={s.rest}
      data-theme="dark"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      transition={{ duration: 0.22 }}
    >
      {children}
      <div className={s.ringBox}>
        <div className={s.ring}>
          <svg viewBox="0 0 100 100" aria-hidden="true">
            <circle cx="50" cy="50" r={r} fill="none" stroke="var(--k-fill)" strokeWidth="2.8" />
            <circle
              cx="50"
              cy="50"
              r={r}
              fill="none"
              stroke="var(--k-coach)"
              strokeWidth="2.8"
              strokeLinecap="round"
              strokeDasharray={c}
              strokeDashoffset={c * (1 - Math.min(1, frac))}
              transform="rotate(-90 50 50)"
              style={still ? undefined : { transition: 'stroke-dashoffset 220ms linear' }}
            />
          </svg>
          <div className={s.ringCoach}>
            {fresh && e ? (
              <Coach3D
                move={moveFor(e.id).move}
                look="form"
                dark
                label={`${exTitle(e.id)}, shown by the coach`}
              />
            ) : (
              <Coach3D move="breathe" dark view={{ y: 1.18, h: 1.35, yaw: 14 }} />
            )}
          </div>
        </div>
      </div>
      <b className={`k-num ${s.clock}`} role="timer" aria-label={`${Math.ceil(left)} seconds left`}>
        {clock(left)}
      </b>
      <p className={s.next}>
        {e && si >= 0
          ? `Next, ${fresh ? `${exTitle(e.id)}, ` : ''}${nextLine(e, si)}.`
          : 'That was the last set.'}
      </p>
      <div style={{ flex: '0 1 28px' }} />
      {row && done && !row.warmup && row.r != null ? (
        <div
          className={s.feel}
          style={{ marginTop: 'auto' }}
          role="group"
          aria-label="How was that set?"
        >
          <span className="k-small k-2">How was that set?</span>
          <div>
            {FEEL.map((f) => (
              <button
                key={f.rpe}
                type="button"
                aria-pressed={row.rpe === f.rpe}
                onClick={() => {
                  tap()
                  useTraining
                    .getState()
                    .setRow(done.i, done.si, { rpe: row.rpe === f.rpe ? undefined : f.rpe })
                }}
              >
                {f.label}
              </button>
            ))}
          </div>
        </div>
      ) : null}
      <div className={s.restFoot} style={row ? undefined : { marginTop: 'auto' }}>
        <Button onClick={() => addRest(-15)} aria-label="15 seconds less" disabled={left <= 15}>
          −15 s
        </Button>
        <Button kind="solid" onClick={skipRest}>
          Go now
        </Button>
        <Button onClick={() => addRest(15)} aria-label="15 seconds more">
          +15 s
        </Button>
      </div>
    </motion.div>
  )
}
