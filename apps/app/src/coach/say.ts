import { effectiveRoutines } from '@syntropy/core/history'
import type { MoveId } from '@/coach3d/moves'
import { addDays, daysBetween, today } from '@/lib/dates'
import { exTitle } from '@/lib/ex'
import { nextSet } from '@/lib/forecast'
import { slotOf } from '@/lib/plan'
import { km } from '@/lib/run'
import type { MuscleRow } from '@/lib/summary'
import { fmtW, isBwExercise, muscleName, streakWeeks } from '@/lib/training'
import type { Run } from '@/stores/runs'
import type { Routine, TrainingState } from '@/stores/training'

/*
 * What the coach says on Today. Written here, from the user's own numbers, so it is instant,
 * works offline and is never wrong about a figure. One thought at a time: what matters now.
 */

export type Act = { label: string; href?: string; run?: 'start' | 'talk' | 'water' }
export interface Line {
  id: string
  move: MoveId
  text: string
  /** The one thing to do. */
  main?: Act
  other?: Act
}

export interface Facts {
  S: TrainingState
  runs: Run[]
  hour: number
  name: string
  kcalLeft: number
  proteinLeft: number
  mealsToday: number
  waterMl: number
  waterGoal: number
  readiness: number
  rows: MuscleRow[]
}

const list = (a: string[]) =>
  a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`

/** The lift a session is really about: its first compound, else its first exercise. */
export function mainLift(r: Routine) {
  const iso = new Set([
    'biceps',
    'triceps',
    'fly',
    'lateral-raise',
    'rear-delt',
    'calf',
    'core-flex',
    'core-anti',
    'other',
    'cardio',
  ])
  return r.ex.find((e) => !iso.has(slotOf(e.id))) ?? r.ex[0]
}

export const short = (id: string) =>
  exTitle(id)
    .replace(/\([^)]*\)/g, '')
    .replace(
      /\b(full range of motion|with .*|on .*|barbell|dumbbell|cable|smith machine|machine)\b/gi,
      '',
    )
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase()

export function sayToday(f: Facts, date = today()): Line {
  const { S, hour } = f
  const hi = hour < 12 ? 'Morning' : hour < 17 ? 'Hey' : 'Evening'
  if (S.active)
    return {
      id: 'live',
      move: 'ready',
      text: `${S.active.name} is still running. Shall we finish it?`,
      main: { label: 'Back to it', href: '/workout/' },
    }

  const done = S.workouts.filter((w) => w.d === date)
  const ran = f.runs.filter((r) => r.d === date)
  if (done.length) {
    const w = done.at(-1)!
    const sets = w.entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0)
    const records = w.prs?.length ?? 0
    return {
      id: 'done',
      move: records ? 'flex' : 'ready',
      text: records
        ? `${sets} sets and ${records === 1 ? 'a new record' : `${records} new records`}. That was a good one.`
        : `${sets} sets done. ${f.proteinLeft > 15 ? `Now eat: ${Math.round(f.proteinLeft)} g of protein to go.` : 'Food is on track too. Rest well.'}`,
      main:
        f.proteinLeft > 15
          ? { label: 'Log food', run: 'talk' }
          : { label: 'See the session', href: `/workout/summary/?id=${w.id}` },
      other:
        f.proteinLeft > 15
          ? { label: 'See the session', href: `/workout/summary/?id=${w.id}` }
          : undefined,
    }
  }
  if (ran.length)
    return {
      id: 'ran',
      move: 'cheer',
      text: `${km(
        ran.reduce((a, r) => a + r.meters, 0),
        1,
      )} km in the legs. Drink something, then eat.`,
      main: { label: 'Log food', run: 'talk' },
    }

  if (!S.routines.length)
    return {
      id: 'noplan',
      move: 'wave',
      text: `${hi}, ${f.name}. Tell me your days and your kit, and I will write your plan.`,
      main: { label: 'Build my plan', href: '/onboarding/training/' },
      other: { label: 'Ask me anything', run: 'talk' },
    }

  if (hour >= 23 || hour < 4)
    return {
      id: 'sleep',
      move: 'sleep',
      text: 'It is late. Sleep is where the muscle gets built, so go.',
      other: { label: 'Log food first', run: 'talk' },
    }

  const plan = effectiveRoutines(S, date) as Routine[]
  if (plan.length) {
    const r = plan[0]
    const lift = mainLift(r)
    const next = lift ? nextSet(S, lift) : null
    const tired = f.rows
      .filter((m) => m.state === 'fatigued')
      .slice(0, 2)
      .map((m) => muscleName(m.slug).toLowerCase())
    let text = `${r.name} today.`
    if (lift && next) {
      const load = isBwExercise(lift.id) ? `${next.r} reps` : `${fmtW(next.w)} kg for ${next.r}`
      text +=
        next.kind === 'up'
          ? ` Let's try ${load} on ${short(lift.id)}.`
          : ` Start with ${short(lift.id)}, ${load}.`
    }
    if (f.readiness < 45 && tired.length)
      text += ` Your ${list(tired)} are still tired, so go easy.`
    return {
      id: 'train',
      move: 'ready',
      text,
      main: { label: `Start ${r.name}`, run: 'start' },
      other: { label: 'Change it', run: 'talk' },
    }
  }

  const last = S.workouts.at(-1)
  const gap = last ? daysBetween(last.d, date) : 0
  if (gap > 9)
    return {
      id: 'back',
      move: 'wave',
      text: `Good to see you, ${f.name}. ${gap} days off is fine. We start a little lighter and build.`,
      main: { label: 'Pick a session', href: '/plan/' },
    }

  if (f.waterMl < f.waterGoal * 0.3 && hour >= 14)
    return {
      id: 'water',
      move: 'drink',
      text: `Rest day, and only ${(f.waterMl / 1000).toFixed(1)} L of water so far. Have a glass with me.`,
      main: { label: 'Had a glass', run: 'water' },
      other: { label: 'Go for a run', href: '/run/' },
    }

  let next = ''
  for (let i = 1; i < 8 && !next; i++) {
    const r = effectiveRoutines(S, addDays(date, i)) as Routine[]
    if (r.length) next = i === 1 ? `${r[0].name} is tomorrow.` : `${r[0].name} is in ${i} days.`
  }
  const weeks = streakWeeks(S)
  return {
    id: 'rest',
    move: 'breathe',
    text: `Rest day. ${next}${weeks > 2 ? ` ${weeks} weeks in a row now.` : ''}`.trim(),
    main:
      f.mealsToday === 0 && hour >= 9
        ? { label: 'Log food', run: 'talk' }
        : { label: 'Go for a run', href: '/run/' },
    other: { label: 'Train anyway', href: '/plan/' },
  }
}

/** One line under the calories. */
export function sayFood(kcalLeft: number, proteinLeft: number, meals: number): string {
  if (!meals) return 'Nothing logged yet today.'
  if (kcalLeft < -50) return 'A bit over today. One day changes nothing.'
  if (proteinLeft > 5) return `${Math.round(proteinLeft)} g of protein still to go.`
  return 'Protein is covered.'
}
