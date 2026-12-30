import { describe, expect, it } from 'vitest'
import type { Run } from '@/stores/runs'
import { longestNextKm, runKcal, runOutlook } from './run'

const run = (d: string, meters: number, sec: number) => ({ d, meters, sec }) as Run
const on = '2026-12-30'

describe('running', () => {
  it('lets the next run go a tenth past the longest of the last 30 days', () => {
    expect(longestNextKm([run('2026-12-20', 5000, 1800), run('2026-12-28', 3000, 1000)], on)).toBe(
      5.5,
    )
    expect(longestNextKm([run('2026-11-29', 12000, 4000), run('2026-12-02', 6000, 2000)], on)).toBe(
      6.6,
    )
  })
  it('gives no distance when the last run is too long ago', () => {
    expect(longestNextKm([run('2026-11-01', 12000, 4000)], on)).toBeNull()
    expect(longestNextKm([], on)).toBeNull()
  })
  it('predicts longer races from the best effort, at a slower pace', () => {
    const o = runOutlook([run('2026-12-20', 5000, 1500)], on)
    expect(o?.times[0].sec).toBeCloseTo(1500, 0)
    expect(o?.times[1].sec).toBeGreaterThan(3000)
    expect(o?.times).toHaveLength(3)
  })
  it('counts energy by weight and distance', () => expect(runKcal(70, 5000)).toBe(350))
})
