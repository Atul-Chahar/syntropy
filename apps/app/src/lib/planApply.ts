'use client'

import type { CoachAction, PlannedEx } from '@syntropy/ai'
import { useProfile, useTraining } from '@/stores'
import { DEFAULT_PROFILE, type Profile } from '@/stores/profile'
import type { Routine, RoutineEx, TrainingState } from '@/stores/training'
import {
  type GeneratedPlan,
  GYM_PRESETS,
  generatePlan,
  INJURIES,
  type PlanInput,
  type PlanRoutine,
} from './plan'
import { type Plan, toRows } from './planEdit'

type Setup = Pick<
  Profile,
  | 'trainingGoal'
  | 'experience'
  | 'trainingDaysPerWeek'
  | 'preferredDays'
  | 'sessionMin'
  | 'equipment'
  | 'focus'
  | 'injuries'
  | 'cardio'
>

/** What the plan builder needs to know, from the profile. */
export const planInput = (p: Setup): PlanInput => ({
  goal: p.trainingGoal,
  experience: p.experience,
  days: p.trainingDaysPerWeek,
  preferredDays: p.preferredDays.length === p.trainingDaysPerWeek ? p.preferredDays : undefined,
  sessionMin: p.sessionMin,
  equipment: p.equipment.length
    ? p.equipment
    : (GYM_PRESETS.find((g) => g.id === 'local')?.equipment ?? []),
  focus: p.focus,
  injuries: p.injuries,
  cardio: p.cardio,
})

export const rulesOf = (p: Setup) => ({
  equipment: planInput(p).equipment,
  injuries: p.injuries,
})

type NewPlan = Extract<CoachAction, { type: 'plan_new' }>
const FOCUS = ['chest', 'back', 'shoulders', 'arms', 'glutes', 'legs', 'core']

/** The setup a "build me a new plan" asks for: what was said, the rest as it is. */
export function setupFrom(a: NewPlan, p: Profile): Partial<Setup> {
  const one = <T extends string>(x: string | undefined, of: T[]) =>
    of.includes(x as T) ? (x as T) : undefined
  const out: Partial<Setup> = {}
  const goal = one(a.goal, ['muscle', 'strength', 'fatloss', 'general'])
  if (goal && goal !== p.trainingGoal) out.trainingGoal = goal
  if (a.days && a.days !== p.trainingDaysPerWeek) {
    out.trainingDaysPerWeek = Math.round(a.days)
    out.preferredDays = []
  }
  if (a.minutes && a.minutes !== p.sessionMin)
    out.sessionMin = Math.min(120, Math.max(30, Math.round(a.minutes / 5) * 5))
  if (a.focus) out.focus = a.focus.filter((f) => FOCUS.includes(f))
  if (a.injuries)
    out.injuries = [
      ...new Set([...p.injuries, ...a.injuries.filter((i) => INJURIES.some((x) => x.id === i))]),
    ]
  const cardio = one(a.cardio, ['none', 'finishers', 'separate'])
  if (cardio && cardio !== p.cardio) out.cardio = cardio
  return out
}

/** A generated plan as the training engine stores it, starting from weights already lifted. */
export function asPlan(g: Pick<GeneratedPlan, 'routines' | 'week'>, S: TrainingState): Plan {
  const row = (x: PlanRoutine['ex'][number]): RoutineEx => ({
    id: x.id,
    sets: x.sets,
    reps: x.reps,
    weight: S.exWeights[x.id]?.w ?? 0,
    ...(x.mode ? { mode: x.mode } : {}),
    ...(x.sec ? { sec: x.sec } : {}),
    ...(x.min ? { min: x.min } : {}),
    ...(x.speed ? { speed: x.speed } : {}),
    ...(x.repsMin && x.repsMin < x.reps ? { repsMin: x.repsMin, prog: 'double' } : {}),
  })
  return {
    routines: g.routines.map(
      (r): Routine => ({
        id: r.id,
        name: r.name,
        emoji: r.emoji,
        ex: r.ex.map(row),
      }),
    ),
    week: { ...g.week },
  }
}

export const buildPlan = (setup: Partial<Setup>, S: TrainingState) =>
  asPlan(generatePlan(planInput({ ...DEFAULT_PROFILE, ...useProfile.getState(), ...setup })), S)

/** Puts a plan in place and keeps the one before, so it is always possible to go back. */
export function putPlan(plan: Plan, setup?: Partial<Setup>): () => void {
  const { routines, week, dayPlan, pastPlans } = useTraining.getState().S
  const before = useProfile.getState()
  const old = Object.fromEntries(
    Object.keys(setup ?? {}).map((k) => [k, before[k as keyof Setup]]),
  ) as Partial<Setup>
  useTraining.getState().update((s) => {
    if (routines.length)
      s.pastPlans = [{ at: Date.now(), routines, week }, ...(pastPlans ?? [])].slice(0, 5)
    s.routines = plan.routines
    s.week = plan.week
    s.dayPlan = {}
  })
  if (setup) before.set(setup)
  return () => {
    useTraining.getState().update((s) => {
      s.routines = routines
      s.week = week
      s.dayPlan = dayPlan
      s.pastPlans = pastPlans
    })
    if (setup) useProfile.getState().set(old)
  }
}

/** Starts a single session that is not part of the week. */
export function startOnce(name: string, list: PlannedEx[]): boolean {
  const { rows } = toRows(list, rulesOf(useProfile.getState()), useTraining.getState().S)
  return startRows(name, rows)
}

/** Starts a session from plan rows. The plan itself stays as it was. */
export function startRows(name: string, rows: RoutineEx[]): boolean {
  const T = useTraining.getState()
  if (T.S.active || !rows.length) return false
  const id = `once-${Date.now().toString(36)}`
  T.saveRoutine({ id, name: name.slice(0, 40), ex: rows })
  T.start([id])
  // The session keeps its own copy of the exercises.
  T.update((s) => {
    s.routines = s.routines.filter((r) => r.id !== id)
  })
  return true
}
