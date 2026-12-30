import { describe, expect, it } from 'vitest'
import type { LiveRun, Run } from '@/stores/runs'
import { addFix, longestNextKm, pauseRun, readTime, runKcal, runOutlook, runSec } from './run'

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
  it('measures distance from positions and leaves out what happened during a pause', () => {
    const at = (r: LiveRun, s: number, north: number) =>
      addFix(r, { lat: 28 + north / 111195, lng: 77, accuracy: 5, time: s * 1000 })
    let r: LiveRun = {
      id: 'a',
      start: 0,
      pausedAt: null,
      paused: 0,
      meters: 0,
      splits: [],
      path: [],
    }
    for (let i = 0; i <= 400; i++) r = at(r, i, i * 3)
    expect(r.meters).toBeGreaterThan(1190)
    expect(r.meters).toBeLessThan(1210)
    expect(r.splits[0]).toBeGreaterThan(328)
    expect(r.splits[0]).toBeLessThan(338)
    const before = r.meters
    r = pauseRun(r, 400000)
    r = at(r, 420, 1500)
    r = pauseRun(r, 460000)
    r = at(r, 461, 1800)
    expect(r.meters).toBe(before)
    r = at(r, 463, 1806)
    expect(Math.round(r.meters - before)).toBe(6)
    expect(runSec(r, 463000)).toBe(403)
  })
  it('drops a jump that nobody can run', () => {
    let r: LiveRun = {
      id: 'a',
      start: 0,
      pausedAt: null,
      paused: 0,
      meters: 0,
      splits: [],
      path: [],
    }
    r = addFix(r, { lat: 28, lng: 77, accuracy: 5, time: 1000 })
    r = addFix(r, { lat: 28.01, lng: 77, accuracy: 5, time: 2000 })
    expect(r.meters).toBe(0)
  })
  it('reads a typed time', () => {
    expect(readTime('32')).toBe(1920)
    expect(readTime('32:10')).toBe(1930)
    expect(readTime('1:05:00')).toBe(3900)
    expect(readTime('5:75')).toBeNull()
    expect(readTime('abc')).toBeNull()
  })
  it('counts energy by weight and distance', () => expect(runKcal(70, 5000)).toBe(350))
})
