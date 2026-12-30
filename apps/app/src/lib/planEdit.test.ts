import { describe, expect, it } from 'vitest'
import { DEF, type TrainingState } from '@/stores/training'
import { exTitle } from './ex'
import { ALL_ITEM_IDS, GYM_PRESETS } from './plan'
import { editPlan, findExercise, planInWords, readReps, weekOf } from './planEdit'

const gym = GYM_PRESETS.find((g) => g.id === 'local')?.equipment ?? []
const rules = { equipment: gym, injuries: [] as string[] }
const everything = { equipment: ALL_ITEM_IDS, injuries: [] as string[] }
const S: TrainingState = {
  ...DEF,
  routines: [
    {
      id: 'a',
      name: 'Push',
      ex: [
        { id: '0025', sets: 4, reps: 8, repsMin: 6, weight: 80 },
        { id: '0091', sets: 3, reps: 10, weight: 40 },
      ],
    },
    { id: 'b', name: 'Legs', ex: [{ id: '0043', sets: 3, reps: 5, weight: 100 }] },
  ],
  week: { 1: 'a', 4: 'b' },
}

describe('finding an exercise by name', () => {
  it.each([
    ['Squat', '0043'],
    ['bench press', '0025'],
    ['RDL', '0085'],
    ['Barbell Romanian Deadlift', '0085'],
    ['Bulgarian split squat', '0410'],
    ['face pulls', '0203'],
    ['Pec deck', '0596'],
    ['T-bar row', '0606'],
    ['Chest-supported row', '0327'],
    ['Trap bar deadlift', '0811'],
    ['Cable fly', '0227'],
    ['Overhead triceps extension', '0194'],
    ['Lat pulldown', '2330'],
    ['Incline dumbbell press', '0314'],
    ['Plank', '2135'],
    ['Side plank', '0705'],
    ['Lateral raises', '0334'],
    ['Dumbbell bench press', '0289'],
  ])('%s', (name, id) => {
    expect(findExercise(name, everything)).toBe(id)
  })

  it.each([
    'lat pulldown',
    'lateral raise',
    'cable row',
    'leg curl',
    'plank',
    'pull-ups',
    'face pull',
    'hip thrust',
    'triceps pushdown',
    'incline dumbbell press',
  ])('finds something sensible for %s', (name) => {
    const id = findExercise(name, rules)
    expect(id, name).toBeTruthy()
    const t = exTitle(id as string).toLowerCase()
    const key = name.split(/[ -]/).at(-1)?.replace(/s$/, '') ?? ''
    expect(t).toContain(key)
  })

  it('does not invent', () => {
    expect(findExercise('underwater basket weaving', rules)).toBeNull()
  })

  it('stays inside the gym', () => {
    const home = { equipment: ['dumbbell'], injuries: [] }
    expect(findExercise('bench press', home)).not.toBe('0025')
  })
})

describe('changing the plan', () => {
  it('swaps, changes sets and keeps the old plan untouched', () => {
    const before = JSON.stringify(S)
    const r = editPlan(
      S,
      [
        { op: 'swap', day: 'Monday', ex: 'Overhead press', to: 'Lateral raise', why: 'Shoulder' },
        { op: 'set', day: 'Thursday', ex: 'Squat', sets: 4, reps: '4-6', kg: 95 },
      ],
      rules,
    )
    expect(JSON.stringify(S)).toBe(before)
    expect(r.skipped).toEqual([])
    expect(r.changes).toHaveLength(2)
    expect(r.changes[0].day).toBe('Monday')
    expect(r.plan.routines[1].ex[0]).toMatchObject({ sets: 4, reps: 6, repsMin: 4, weight: 95 })
    expect(r.changes[1].from).toContain('3 × 5, 100 kg')
    expect(r.changes[1].to).toBe('4 × 4 to 6, 95 kg')
  })

  it('moves, repeats and rests days without losing a session', () => {
    const r = editPlan(
      S,
      [
        { op: 'move', day: 'Monday', to: 'Thursday' },
        { op: 'repeat', day: 'Saturday', session: 'legs' },
      ],
      rules,
    )
    expect(weekOf(r.plan).map((d) => d.name)).toEqual(['Legs', '', '', 'Push', '', 'Legs', ''])
    const rest = editPlan(S, [{ op: 'rest', day: 'Thu' }], rules)
    expect(rest.plan.week).toEqual({ 1: 'a' })
    expect(rest.plan.routines).toHaveLength(2)
  })

  it('adds a new day and leaves out what it cannot find', () => {
    const r = editPlan(
      S,
      [
        {
          op: 'new',
          day: 'Saturday',
          session: 'Upper',
          ex: [
            { ex: 'Barbell row', sets: 4, reps: '6-8' },
            { ex: 'Moon jumps', sets: 3 },
          ],
        },
        { op: 'remove', day: 'Thursday', ex: 'Squat' },
        { op: 'swap', ex: 'Leg extension', to: 'Leg press' },
      ],
      rules,
    )
    expect(r.plan.routines.at(-1)).toMatchObject({ name: 'Upper' })
    expect(r.plan.routines.at(-1)?.ex).toHaveLength(1)
    expect(r.skipped).toHaveLength(3)
  })

  it('reads repetitions', () => {
    expect(readReps('6-8')).toEqual({ repsMin: 6, reps: 8 })
    expect(readReps(12)).toEqual({ reps: 12, repsMin: undefined })
    expect(readReps('lots')).toBeNull()
  })

  it('tells the coach what the week looks like', () => {
    expect(planInWords(S)[0]).toMatchObject({ day: 'Monday', session: 'Push' })
    expect(planInWords(S)[0].exercises[0]).toContain('4 × 6 to 8 at 80 kg')
  })
})
