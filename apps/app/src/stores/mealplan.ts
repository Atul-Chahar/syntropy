'use client'

import type { PlannedDay } from '@syntropy/nutrition'
import { persisted } from './persist'

type MealPlanStore = {
  days: PlannedDay[]
  note: string
  set: (p: { days: PlannedDay[]; note: string }) => void
}

/** The meals planned for the coming days. Planned food counts only once it is logged. */
export const useMealPlan = persisted<MealPlanStore>('mealplan', (set) => ({
  days: [],
  note: '',
  set: (p) => set(p),
}))
