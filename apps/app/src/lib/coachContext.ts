'use client'

import type { CoachContext } from '@syntropy/ai'
import { effectiveRoutines } from '@syntropy/core/history'
import {
  dayTotals,
  FOOD_BY_ID,
  frequentIds,
  GOAL_INFO,
  mealTotals,
  SLOT_LABEL,
  trendRate,
} from '@syntropy/nutrition'
import {
  useGoal,
  useMealPlan,
  useNutrition,
  useProfile,
  useRuns,
  useTraining,
  useWater,
} from '@/stores'
import type { TrainingState } from '@/stores/training'
import { waterOn } from '@/stores/water'
import { weighInsOf } from './bodyData'
import { addDays, today } from './dates'
import { forecastLift } from './forecast'
import { GYM_PRESETS } from './plan'
import { planInWords } from './planEdit'
import { pace } from './run'
import { bodyOf, dayTargets, isTrainingDay, muscleRows, readinessOf, targetsFor } from './summary'
import { exTitle, muscleName } from './training'

/** The allowlisted summary of the user's data that the coach may see (never raw logs). */
export function buildCoachContext(): CoachContext {
  const p = useProfile.getState()
  const g = useGoal.getState()
  const S = useTraining.getState().S
  const meals = useNutrition.getState().meals
  const recent = useNutrition.getState().recent
  const water = useWater.getState().days
  const t = today()
  const body = bodyOf(p, S)
  const targets = targetsFor(p, S, g, meals, t)
  const dt = dayTargets(targets, isTrainingDay(S, t))
  const todays = meals.filter((m) => m.date === t)
  const eaten = dayTotals(todays)
  const { rows } = muscleRows(S)
  let next: CoachContext['nextSession']
  for (let i = 0; i < 8 && !next; i++) {
    const d = addDays(t, i)
    const r = effectiveRoutines(S, d) as { name: string }[]
    if (r.length && !S.workouts.some((w) => w.d === d)) next = { date: d, name: r[0].name }
  }
  const week = Array.from({ length: 7 }, (_, i) => addDays(t, -i - 1))
  const weekMeals = week.map((d) => meals.filter((m) => m.date === d)).filter((x) => x.length)
  const wk = weekMeals.map(dayTotals)
  const weighIns = weighInsOf(S.bodyweight, p.weightKg)
  const lastW = weighIns[weighIns.length - 1]
  const ids = [...new Set([...recent, ...frequentIds(p.cuisine)])].slice(0, 20)
  return {
    today: t,
    profile: {
      name: p.name.split(' ')[0] || 'there',
      sex: p.sex,
      age: p.age,
      heightCm: p.heightCm,
      weightKg: body.weightKg,
      goal: GOAL_INFO[g.type].name,
      pace: g.pace,
      diet: p.diet ?? undefined,
      cuisine: p.cuisine,
      units: p.units,
      avoidFoods: p.avoidFoods.length ? p.avoidFoods : undefined,
      training: p.trainingDone
        ? {
            focus: p.trainingGoal,
            experience: p.experience,
            daysPerWeek: p.trainingDaysPerWeek,
            sessionMin: p.sessionMin,
            gym: GYM_PRESETS.find((x) => x.id === p.gymType)?.label ?? 'custom equipment',
            injuries: p.injuries,
            cardio: p.cardio,
          }
        : undefined,
    },
    targets: {
      kcal: dt.kcal,
      protein: dt.protein,
      carbs: dt.carbs,
      fat: dt.fat,
      waterMl: dt.waterMl,
      trainingDay: dt.trainingDay,
    },
    todayIntake: {
      kcal: Math.round(eaten.kcal),
      protein: Math.round(eaten.protein),
      carbs: Math.round(eaten.carbs),
      fat: Math.round(eaten.fat),
      meals: todays.map((m) => ({
        slot: SLOT_LABEL[m.slot],
        items: `${m.items.map((i) => `${i.qty} ${i.unit} ${i.name}${i.addedLater ? ' (added later)' : ''}`).join(', ')} = ${Math.round(mealTotals(m).kcal)} kcal`,
      })),
    },
    waterMl: waterOn(water, t),
    readiness: readinessOf(S),
    fatigued: rows
      .filter((r) => r.state === 'fatigued' || r.state === 'recovering')
      .slice(0, 5)
      .map((r) => `${muscleName(r.slug)} (${r.state}, ready in ~${r.hoursToReady} h)`),
    lastSessions: S.workouts
      .slice(-4)
      .reverse()
      .map((w) => ({
        date: w.d,
        name: w.name,
        sets: w.entries.reduce((a, e) => a + e.sets.filter((s) => s.done).length, 0),
        volumeKg: Math.round(w.vol ?? 0),
        prs: (w.prs ?? []).map(exTitle),
      })),
    nextSession: next,
    weightTrend: lastW ? { current: lastW.w, kgPerWeek: trendRate(weighIns, 21, t) } : undefined,
    week: wk.length
      ? {
          avgKcal: Math.round(wk.reduce((a, x) => a + x.kcal, 0) / wk.length),
          avgProtein: Math.round(wk.reduce((a, x) => a + x.protein, 0) / wk.length),
          trainingDays: S.workouts.filter((w) => w.d >= addDays(t, -7)).length,
        }
      : undefined,
    plan: planInWords(S),
    mealPlan: useMealPlan
      .getState()
      .days.filter((d) => d.date >= t)
      .map((d) => ({ date: d.date, meals: d.meals.map((m) => `${m.slot}: ${m.title}`) })),
    lifts: mainLifts(S),
    runs: useRuns
      .getState()
      .runs.slice(-6)
      .reverse()
      .map((r) => ({
        date: r.d,
        km: Math.round(r.meters / 10) / 100,
        minutes: Math.round(r.sec / 60),
        pace: `${pace(r.sec, r.meters)} /km`,
      })),
    foodsForActions: ids
      .filter((id) => FOOD_BY_ID[id])
      .map((id) => ({ id, name: FOOD_BY_ID[id].name, unit: FOOD_BY_ID[id].unitLabel })),
  }
}

/** The lifts trained most in the last two months, with recent best sets and the trend. */
export function topLifts(S: TrainingState, limit = 5): string[] {
  const from = addDays(today(), -60)
  const n = new Map<string, number>()
  for (const w of S.workouts)
    if (w.d >= from)
      for (const e of w.entries)
        if (e.sets.some((s) => s.done && s.w > 0)) n.set(e.id, (n.get(e.id) ?? 0) + 1)
  return [...n]
    .sort((a, b) => b[1] - a[1])
    .flatMap(([id, k]) => (k > 1 ? [id] : []))
    .slice(0, limit)
}

function mainLifts(S: TrainingState): CoachContext['lifts'] {
  return topLifts(S, 6).map((id) => {
    const f = forecastLift(S, id)
    const recent = S.workouts
      .filter((w) => w.entries.some((e) => e.id === id))
      .slice(-6)
      .map((w) => {
        const sets = w.entries.find((e) => e.id === id)?.sets.filter((s) => s.done && !s.warmup)
        return `${w.d}: ${(sets ?? []).map((s) => `${s.w}x${s.r}${s.rpe ? `@${s.rpe}` : ''}`).join(' ')}`
      })
    return {
      name: exTitle(id),
      recent,
      ...(f
        ? {
            trend: f.trend,
            oneRepMaxKg: Math.round(f.now),
            in4WeeksKg: Math.round(f.weeks[3].y),
          }
        : {}),
    }
  })
}
