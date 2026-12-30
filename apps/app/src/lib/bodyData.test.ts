import { describe, expect, it } from 'vitest'
import {
  checkinAdjustment,
  realMeals,
  SAMPLE_WEIGHT_KG,
  sessionsPerWeek,
  weighInsOf,
} from './bodyData'

// Sample weigh-ins have no timestamp; everything the user saves does.
const sample = [
  { d: '2026-10-07', w: 74.5 },
  { d: '2026-10-08', w: SAMPLE_WEIGHT_KG },
]

describe('weigh-ins used for the maths', () => {
  it('keeps the sample trend while the sample profile is untouched', () => {
    expect(weighInsOf(sample, SAMPLE_WEIGHT_KG)).toEqual(sample)
  })

  it('drops the sample trend once the user enters their own weight', () => {
    expect(weighInsOf(sample, 90)).toEqual([])
  })

  it('uses only real weigh-ins once there is one', () => {
    const real = { d: '2026-12-01', w: 90, t: 1 }
    expect(weighInsOf([...sample, real], SAMPLE_WEIGHT_KG)).toEqual([real])
  })
})

describe('meals used for the maths', () => {
  const s = { id: 'a', createdAt: 0 }
  const r = { id: 'b', createdAt: 5 }
  it('drops sample meals once the user logs their own', () => {
    expect(realMeals([s])).toEqual([s])
    expect(realMeals([s, r])).toEqual([r])
  })
})

describe('sessions per week', () => {
  const at = (d: string) => new Date(`${d}T12:00:00`).getTime()
  it('uses the plan until there are two weeks of history', () => {
    expect(sessionsPerWeek([], 4, at('2026-12-20'), '2026-12-28')).toBe(4)
    expect(sessionsPerWeek([], 4, 0, '2026-12-28')).toBe(4)
  })
  it('then counts what was logged in the last four weeks', () => {
    const w = ['2026-12-02', '2026-12-09', '2026-12-16', '2026-12-23', '2026-10-01']
    expect(
      sessionsPerWeek(
        w.map((d) => ({ d })),
        4,
        at('2026-09-01'),
        '2026-12-28',
      ),
    ).toBe(1)
    expect(sessionsPerWeek([], 4, at('2026-09-01'), '2026-12-28')).toBe(0)
  })
})

describe('checkinAdjustment', () => {
  const goal = { adjustKcal: -150, checkins: [{ date: '2026-11-29', status: 'accepted' }] }
  it('ignores a check-in accepted before the first own weigh-in', () => {
    expect(checkinAdjustment(goal, [])).toBe(0)
    expect(checkinAdjustment(goal, [{ d: '2026-12-31' }])).toBe(0)
  })
  it('keeps one based on own weigh-ins', () => {
    expect(checkinAdjustment(goal, [{ d: '2026-11-10' }])).toBe(-150)
  })
})
