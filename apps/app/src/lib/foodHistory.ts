'use client'

import { dayTotals } from '@syntropy/nutrition'
import { useMemo } from 'react'
import { useGoal, useNutrition, useProfile, useTraining } from '@/stores'
import { dayTargets, isTrainingDay, targetsFor } from './summary'

export type DayStat = {
  date: string
  kcal: number
  protein: number
  carbs: number
  fat: number
  target: number
  meals: number
}

/** Per-day intake and target for a list of dates. */
export function useDayStats(dates: string[]): DayStat[] {
  const meals = useNutrition((s) => s.meals)
  const S = useTraining((s) => s.S)
  const p = useProfile()
  const g = useGoal()
  return useMemo(() => {
    const t = targetsFor(p, S, g, meals)
    const byDate = new Map<string, typeof meals>()
    for (const m of meals) byDate.set(m.date, [...(byDate.get(m.date) ?? []), m])
    return dates.map((date) => {
      const dm = byDate.get(date) ?? []
      const tot = dayTotals(dm)
      return { date, ...tot, target: dayTargets(t, isTrainingDay(S, date)).kcal, meals: dm.length }
    })
  }, [dates, meals, S, p, g])
}
