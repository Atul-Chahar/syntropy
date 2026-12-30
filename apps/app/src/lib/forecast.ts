import { isAssisted } from '@syntropy/core/exercises'
import { e1rmSeries } from '@syntropy/core/onerm'
import { nextPrescription } from '@syntropy/core/progression'
import type { RoutineEx, TrainingState } from '@/stores/training'
import { DAY_MS } from './dates'
import { predictWeight } from './records'

/*
 * What a lift is likely to do next, from what it has done.
 *
 * A line through the sessions, weighted towards recent ones, gives today's strength and the
 * pace it is changing at. Progress slows down, so each coming week adds a little less than the
 * one before (a damped trend). The spread of the sessions around the line gives the range. With
 * fewer than four sessions there is no forecast: the honest answer is "not yet".
 */

type Point = { t: number; y: number; d: string; w: number; r: number }

export interface Forecast {
  exId: string
  /** Estimated one-rep max now, on the fitted line. */
  now: number
  /** Estimated one-rep max in each coming week, with a likely range. */
  weeks: { t: number; y: number; lo: number; hi: number }[]
  /** Kilograms gained per month at the current pace. */
  perMonth: number
  trend: 'up' | 'flat' | 'down'
  sessions: number
  points: Point[]
}

const WEEK = 7 * DAY_MS

export function forecastLift(
  S: TrainingState,
  exId: string,
  horizon = 8,
  now = Date.now(),
): Forecast | null {
  const all = e1rmSeries(S, exId) as Point[]
  // A long break restarts the curve; old numbers would only mislead.
  let from = 0
  for (let i = 1; i < all.length; i++) if (all[i].t - all[i - 1].t > 60 * DAY_MS) from = i
  const pts = all.slice(from).slice(-24)
  if (pts.length < 4 || now - pts[pts.length - 1].t > 60 * DAY_MS) return null
  const last = pts[pts.length - 1].t
  const X = (t: number) => (t - last) / WEEK
  const wt = pts.map((p) => 0.5 ** ((last - p.t) / (5 * WEEK)))
  const sw = wt.reduce((a, b) => a + b, 0)
  const mx = pts.reduce((a, p, i) => a + wt[i] * X(p.t), 0) / sw
  const my = pts.reduce((a, p, i) => a + wt[i] * p.y, 0) / sw
  let sxx = 0
  let sxy = 0
  pts.forEach((p, i) => {
    sxx += wt[i] * (X(p.t) - mx) ** 2
    sxy += wt[i] * (X(p.t) - mx) * (p.y - my)
  })
  const b = sxx > 1e-6 ? sxy / sxx : 0
  const fit = (t: number) => my + b * (X(t) - mx)
  // When the last sessions all sit above (or below) the line, that is where they are now.
  const recent = pts.slice(-3)
  const drift = 0.7 * (recent.reduce((a, p) => a + p.y - fit(p.t), 0) / recent.length)
  const sd = Math.max(
    my * 0.012,
    Math.sqrt(pts.reduce((a, p, i) => a + wt[i] * (p.y - fit(p.t)) ** 2, 0) / sw),
  )
  const base = fit(last) + drift
  // Few sessions deserve a cautious pace, and nobody adds more than about 1.5 % a week for long.
  const most = base * 0.015
  const step = Math.max(-most, Math.min(most, (b * pts.length) / (pts.length + 3)))
  const DAMP = 0.9
  const gain = (w: number) => (step * DAMP * (1 - DAMP ** w)) / (1 - DAMP)
  const weeks = Array.from({ length: horizon }, (_, i) => {
    const w = i + 1
    const y = base + gain(w)
    const spread = sd * (1 + w * 0.14)
    return { t: now + w * WEEK, y, lo: y - spread, hi: y + spread }
  })
  const perMonth = weeks[Math.min(3, horizon - 1)].y - base
  const rel = perMonth / base
  return {
    exId,
    now: base,
    weeks,
    perMonth,
    trend: rel > 0.006 ? 'up' : rel < -0.006 ? 'down' : 'flat',
    sessions: all.length,
    points: pts,
  }
}

/** The best weight for `reps` today, from the fitted line rather than one lucky set. */
export const likelyWeight = (f: Forecast, reps: number, week = 0) =>
  predictWeight(week ? f.weeks[week - 1].y : f.now, reps)

/** The next round number for sets of `reps`, and when: 5 kg steps, 2.5 for small lifts, 10 for big ones. */
export function milestone(f: Forecast, reps: number): { w: number; t: number } | null {
  const at = (y: number) => (reps === 1 ? y : y / (1 + reps / 30))
  const now = at(f.now)
  const step = now < 40 ? 2.5 : now < 100 ? 5 : 10
  let w = Math.ceil(now / step + 0.05) * step
  // One that is all but there is no news.
  if (w - now < step * 0.12) w += step
  const i = f.weeks.findIndex((k) => at(k.y) >= w)
  if (i < 0) return null
  // Somewhere inside that week.
  const to = f.weeks[i]
  const from = i ? f.weeks[i - 1] : { t: to.t - WEEK, y: f.now }
  const part = (w - at(from.y)) / (at(to.y) - at(from.y) || 1)
  return { w, t: from.t + part * (to.t - from.t) }
}

export interface NextSet {
  w: number
  r: number
  /** Why, in the coach's words. */
  why: string
  kind: string
}

/** What to load next time, from the training engine's own progression rules. */
export function nextSet(S: TrainingState, cfg: RoutineEx): NextSet | null {
  const p = nextPrescription(
    S as never,
    { ...cfg, prog: cfg.prog ?? 'double' } as never,
    undefined as never,
  ) as {
    kind?: string
    weight?: number
    reps?: number
  } | null
  const last = S.workouts.findLast((x) => x.entries.some((e) => e.id === cfg.id))
  const top = last?.entries
    .find((e) => e.id === cfg.id)
    ?.sets.filter((s) => s.done && !s.warmup && s.phase !== 'warmup')
    .reduce((a, s) => (s.w > a.w ? s : a), { w: 0, r: 0 } as { w: number; r: number })
  const w = p?.weight ?? (top?.w || cfg.weight)
  const r = p?.reps ?? cfg.reps
  const kind = p?.kind ?? 'hold'
  if (!last || !top)
    return { w, r, kind: 'first', why: 'First time. Pick a weight you could lift 12 times.' }
  if (isAssisted(cfg.id)) return { w, r, kind, why: `Last time you used ${top.w} kg of help.` }
  if (w > top.w && top.w > 0)
    return { w, r, kind: 'up', why: `You finished every set at ${top.w} kg, so go up.` }
  if (w < top.w)
    return { w, r, kind: 'down', why: `${top.w} kg has stalled. Drop back, then build past it.` }
  return { w, r, kind: 'hold', why: `Same weight as last time. Try for ${r} on every set.` }
}

/** Riegel's formula: a race time at one distance from a run at another. */
export const riegel = (sec: number, meters: number, target: number) =>
  sec * (target / meters) ** 1.06
