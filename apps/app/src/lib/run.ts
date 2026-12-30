import type { Fix, LiveRun, Run } from '@/stores/runs'
import { addDays, DAY_MS, parseIso, today } from './dates'
import { riegel } from './forecast'

const R = 6371000
const rad = Math.PI / 180

/** Metres between two positions. */
export function between(a: [number, number], b: [number, number]) {
  const dLat = (b[0] - a[0]) * rad
  const dLng = (b[1] - a[1]) * rad
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.sqrt(h))
}

export const runSec = (r: LiveRun, now = Date.now()) =>
  Math.max(0, Math.floor(((r.pausedAt ?? now) - r.start - r.paused) / 1000))

/**
 * Adds one GPS reading to a run. Readings that are vague, or that would need a sprinter's speed,
 * are dropped, and tiny shuffles while standing still do not count as distance.
 */
export function addFix(
  r: LiveRun,
  p: { lat: number; lng: number; accuracy: number; time: number },
): LiveRun {
  if (r.pausedAt || p.accuracy > 35) return r
  const t = Math.max(0, p.time - r.start - r.paused)
  const last = r.path.at(-1)
  if (!last || r.gap) return { ...r, gap: undefined, path: [...r.path, [t, p.lat, p.lng]] }
  const step = between([last[1], last[2]], [p.lat, p.lng])
  const dt = (t - last[0]) / 1000
  if (dt <= 0 || step / dt > 9) return r
  if (step < Math.max(4, p.accuracy * 0.3)) return r
  const meters = r.meters + step
  const splits = [...r.splits]
  while (meters >= (splits.length + 1) * 1000) {
    // Where inside this step the kilometre was completed.
    const over = meters - (splits.length + 1) * 1000
    const at = (t - (over / step) * (t - last[0])) / 1000
    splits.push(Math.round(at - splits.reduce((a, b) => a + b, 0)))
  }
  return { ...r, meters, splits, path: [...r.path, [t, p.lat, p.lng]] }
}

/** Running costs about one kilocalorie per kilogram per kilometre above resting (Margaria 1963). */
export const runKcal = (kg: number, meters: number) => Math.round((kg * meters) / 1000)

/** Keeps the shape of a route with far fewer points (Douglas and Peucker). */
export function simplify(path: Fix[], tol = 4): Fix[] {
  if (path.length < 3) return path
  const lat0 = path[0][1]
  const xy = path.map((p) => [p[2] * rad * R * Math.cos(lat0 * rad), p[1] * rad * R])
  const keep = new Set([0, path.length - 1])
  const todo: [number, number][] = [[0, path.length - 1]]
  while (todo.length) {
    const [a, b] = todo.pop()!
    const [ax, ay] = xy[a]
    const [bx, by] = xy[b]
    const len = Math.hypot(bx - ax, by - ay) || 1
    let far = 0
    let at = -1
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((by - ay) * xy[i][0] - (bx - ax) * xy[i][1] + bx * ay - by * ax) / len
      if (d > far) {
        far = d
        at = i
      }
    }
    if (far > tol) {
      keep.add(at)
      todo.push([a, at], [at, b])
    }
  }
  return path.filter((_, i) => keep.has(i))
}

/** "5:24" for seconds per kilometre; a dash until there is something to divide. */
export function pace(sec: number, meters: number) {
  if (meters < 30 || sec < 5) return '–'
  const s = Math.round(sec / (meters / 1000))
  return s > 1800 ? '–' : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function clock(sec: number) {
  const s = Math.round(sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const two = (n: number) => String(n).padStart(2, '0')
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`
}

/** What was typed as a time: "32", "32:10" or "1:05:00". Seconds, or null. */
export function readTime(text: string): number | null {
  const p = text.trim().split(/[:.]/).map(Number)
  if (!p[0] && !p[1]) return null
  if (p.length > 3 || p.some((x) => !Number.isFinite(x) || x < 0)) return null
  if (p.slice(1).some((x) => x > 59)) return null
  const [h, m, s] = p.length === 3 ? p : p.length === 2 ? [0, p[0], p[1]] : [0, p[0], 0]
  return h * 3600 + m * 60 + s
}

/** Pausing and going on again. */
export const pauseRun = (r: LiveRun, now = Date.now()): LiveRun =>
  r.pausedAt
    ? { ...r, paused: r.paused + now - r.pausedAt, pausedAt: null, gap: true }
    : { ...r, pausedAt: now }

export const runKcalOn = (runs: Run[], date: string) =>
  runs.filter((r) => r.d === date).reduce((a, r) => a + r.kcal, 0)

export const km = (m: number, d = 2) => (m / 1000).toFixed(d)

export const kmSince = (runs: Run[], from: string) =>
  runs.filter((r) => r.d >= from).reduce((a, r) => a + r.meters, 0) / 1000

export interface RunOutlook {
  /** The recent run the forecast rests on. */
  from: Run
  times: { label: string; meters: number; sec: number }[]
  /** Seconds per kilometre gained or lost a month; null without enough runs. */
  paceChange: number | null
  /** The longest next run that stays in the low-risk range, in km; null without a run in 30 days. */
  longestNextKm: number | null
}

const RACES = [
  { label: '5 km', meters: 5000 },
  { label: '10 km', meters: 10000 },
  { label: 'Half marathon', meters: 21097 },
]

/**
 * How far the next run can sensibly go: at most a tenth further than the longest run of the last
 * 30 days. In 5,205 runners, going past that raised the injury rate, while weekly totals did not
 * predict injuries (Frandsen 2025, BJSM). It is a link seen in a cohort, not a guarantee.
 */
export function longestNextKm(runs: Run[], date = today()): number | null {
  const far = Math.max(0, ...runs.filter((r) => r.d >= addDays(date, -30)).map((r) => r.meters))
  return far < 500 ? null : Math.floor((far * 1.1) / 100 + 1e-6) / 10
}

export function runOutlook(runs: Run[], date = today()): RunOutlook | null {
  const recent = runs.filter((r) => r.d >= addDays(date, -60) && r.meters >= 1500 && r.sec > 300)
  if (!recent.length) return null
  // The best effort lately, compared at 5 km so that long and short runs are fair to each other.
  const from = recent.reduce((a, r) =>
    riegel(r.sec, r.meters, 5000) < riegel(a.sec, a.meters, 5000) ? r : a,
  )
  let paceChange: number | null = null
  if (recent.length >= 4) {
    const x = recent.map((r) => parseIso(r.d).getTime() / (30 * DAY_MS))
    const y = recent.map((r) => riegel(r.sec, r.meters, 5000) / 5)
    const mx = x.reduce((a, b) => a + b, 0) / x.length
    const my = y.reduce((a, b) => a + b, 0) / y.length
    const sxx = x.reduce((a, v) => a + (v - mx) ** 2, 0)
    if (sxx > 0.02) paceChange = x.reduce((a, v, i) => a + (v - mx) * (y[i] - my), 0) / sxx
  }
  return {
    from,
    times: RACES.filter((r) => r.meters <= from.meters * 4.3).map((r) => ({
      ...r,
      sec: riegel(from.sec, from.meters, r.meters),
    })),
    paceChange,
    longestNextKm: longestNextKm(runs, date),
  }
}
