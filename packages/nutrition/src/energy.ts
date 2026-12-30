import { ACTIVITY_FACTOR, type BodyProfile, bmr, sessionKcal } from './targets'

export type WeighIn = { d: string; w: number }

const DAY = 86400000
const t = (d: string) => new Date(`${d}T12:00:00`).getTime()

/**
 * Exponential moving average of body weight that respects gaps between weigh-ins
 * (alpha per day = 0.1, like the classic "hacker's diet" trend).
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

/**
 * kg per week from the trend over the last `days` days (null without enough data). Pass `asOf`
 * (today) to also get null when the last weigh-in is too old to describe the present.
 */
export function trendRate(entries: WeighIn[], days = 14, asOf?: string): number | null {
  const tr = weightTrend(entries)
  if (tr.length < 2) return null
  const last = tr[tr.length - 1]
  if (asOf && t(asOf) - t(last.d) > STALE_DAYS * DAY) return null
  const cutoff = t(last.d) - days * DAY
  const first = tr.find((x) => t(x.d) >= cutoff) ?? tr[0]
  const span = (t(last.d) - t(first.d)) / DAY
  if (span < 5) return null
  return ((last.ema - first.ema) / span) * 7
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

/** Training-day carb note used on Home (heavy lower body or long session raises carbs). */
export function carbBoost(yesterdayVolumeKg: number, legDay: boolean): number {
  if (legDay && yesterdayVolumeKg > 6000) return 40
  if (yesterdayVolumeKg > 9000) return 30
  return 0
}

/**
 * Maintenance measured from the user's own data: average logged intake minus the energy in the
 * weight change over the same window (a fitted line through the weigh-ins) (energy balance, ~7,700 kcal per kg). Needs at least
 * 10 fully logged days (800+ kcal, more than one meal) and a trend spanning 10+ days; returns null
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
  // Least-squares slope of the raw weigh-ins: unbiased, unlike the lagging EMA endpoints.
  const pts = weighIns
    .filter((x) => t(x.d) >= start && t(x.d) <= end)
    .map((x) => [(t(x.d) - start) / DAY, x.w] as const)
  if (pts.length < 4) return null
  const xs = pts.map((p) => p[0])
  if (Math.max(...xs) - Math.min(...xs) < 10) return null
  const mx = xs.reduce((a, b) => a + b, 0) / pts.length
  const my = pts.reduce((a, p) => a + p[1], 0) / pts.length
  const sxx = pts.reduce((a, p) => a + (p[0] - mx) ** 2, 0)
  const kgPerDay = pts.reduce((a, p) => a + (p[0] - mx) * (p[1] - my), 0) / sxx
  const avgIn = logged.reduce((s, x) => s + x.kcal, 0) / logged.length
  return {
    kcal: Math.round(avgIn - kgPerDay * 7700),
    days: logged.length,
    kgPerWeek: Math.round(kgPerDay * 7 * 100) / 100,
  }
}
