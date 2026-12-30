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

/** Colour for a day: grey when nothing logged, sage near target, peach under, ember over. */
export function dayColor(d: DayStat): { bg: string; fg: string } {
  if (!d.meals) return { bg: 'rgba(255,255,255,0.04)', fg: 'rgba(255,255,255,0.35)' }
  const r = d.kcal / Math.max(1, d.target)
  if (r > 1.1)
    return { bg: `rgba(240,86,15,${Math.min(0.85, 0.35 + (r - 1.1) * 2)})`, fg: '#FFFFFF' }
  if (r >= 0.9) return { bg: 'rgba(159,196,110,0.6)', fg: '#0A0A0A' }
  return { bg: `rgba(255,217,138,${Math.max(0.15, r * 0.55)})`, fg: '#FFFFFF' }
}
