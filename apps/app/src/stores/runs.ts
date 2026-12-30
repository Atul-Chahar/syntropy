'use client'

import { today } from '@/lib/dates'
import { persisted } from './persist'

/** One position: milliseconds since the start, latitude, longitude. */
export type Fix = [number, number, number]

export interface Run {
  id: string
  d: string
  start: number
  end: number
  /** Moving time, without pauses. */
  sec: number
  meters: number
  kind: 'gps' | 'manual' | 'treadmill'
  /** Seconds for each full kilometre. */
  splits: number[]
  /** Simplified route; empty for manual runs. */
  path: Fix[]
  kcal: number
  feel?: 1 | 2 | 3 | 4 | 5
  note?: string
}

export interface LiveRun {
  id: string
  start: number
  /** Set while paused. */
  pausedAt: number | null
  /** Milliseconds spent paused so far. */
  paused: number
  meters: number
  splits: number[]
  path: Fix[]
  /** Just resumed: the way covered during the pause does not count. */
  gap?: boolean
  target?: { meters?: number; sec?: number }
}

type RunStore = {
  runs: Run[]
  live: LiveRun | null
  setLive: (r: LiveRun | null) => void
  add: (r: Omit<Run, 'id' | 'd'> & { id?: string; d?: string }) => Run
  update: (id: string, p: Partial<Run>) => void
  remove: (id: string) => void
  replaceAll: (runs: Run[]) => void
}

export const useRuns = persisted<RunStore>('runs', (set, get) => ({
  runs: [],
  live: null,
  setLive: (live) => set({ live }),
  add: (r) => {
    const run: Run = { ...r, id: r.id ?? `run_${r.start.toString(36)}`, d: r.d ?? today() }
    set({ runs: [...get().runs, run].sort((a, b) => a.start - b.start) })
    return run
  },
  update: (id, p) => set({ runs: get().runs.map((r) => (r.id === id ? { ...r, ...p } : r)) }),
  remove: (id) => set({ runs: get().runs.filter((r) => r.id !== id) }),
  replaceAll: (runs) => set({ runs }),
}))
