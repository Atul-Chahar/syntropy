import { beforeEach, describe, expect, it } from 'vitest'
import { useGoal } from './goal'

describe('goal store check-ins', () => {
  beforeEach(() => {
    useGoal.setState({
      type: 'cut',
      pace: 'steady',
      adjustKcal: 0,
      targetKg: null,
      set: true,
      updatedAt: 0,
      checkins: [],
      snoozedCheckinUntil: null,
    })
  })

  it('dismisses pending check-ins and snoozes until the given date without changing adjustKcal', () => {
    useGoal.getState().addCheckin({
      id: 'ci_1',
      date: '2026-11-29',
      kcalChange: -100,
      reason: 'too-slow',
      observedKgPerWeek: -0.1,
      plannedKgPerWeek: -0.5,
      headline: 'Progress slowed',
      body: 'Test',
      tips: [],
      status: 'pending',
    })

    useGoal.getState().dismissPendingCheckin('2026-12-06')

    const s = useGoal.getState()
    expect(s.snoozedCheckinUntil).toBe('2026-12-06')
    expect(s.adjustKcal).toBe(0)
    expect(s.checkins[0]?.status).toBe('kept')
  })

  it('clamps adjustKcal when accepting a check-in', () => {
    useGoal.getState().addCheckin({
      id: 'ci_2',
      date: '2026-11-29',
      kcalChange: -150,
      reason: 'too-slow',
      observedKgPerWeek: 0,
      plannedKgPerWeek: -0.5,
      headline: 'Progress slowed',
      body: 'Test',
      tips: [],
      status: 'pending',
    })

    useGoal.getState().resolveCheckin('ci_2', true)

    expect(useGoal.getState().adjustKcal).toBe(-150)
    expect(useGoal.getState().checkins[0]?.status).toBe('accepted')
  })
})
