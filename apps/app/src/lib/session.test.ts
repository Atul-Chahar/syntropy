import { describe, expect, it } from 'vitest'
import { DEF } from '@/stores/training'
import { exTitle } from './ex'
import { ALL_ITEM_IDS, estimateMinutes, slotOf } from './plan'
import { buildSession, readAsk } from './quickSession'
import { doseText, newRow, platesFor, readSet, setText } from './session'

const input = {
  goal: 'muscle' as const,
  experience: 'some' as const,
  days: 4,
  sessionMin: 45,
  equipment: ALL_ITEM_IDS,
  focus: [],
  injuries: [],
  cardio: 'none' as const,
}

describe('a spoken set', () => {
  it.each([
    ['72.5 for 8', { w: 72.5, r: 8 }],
    ['70 kg times 10', { w: 70, r: 10 }],
    ['8 reps at 70', { w: 70, r: 8 }],
    ['I got eight', { r: 8 }],
    ['80 kilos', { w: 80 }],
    ['72 and a half for eight', { w: 72.5, r: 8 }],
    ['100 x 5', { w: 100, r: 5 }],
    ['12', { r: 12 }],
    ['65 for 6, two left', { w: 65, r: 6, rpe: 8 }],
    ['8 reps to failure', { r: 8, rpe: 10 }],
  ])('%s', (said, want) => {
    expect(readSet(said)).toEqual({ kind: 'set', ...want })
  })
  it('understands done, skip and next', () => {
    expect(readSet('done')).toEqual({ kind: 'done' })
    expect(readSet('same again')).toEqual({ kind: 'done' })
    expect(readSet('skip the rest')).toEqual({ kind: 'skip' })
    expect(readSet('next exercise')).toEqual({ kind: 'next' })
    expect(readSet('what a day')).toBeNull()
  })
  it('reads holds in seconds', () => {
    expect(readSet('50 seconds', 'time')).toEqual({ kind: 'set', sec: 50 })
    expect(readSet('1 minute', 'time')).toEqual({ kind: 'set', sec: 60 })
  })
})

describe('plates', () => {
  it('splits a bar', () => {
    expect(platesFor(DEF, '0025', 82.5)).toEqual({ bar: 20, side: [25, 5, 1.25], rest: 0 })
    expect(platesFor(DEF, '0025', 20)).toEqual({ bar: 20, side: [], rest: 0 })
    expect(platesFor(DEF, '0289', 20)).toBeNull()
  })
})

describe('rows', () => {
  it('knows what is held and what is counted', () => {
    expect(newRow('2135').mode).toBe('time')
    expect(newRow('0025')).toMatchObject({ reps: 10, repsMin: 6, sets: 3 })
    expect(doseText({ id: '0025', sets: 3, reps: 8, weight: 70 })).toBe('3 sets of 8, 70 kg')
    expect(setText({ w: 70, r: 8, done: true }, 'reps')).toBe('70 × 8')
  })
})

describe('a session from a sentence', () => {
  it('reads muscles, equipment and time', () => {
    const a = readAsk('Something for back and biceps, only dumbbells, 45 minutes', ALL_ITEM_IDS)
    expect(a.name).toBe('Back and biceps')
    expect(a.minutes).toBe(45)
    const rows = buildSession(a.slots, 45, { ...input, equipment: a.equipment ?? [] }, DEF)
    expect(rows.length).toBeGreaterThan(2)
    expect(rows.every((r) => /pull|rear|biceps/.test(slotOf(r.id)))).toBe(true)
    expect(rows.map((r) => exTitle(r.id)).join()).not.toMatch(/cable|barbell|pulldown/i)
  })
  it.each([20, 30, 45, 60])('fits %i minutes', (m) => {
    const a = readAsk('legs', ALL_ITEM_IDS)
    const rows = buildSession(a.slots, m, input, DEF)
    const est = estimateMinutes({ ex: rows })
    expect(rows.length).toBeGreaterThan(1)
    expect(est).toBeLessThanOrEqual(m + 6)
    expect(est).toBeGreaterThan(m * 0.55)
  })
  it('works at home without equipment', () => {
    const a = readAsk('full body at home', ALL_ITEM_IDS)
    const rows = buildSession(a.slots, 30, { ...input, equipment: a.equipment ?? [] }, DEF)
    expect(rows.length).toBeGreaterThan(2)
  })
})
