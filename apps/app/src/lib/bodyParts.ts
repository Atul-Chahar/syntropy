import type { TrainingState } from '@/stores/training'
import { addDays, DAY_MS, today, weekdayName } from './dates'
import type { Group } from './library'
import { isWarmup } from './session'
import { muscleRows, primaryMusclesOf } from './summary'

/* The body in the words people use for it, and how rested each part is. */

export interface Part {
  id: string
  name: string
  slugs: string[]
  /** Where its exercises are in the library. */
  group: Group
  back?: boolean
  /** Big enough to plan a day around. */
  main?: boolean
}
export const PARTS: Part[] = [
  { id: 'chest', name: 'Chest', slugs: ['chest'], group: 'chest', main: true },
  {
    id: 'back',
    name: 'Back',
    slugs: ['upper-back', 'trapezius'],
    group: 'back',
    back: true,
    main: true,
  },
  { id: 'shoulders', name: 'Shoulders', slugs: ['deltoids'], group: 'shoulders', main: true },
  { id: 'biceps', name: 'Biceps', slugs: ['biceps'], group: 'arms' },
  { id: 'triceps', name: 'Triceps', slugs: ['triceps'], group: 'arms', back: true },
  { id: 'thighs', name: 'Thighs', slugs: ['quadriceps', 'adductors'], group: 'legs', main: true },
  {
    id: 'hamstrings',
    name: 'Hamstrings',
    slugs: ['hamstring'],
    group: 'legs',
    back: true,
    main: true,
  },
  { id: 'glutes', name: 'Glutes', slugs: ['gluteal'], group: 'glutes', back: true, main: true },
  { id: 'calves', name: 'Calves', slugs: ['calves', 'tibialis'], group: 'legs', back: true },
  { id: 'core', name: 'Core', slugs: ['abs', 'obliques'], group: 'core' },
  { id: 'lower-back', name: 'Lower back', slugs: ['lower-back'], group: 'back', back: true },
  { id: 'forearms', name: 'Forearms', slugs: ['forearm'], group: 'arms' },
]

export interface PartState extends Part {
  fatigue: number
  hours: number
  last: string | null
}

export function bodyParts(S: TrainingState, now = Date.now()): PartState[] {
  const rows = new Map(muscleRows(S, now).rows.map((r) => [r.slug, r]))
  return PARTS.map((p) => {
    const mine = p.slugs.flatMap((s) => rows.get(s) ?? [])
    const last = mine
      .map((r) => r.last ?? '')
      .sort()
      .at(-1)
    return {
      ...p,
      fatigue: Math.max(0, ...mine.map((r) => r.fatigue)),
      hours: Math.max(0, ...mine.map((r) => r.hoursToReady)),
      last: last || null,
    }
  })
}

/** "Ready", "Tonight", "Tomorrow", "Friday" */
export function readyWord(hours: number, now = Date.now()): string {
  if (hours <= 0) return 'Ready'
  const at = new Date(now + hours * 3600000)
  const d = new Date(now)
  const days = Math.round(
    (new Date(at).setHours(12, 0, 0, 0) - new Date(d).setHours(12, 0, 0, 0)) / DAY_MS,
  )
  if (days === 0) return at.getHours() >= 17 ? 'Tonight' : 'Later today'
  if (days === 1) return 'Tomorrow'
  return weekdayName(addDays(today(), days))
}

const list = (x: string[]) =>
  x.length > 1 ? `${x.slice(0, -1).join(', ')} and ${x.at(-1)}` : (x[0] ?? '')

/** "Your back and biceps need until Friday. Your legs are fresh." */
export function recoverySays(parts: PartState[], now = Date.now()): string {
  const tired = parts.filter((p) => p.hours > 0).sort((a, b) => b.hours - a.hours)
  const fresh = parts.filter((p) => p.main && p.hours <= 0).map((p) => p.name.toLowerCase())
  if (!tired.length)
    return parts.some((p) => p.last)
      ? 'Everything is rested. Train whatever you like today.'
      : 'Train once, and I keep track of what needs rest.'
  const until = readyWord(tired[0].hours, now)
  const same = tired.filter((p) => readyWord(p.hours, now) === until).slice(0, 2)
  const names = list(same.map((p) => p.name.toLowerCase()))
  const first = `Your ${names} ${same.length > 1 || /s$/.test(names) ? 'need' : 'needs'} until ${
    /today|Tonight|Tomorrow/.test(until) ? until.toLowerCase() : until
  }.`
  return fresh.length
    ? `${first} Your ${list(fresh.slice(0, 2))} ${fresh.length > 1 || /s$/.test(fresh[0]) ? 'are' : 'is'} fresh.`
    : first
}

/** Working sets a week for each part, over the last `days`. */
export function weekSets(S: TrainingState, days = 7, end = today()) {
  const since = addDays(end, -days)
  const n = new Map<string, number>()
  for (const w of S.workouts)
    if (w.d > since)
      for (const e of w.entries) {
        const k = e.sets.filter((x) => x.done && !isWarmup(x)).length
        for (const m of primaryMusclesOf(e.id)) n.set(m, (n.get(m) ?? 0) + k)
      }
  return PARTS.map((p) => ({
    ...p,
    sets: Math.max(0, ...p.slugs.map((s) => n.get(s) ?? 0)) / (days / 7),
  }))
}
