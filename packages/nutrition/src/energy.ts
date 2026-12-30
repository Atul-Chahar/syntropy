import { ACTIVITY_FACTOR, type BodyProfile, bmr, KCAL_PER_KG, sessionKcal } from './targets'

export type WeighIn = { d: string; w: number }

const DAY = 86400000
const t = (d: string) => new Date(`${d}T12:00:00`).getTime()

/**
 * Exponential moving average of body weight that respects gaps between weigh-ins
 * (alpha per day = 0.1). A display choice, not a finding from a study.
 */
export function weightTrend(
  entries: WeighIn[],
  alphaPerDay = 0.1,
): { d: string; w: number; ema: number }[] {
  const sorted = [...entries].sort((a, b) => (a.d < b.d ? -1 : 1))
  const out: { d: string; w: number; ema: number }[] = []
  let ema: number | null = null
  let prev = 0
  for (const e of sorted) {
    if (ema == null) ema = e.w
    else {
      const days = Math.max(1, (t(e.d) - prev) / DAY)
      const a = 1 - (1 - alphaPerDay) ** days
      ema = ema + a * (e.w - ema)
    }
    prev = t(e.d)
    out.push({ d: e.d, w: e.w, ema: Math.round(ema * 100) / 100 })
  }
  return out
}

/** A trend older than this says nothing about the current week. */
const STALE_DAYS = 10

/** Least-squares slope of the weigh-ins in kg per day, with the days they span (null under 4). */
function fitWeight(entries: WeighIn[], start: number, end: number) {
  const pts = entries
    .map((x) => [(t(x.d) - start) / DAY, x.w] as const)
    .filter(([x]) => x >= 0 && x <= (end - start) / DAY)
  if (pts.length < 4) return null
  const xs = pts.map((p) => p[0])
  const span = Math.max(...xs) - Math.min(...xs)
  if (!span) return null
  const mx = xs.reduce((a, b) => a + b, 0) / pts.length
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  return { kgPerDay: pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx, span }
}

/**
 * kg per week over the last `days` days: a line fitted through the weigh-ins (null with fewer than 4,
 * or less than a week of them). The smoothed trend is not used here because it lags: two weeks in, it
 * shows about half of a steady loss. Pass `asOf` (today) to also get null when the last weigh-in is
 * too old to describe the present.
 */
export function trendRate(entries: WeighIn[], days = 14, asOf?: string): number | null {
  if (!entries.length) return null
  const last = Math.max(...entries.map((e) => t(e.d)))
  if (asOf && t(asOf) - last > STALE_DAYS * DAY) return null
  const fit = fitWeight(entries, last - days * DAY, last)
  return fit && fit.span >= 7 ? fit.kgPerDay * 7 : null
}

/** Extra energy of one logged session, on top of resting (see NET_MET). */
export function workoutKcal(weightKg: number, minutes: number): number {
  return sessionKcal(weightKg, Math.max(10, minutes))
}

export interface EnergyOut {
  bmr: number
  daily: number
  training: number
  total: number
}

/** Energy out for a day: BMR + daily-life activity + logged training. */
export function energyOut(p: BodyProfile, trainingKcal: number): EnergyOut {
  const b = Math.round(bmr(p))
  const daily = Math.round(b * (ACTIVITY_FACTOR[p.activity] - 1))
  return {
    bmr: b,
    daily,
    training: Math.round(trainingKcal),
    total: b + daily + Math.round(trainingKcal),
  }
}

/**
 * Maintenance measured from the user's own data: average logged intake minus the energy in the
 * weight change over the same window (the energy-balance method, see KCAL_PER_KG). It is in the user's
 * own logged calories: someone who always logs 15 % low gets a maintenance 15 % low, and targets that
 * still work for them. Needs at least 10 fully logged days (800+ kcal, more than one meal) and a trend spanning 10+ days; returns null
 * otherwise. Half-logged days would make maintenance look lower than it is.
 */
export function measuredMaintenance(
  intake: { d: string; kcal: number; entries?: number }[],
  weighIns: WeighIn[],
  endDate: string,
  windowDays = 28,
): { kcal: number; days: number; kgPerWeek: number } | null {
  const end = t(endDate)
  const start = end - windowDays * DAY
  const logged = intake.filter(
    (x) => t(x.d) >= start && t(x.d) < end && x.kcal >= 800 && (x.entries ?? 2) > 1,
  )
  if (logged.length < 10) return null
  const fit = fitWeight(weighIns, start, end)
  if (!fit || fit.span < 10) return null
  const avgIn = logged.reduce((s, x) => s + x.kcal, 0) / logged.length
  return {
    kcal: Math.round(avgIn - fit.kgPerDay * KCAL_PER_KG),
    days: logged.length,
    kgPerWeek: Math.round(fit.kgPerDay * 7 * 100) / 100,
  }
}
