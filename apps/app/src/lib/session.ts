'use client'

import { swapActiveExercise } from '@syntropy/core/active-exercise-swap'
import { barWeightFor, plateSplit } from '@syntropy/core/bar'
import { insertWarmupRow, modeOf, removeRowAt } from '@syntropy/core/history'
import { buildSessionEntries } from '@syntropy/core/session-start'
import { useTraining } from '@/stores'
import type { Entry, RoutineEx, SetRow, TrainingState } from '@/stores/training'
import { EX } from './ex'
import { slotOf } from './plan'
import { fmtW, isBwExercise } from './training'

export type Mode = 'reps' | 'time' | 'cardio'

export const entryMode = (e: Pick<Entry, 'id' | 'target'>): Mode =>
  modeOf({ ...e.target, id: e.id }) as Mode
export const isWarmup = (s: SetRow) => s.phase === 'warmup' || !!s.warmup

/** A plan row for an exercise added by hand, with the right kind of set for it. */
export function newRow(id: string, S?: TrainingState): RoutineEx {
  const n = EX[id]?.n ?? ''
  const weight = S?.exWeights[id]?.w ?? 0
  if (EX[id]?.bp === 'cardio')
    return { id, sets: 1, reps: 1, weight: 0, mode: 'cardio', min: 20, speed: 8 }
  if (/plank|\bhold\b|wall sit|dead hang/i.test(n))
    return { id, sets: 3, reps: 1, weight: 0, mode: 'time', sec: 40 }
  if (slotOf(id) === 'carry') return { id, sets: 3, reps: 1, weight, mode: 'time', sec: 40 }
  const big = /squat|hinge|leg-press|push|pull|dip/.test(slotOf(id))
  return { id, sets: 3, reps: big ? 10 : 12, repsMin: big ? 6 : 10, prog: 'double', weight }
}

/** "70 × 8", "40 s", "20 min at 8". */
export function setText(s: SetRow, mode: Mode, bw = false): string {
  if (mode === 'cardio') return `${s.min ?? 0} min${s.speed ? ` at ${s.speed}` : ''}`
  if (mode === 'time') return `${s.sec ?? 0} s${s.w ? `, ${fmtW(s.w)} kg` : ''}`
  return bw && !s.w ? `${s.r}` : `${fmtW(s.w, bw)} × ${s.r}`
}

const edit = (fn: (A: NonNullable<TrainingState['active']>, S: TrainingState) => void) =>
  useTraining.getState().update((S) => {
    if (S.active) fn(S.active, S)
  })
const entryFor = (S: TrainingState, id: string) =>
  buildSessionEntries(S as never, { ex: [newRow(id, S)] } as never)[0] as Entry

/** Adds an exercise after the current one, and moves to it. */
export const addExercise = (id: string) =>
  edit((A, S) => {
    const at = A.entries.length ? A.cur + 1 : 0
    A.entries.splice(at, 0, entryFor(S, id))
    A.cur = at
  })

/** Puts another exercise in this one's place. Sets already done stay where they are. */
export const swapExercise = (i: number, id: string) =>
  edit((A, S) => {
    const was = A.entries[i]
    const e = entryFor(S, id)
    // Keep the number of sets that was planned.
    const left = was.sets.filter((s) => !s.done && !isWarmup(s)).length
    if (left && left < e.sets.length) e.sets = e.sets.slice(0, left)
    swapActiveExercise(
      A as never,
      i,
      e as never,
      {
        loggedConfirmed: true,
        groupDisposition: 'detach',
      } as never,
    )
    // What was not done on the old one is replaced, not left behind.
    const old = A.entries[i]
    if (old.id === was.id) old.sets = old.sets.filter((s) => s.done)
  })

export const removeExercise = (i: number) =>
  edit((A) => {
    A.entries.splice(i, 1)
    A.cur = Math.max(0, Math.min(A.cur > i ? A.cur - 1 : A.cur, A.entries.length - 1))
  })

export const orderExercises = (from: Entry[]) =>
  edit((A) => {
    const cur = A.entries[A.cur]
    const key = (e: Entry) => `${e.id}|${e.rid ?? ''}`
    A.entries = from
    A.cur = Math.max(
      0,
      from.findIndex((e) => key(e) === key(cur)),
    )
  })

export const removeSet = (i: number, si: number) =>
  edit((A) => {
    A.entries[i].sets = removeRowAt(A.entries[i].sets as never, si) as unknown as SetRow[]
  })

export const addWarmup = (i: number) =>
  edit((A) => {
    const e = A.entries[i]
    e.sets = insertWarmupRow(
      e.sets as never,
      entryMode(e),
      (e.target ?? {}) as never,
      2.5,
    ) as unknown as SetRow[]
  })

/** Changes a set and carries the weight on to the sets after it that are not done yet. */
export const setWeightOn = (i: number, si: number, w: number) =>
  edit((A) => {
    const rows = A.entries[i].sets
    const was = rows[si].w
    rows.forEach((s, j) => {
      if (j === si || (j > si && !s.done && !isWarmup(s) && s.w === was)) s.w = w
    })
  })

/* ------------------------------------------------------------------ plates ------------------- */

export interface Plates {
  bar: number
  /** Biggest first, for one side. */
  side: number[]
  /** What cannot be made with normal plates, per side. */
  rest: number
}
const SIZES = [25, 20, 15, 10, 5, 2.5, 1.25]

/** The plates for one side of the bar. Null when the exercise has no bar. */
export function platesFor(S: TrainingState, id: string, total: number): Plates | null {
  const bar = barWeightFor(S as never, id) as number | null
  if (bar == null) return null
  let left = (plateSplit(total, bar) as number | null) ?? 0
  const side: number[] = []
  for (const p of SIZES)
    while (left >= p - 1e-9) {
      side.push(p)
      left -= p
    }
  return { bar, side, rest: Math.round(left * 100) / 100 }
}

/** The smallest sensible jump: plates come in pairs, dumbbells and stacks do not. */
/** The same row with another exercise in it: sets stay, reps and weight are its own. */
export function swapRow(r: RoutineEx, id: string, S?: TrainingState): RoutineEx {
  const n = newRow(id, S)
  return n.mode === r.mode || (!n.mode && !r.mode) ? { ...n, sets: r.sets } : n
}

export const stepFor = (id: string) => (/dumbbell|kettlebell/.test(EX[id]?.eq ?? '') ? 1 : 2.5)

/* ------------------------------------------------------------------ speech ------------------- */

export type SaidSet =
  | { kind: 'set'; w?: number; r?: number; sec?: number; min?: number; rpe?: number }
  | { kind: 'done' | 'skip' | 'next' }

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
}

/** "seventy two and a half for eight" arrives as "72.5 for 8" or close to it. */
export function readSet(text: string, mode: Mode = 'reps'): SaidSet | null {
  let t = ` ${text.toLowerCase().replace(/,/g, '.').replace(/×/g, ' x ')} `
  t = t.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\b/g,
    (w) => String(WORDS[w]),
  )
  t = t.replace(/(\d+)(?: and)?(?: a)? half\b/g, '$1.5').replace(/(\d+) point (\d+)/g, '$1.$2')
  const out: Extract<SaidSet, { kind: 'set' }> = { kind: 'set' }
  const left = t.match(/(\d+)\s*(?:reps? )?(?:left|in the tank|in reserve)/)
  if (left) {
    out.rpe = Math.max(6, 10 - Number(left[1]))
    t = t.replace(left[0], ' ')
  } else if (/\b(failure|all out|nothing left|max(ed)? out)\b/.test(t)) out.rpe = 10
  else if (/\b(easy|light)\b/.test(t)) out.rpe = 7
  else if (/\b(hard|tough|heavy)\b/.test(t)) out.rpe = 9
  const num = '(\\d+(?:\\.\\d+)?)'
  if (mode === 'time') {
    const m = t.match(new RegExp(`${num}\\s*(minutes?|min)`))
    const s = t.match(new RegExp(`${num}\\s*(?:seconds?|secs?|s)?\\b`))
    if (m) out.sec = Math.round(Number(m[1]) * 60)
    else if (s) out.sec = Math.round(Number(s[1]))
  } else if (mode === 'cardio') {
    const m = t.match(new RegExp(`${num}`))
    if (m) out.min = Math.round(Number(m[1]))
  } else {
    const both =
      t.match(
        new RegExp(
          `${num}\\s*(?:kg|kgs|kilos?|kilograms?|k)?\\s*(?:for|x|by|times|into)\\s*(\\d+)`,
        ),
      ) ?? t.match(new RegExp(`${num}\\s*(?:kg|kgs|kilos?|kilograms?)\\s*(\\d+)`))
    const back = t.match(
      new RegExp(`(\\d+)\\s*(?:reps?|times)?\\s*(?:at|with|of|on)\\s*${num}\\s*(?:kg|kgs|kilos?)?`),
    )
    const w = t.match(new RegExp(`${num}\\s*(?:kg|kgs|kilos?|kilograms?)`))
    const r = t.match(/(\d+)\s*(?:reps?|times)\b/) ?? t.match(/\b(?:for|got|did|made)\s+(\d+)\b/)
    if (both) {
      out.w = Number(both[1])
      out.r = Number(both[2])
    } else if (back) {
      out.r = Number(back[1])
      out.w = Number(back[2])
    } else {
      if (w) out.w = Number(w[1])
      if (r) out.r = Number(r[1])
      if (!w && !r) {
        // A bare number is reps when it is small, weight when it is not.
        const n = t.match(new RegExp(num))
        if (n) {
          const v = Number(n[1])
          if (v <= 20 && Number.isInteger(v)) out.r = v
          else out.w = v
        }
      }
    }
    if (out.w != null && (out.w > 500 || out.w < 0)) out.w = undefined
    if (out.r != null && (out.r > 100 || out.r < 1)) out.r = undefined
  }
  if (out.w != null || out.r != null || out.sec != null || out.min != null) return out
  if (/\b(skip|go now|ready)\b/.test(t)) return { kind: 'skip' }
  if (/\b(next|move on)\b/.test(t)) return { kind: 'next' }
  if (/\b(done|same|yes|okay|ok|finished|got it)\b/.test(t) || out.rpe != null)
    return out.rpe != null ? out : { kind: 'done' }
  return null
}

export const topSet = (e: Entry) => {
  const done = e.sets.filter((s) => s.done && !isWarmup(s))
  return done.reduce<SetRow | null>(
    (b, s) => (!b || s.w > b.w || (s.w === b.w && (s.r ?? 0) > (b.r ?? 0)) ? s : b),
    null,
  )
}

/** What an exercise's sets look like in one line: "3 sets of 8, 70 kg". */
export function doseText(e: RoutineEx): string {
  const m = modeOf(e) as Mode
  if (m === 'cardio') return `${e.min ?? 20} minutes`
  if (m === 'time') return `${e.sets} sets of ${e.sec ?? 40} s`
  const reps = e.repsMin && e.repsMin < e.reps ? `${e.repsMin} to ${e.reps}` : e.reps
  const w = e.weight > 0 ? `, ${isBwExercise(e.id) ? '+' : ''}${fmtW(e.weight)} kg` : ''
  return `${e.sets} sets of ${reps}${w}`
}
