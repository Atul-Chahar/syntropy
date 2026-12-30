import { addDays, DAY_MS, iso, parseIso } from './dates'

/*
 * Which stored rows describe the user. "Load sample data" fills the same stores as real use, and
 * its rows stay there when someone then starts logging, so the maths has to tell them apart:
 * sample weigh-ins have no timestamp `t` and sample meals have `createdAt: 0`.
 */

/** Weight of the sample profile (lib/seed.ts). */
export const SAMPLE_WEIGHT_KG = 74.2

/** The user's own weigh-ins; the sample trend only while the sample profile is untouched. */
export function weighInsOf<T extends { d: string; w: number; t?: number }>(
  entries: T[],
  profileKg: number,
): T[] {
  const real = entries.filter((e) => e.t)
  if (real.length) return real
  return profileKg === SAMPLE_WEIGHT_KG ? entries : []
}

/** The user's own meals; sample meals only until the first real one. */
export function realMeals<T extends { createdAt: number }>(meals: T[]): T[] {
  const real = meals.filter((m) => m.createdAt > 0)
  return real.length ? real : meals
}

/**
 * The accepted check-in changes that still count. A check-in accepted before the user's first own
 * weigh-in was worked out from sample weights, so it says nothing about them.
 */
export function checkinAdjustment(
  goal: { adjustKcal: number; checkins: { date: string; status: string }[] },
  weighIns: { d: string }[],
): number {
  const accepted = goal.checkins.filter((c) => c.status === 'accepted').map((c) => c.date)
  if (!accepted.length) return goal.adjustKcal
  const last = accepted.reduce((a, b) => (a > b ? a : b))
  return weighIns.some((w) => w.d <= last) ? goal.adjustKcal : 0
}

/** Weekly sessions for the energy maths: the plan at first, then what was logged in 4 weeks. */
export function sessionsPerWeek(
  workouts: { d: string }[],
  planned: number,
  createdAt: number,
  date: string,
): number {
  if (!createdAt) return planned
  const age = Math.floor(
    (parseIso(date).getTime() - parseIso(iso(new Date(createdAt))).getTime()) / DAY_MS,
  )
  if (age < 14) return planned
  const days = Math.min(28, age)
  const from = addDays(date, -days)
  return (workouts.filter((w) => w.d >= from && w.d < date).length * 7) / days
}
