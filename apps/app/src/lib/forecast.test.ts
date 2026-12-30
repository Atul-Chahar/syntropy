import { describe, expect, it } from 'vitest'
import type { TrainingState, Workout } from '@/stores/training'
import { DAY_MS, iso } from './dates'
import { forecastLift, milestone, riegel } from './forecast'

const NOW = new Date('2026-06-30T12:00:00').getTime()
const BENCH = '0025'

/** One bench session per entry of `kg`, a week apart, the last one two days ago. */
const state = (kg: number[], reps = 5, gapBefore = 0) => {
  const workouts = kg.map((w, i) => {
    const t = NOW - 2 * DAY_MS - (kg.length - 1 - i) * 7 * DAY_MS - gapBefore * DAY_MS
    return {
      id: `w${i}`,
      d: iso(new Date(t)),
      start: t,
      end: t + 3600000,
      name: 'Push',
      entries: [{ id: BENCH, sets: [{ w, r: reps, done: true }] }],
    } as unknown as Workout
  })
  return { workouts, exWeights: {}, routines: [] } as unknown as TrainingState
}

describe('forecastLift', () => {
  it('says nothing with fewer than four sessions, or after a long break', () => {
    expect(forecastLift(state([60, 62.5, 65]), BENCH, 8, NOW)).toBeNull()
    expect(forecastLift(state([60, 62.5, 65, 67.5, 70], 5, 90), BENCH, 8, NOW)).toBeNull()
  })

  it('keeps climbing for a lift that climbs, but slower than it did', () => {
    const f = forecastLift(state([60, 62.5, 65, 67.5, 70, 72.5, 75, 77.5]), BENCH, 8, NOW)!
    expect(f.trend).toBe('up')
    const before = f.points.at(-1)!.y - f.points[0].y
    const ahead = f.weeks[6].y - f.now
    expect(ahead).toBeGreaterThan(1)
    expect(ahead).toBeLessThan(before)
    for (let i = 1; i < f.weeks.length; i++) expect(f.weeks[i].y).toBeGreaterThan(f.weeks[i - 1].y)
  })

  it('starts close to what was lifted last', () => {
    const f = forecastLift(state([60, 60, 60, 65, 70, 75, 77.5, 80]), BENCH, 8, NOW)!
    expect(Math.abs(f.now - f.points.at(-1)!.y) / f.now).toBeLessThan(0.04)
  })

  it('calls a flat lift flat', () => {
    const f = forecastLift(state([80, 80, 80, 80, 80, 80]), BENCH, 8, NOW)!
    expect(f.trend).toBe('flat')
    expect(f.weeks[7].y).toBeCloseTo(f.now, 1)
  })

  it('widens the range the further it looks', () => {
    const f = forecastLift(state([60, 65, 62.5, 67.5, 65, 70]), BENCH, 8, NOW)!
    const wide = (i: number) => f.weeks[i].hi - f.weeks[i].lo
    expect(wide(7)).toBeGreaterThan(wide(0))
  })
})

describe('milestone', () => {
  it('is the next round number, inside the time it looks ahead', () => {
    const f = forecastLift(state([70, 72.5, 75, 77.5, 80, 82.5, 85, 87.5]), BENCH, 8, NOW)!
    const m = milestone(f, 5)
    expect(m?.w).toBe(90)
    expect(m!.t).toBeGreaterThan(NOW)
    expect(m!.t).toBeLessThan(NOW + 57 * DAY_MS)
  })
  it('is absent when it is out of reach', () => {
    const f = forecastLift(state([80, 80, 80, 80, 80, 80]), BENCH, 8, NOW)!
    expect(milestone(f, 5)).toBeNull()
  })
})

it('riegel slows down with distance', () => {
  expect(riegel(1500, 5000, 5000)).toBe(1500)
  expect(riegel(1500, 5000, 10000)).toBeGreaterThan(3000)
})
