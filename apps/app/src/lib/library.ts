import { searchExercises } from '@syntropy/core/exercises'
import type { TrainingState } from '@/stores/training'
import { ALL_EXERCISES, EX, type Exercise, exTitle } from './ex'
import { candidates, kitAllows, type PlanInput, type Slot, STAPLES, slotOf } from './plan'
import { muscleName } from './training'

/* Finding an exercise: everyday names, the ones you do first, then the well-known ones. */

export type Group =
  | 'mine'
  | 'chest'
  | 'back'
  | 'shoulders'
  | 'arms'
  | 'legs'
  | 'glutes'
  | 'core'
  | 'cardio'
export const GROUPS: { value: Group; label: string; slots: Slot[]; bp: string[] }[] = [
  { value: 'mine', label: 'Yours', slots: [], bp: [] },
  {
    value: 'chest',
    label: 'Chest',
    slots: ['h-push', 'incline-push', 'fly', 'dip'],
    bp: ['chest'],
  },
  { value: 'back', label: 'Back', slots: ['v-pull', 'h-pull', 'hinge'], bp: ['back'] },
  {
    value: 'shoulders',
    label: 'Shoulders',
    slots: ['v-push', 'lateral-raise', 'rear-delt'],
    bp: ['shoulders', 'neck'],
  },
  { value: 'arms', label: 'Arms', slots: ['biceps', 'triceps'], bp: ['upper arms', 'lower arms'] },
  {
    value: 'legs',
    label: 'Legs',
    slots: ['squat', 'leg-press', 'lunge', 'hinge', 'quad-iso', 'ham-curl', 'calf'],
    bp: ['upper legs', 'lower legs'],
  },
  { value: 'glutes', label: 'Glutes', slots: ['glute', 'hinge', 'lunge'], bp: [] },
  { value: 'core', label: 'Core', slots: ['core-flex', 'core-anti', 'carry'], bp: ['waist'] },
  { value: 'cardio', label: 'Cardio', slots: ['cardio'], bp: ['cardio'] },
]

const STAPLE = new Set(Object.values(STAPLES).flat())
const listed = (e: Exercise): Exercise => ({ ...e, n: `${exTitle(e.id)} ${e.n}` })
let index: Exercise[] | null = null

/** Exercises from your plan and your recent sessions, most used first. */
export function yours(S: TrainingState): string[] {
  const n = new Map<string, number>()
  for (const r of S.routines) for (const e of r.ex) n.set(e.id, (n.get(e.id) ?? 0) + 3)
  for (const w of S.workouts.slice(-30))
    for (const e of w.entries) n.set(e.id, (n.get(e.id) ?? 0) + 1)
  return [
    ...(S.customEx as Exercise[]).map((e) => e.id),
    ...[...n].sort((a, b) => b[1] - a[1]).map(([id]) => id),
  ].filter((id, i, a) => EX[id] && a.indexOf(id) === i)
}

export interface Filter {
  q?: string
  group?: Group | null
  /** Only what this gym has. */
  kit?: string[] | null
  /** One kind of equipment, as the catalogue names it. */
  eq?: string | null
}

export function findExercises(f: Filter, S: TrainingState): string[] {
  index ??= ALL_EXERCISES.map(listed)
  const mine = yours(S)
  const own = (S.customEx as Exercise[]).map(listed)
  const g = GROUPS.find((x) => x.value === f.group)
  const kit = f.kit?.length ? new Set(f.kit) : null
  const q = f.q?.trim().toLowerCase() ?? ''
  if (g?.value === 'mine' && !q) return mine
  let list = [...own, ...index]
  if (g && g.value !== 'mine') {
    const slots = new Set<Slot>(g.slots)
    list = list.filter((e) => slots.has(slotOf(e.id)) || g.bp.includes(e.bp))
  }
  if (kit) list = list.filter((e) => e.custom || kitAllows(EX[e.id] ?? e, kit))
  if (f.eq) list = list.filter((e) => e.eq === f.eq)
  if (q) list = searchExercises(list, q) as Exercise[]
  const at = new Map(mine.map((id, i) => [id, i]))
  const score = (e: Exercise) => {
    const t = exTitle(e.id).toLowerCase()
    return (
      (q && t === q ? 9 : 0) +
      (q && t.startsWith(q) ? 3 : 0) +
      (q && t.includes(q) ? 2 : 0) +
      (at.has(e.id) ? 3 : 0) +
      (STAPLE.has(e.id) ? 2.5 : 0) -
      t.length * 0.02
    )
  }
  return list
    .map((e) => ({ id: e.id, k: score(e) }))
    .sort((a, b) => b.k - a.k)
    .map((x) => x.id)
}

/** "Chest, barbell". */
const TARGETS: Record<string, string> = {
  abs: 'Abs',
  adductors: 'Inner thighs',
  abductors: 'Outer hips',
  delts: 'Shoulders',
  pectorals: 'Chest',
  lats: 'Back',
  'upper back': 'Upper back',
  'levator scapulae': 'Neck',
  'serratus anterior': 'Ribs',
  spine: 'Lower back',
  quads: 'Thighs',
  gluteal: 'Glutes',
  'cardiovascular system': 'Cardio',
}

export function aboutEx(id: string): string {
  const ex = EX[id]
  if (!ex) return ''
  const eq = ex.eq
    .replace('leverage machine', 'machine')
    .replace('sled machine', 'machine')
    .replace('ez barbell', 'EZ bar')
    .replace('body weight', 'no equipment')
  const m = TARGETS[ex.tg] ?? muscleName(ex.tg)
  return `${m.charAt(0).toUpperCase()}${m.slice(1)}, ${eq}`
}

/** What could stand in for an exercise: same movement, what the gym has, staples first. */
export function swapsFor(id: string, input: PlanInput, not: string[] = []): string[] {
  const out = candidates(slotOf(id), input).filter((x) => x !== id && !not.includes(x))
  return out.slice(0, 12)
}
