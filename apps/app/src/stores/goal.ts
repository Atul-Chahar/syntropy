'use client'

import type { GoalType, Pace } from '@syntropy/nutrition'
import { persisted } from './persist'

export interface Checkin {
  id: string
  date: string
  kcalChange: number
  reason: string
  observedKgPerWeek: number | null
  plannedKgPerWeek: number
  headline: string
  body: string
  tips: string[]
  status: 'pending' | 'accepted' | 'kept'
}

type GoalStore = {
  type: GoalType
  pace: Pace
  /** Sum of accepted weekly check-in changes. */
  adjustKcal: number
  /** The user's own target weight (null: use the suggestion for the goal). */
  targetKg: number | null
  set: boolean
  updatedAt: number
  checkins: Checkin[]
  /** Date (YYYY-MM-DD) before which the weekly check-in prompt stays hidden. */
  snoozedCheckinUntil: string | null
  choose: (type: GoalType, pace: Pace, targetKg?: number | null) => void
  addCheckin: (c: Checkin) => void
  resolveCheckin: (id: string, accept: boolean) => void
  dismissPendingCheckin: (until: string) => void
}

export const useGoal = persisted<GoalStore>('goal', (set, get) => ({
  type: 'cut',
  pace: 'steady',
  adjustKcal: 0,
  targetKg: null,
  set: false,
  updatedAt: 0,
  checkins: [],
  snoozedCheckinUntil: null,
  choose: (type, pace, targetKg = null) =>
    set({
      type,
      pace,
      targetKg,
      set: true,
      adjustKcal: 0,
      updatedAt: Date.now(),
      snoozedCheckinUntil: null,
    }),
  addCheckin: (c) =>
    set({ checkins: [c, ...get().checkins.filter((x) => x.date !== c.date)].slice(0, 26) }),
  resolveCheckin: (id, accept) => {
    const c = get().checkins.find((x) => x.id === id)
    if (c?.status !== 'pending') return
    set({
      checkins: get().checkins.map((x) =>
        x.id === id ? { ...x, status: accept ? 'accepted' : 'kept' } : x,
      ),
      adjustKcal: accept
        ? Math.max(-500, Math.min(500, get().adjustKcal + c.kcalChange))
        : get().adjustKcal,
    })
  },
  dismissPendingCheckin: (until) =>
    set({
      snoozedCheckinUntil: until,
      checkins: get().checkins.map((x) => (x.status === 'pending' ? { ...x, status: 'kept' } : x)),
    }),
}))
