import { planMeals } from '@syntropy/ai'
import { mealTotals, newId, type PlannedDay, type PlannedMeal } from '@syntropy/nutrition'
import { useGoal, useMealPlan, useNutrition, useProfile, useTraining } from '@/stores'
import { withAi } from './ai'
import { addDays, parseIso, today } from './dates'
import { dayTargets, isTrainingDay, targetsFor } from './summary'

const weekday = (d: string) => parseIso(d).toLocaleDateString('en-GB', { weekday: 'long' })

/** Plans the next seven days, or changes the plan that is there when there is one. */
export async function makeMealPlan(wish: string, keep: boolean) {
  const p = useProfile.getState()
  const S = useTraining.getState().S
  const t = targetsFor(p, S, useGoal.getState(), useNutrition.getState().meals, today())
  const had = keep ? useMealPlan.getState().days.filter((d) => d.date >= today()) : []
  const from = had[0]?.date ?? today()
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(from, i)
    const dt = dayTargets(t, isTrainingDay(S, date))
    return { date, weekday: weekday(date), kcal: dt.kcal, protein: dt.protein }
  })
  return withAi('chat', ({ client, model }) =>
    planMeals(client, {
      model,
      days,
      wish,
      now: had.length ? had : undefined,
      diet: p.diet ?? undefined,
      avoid: p.avoidFoods,
      cuisine: p.cuisine,
    }),
  )
}

export const dayKcal = (d: PlannedDay) =>
  d.meals.reduce(
    (a, m) => {
      const t = mealTotals(m)
      return { kcal: a.kcal + t.kcal, protein: a.protein + t.protein }
    },
    { kcal: 0, protein: 0 },
  )

/** Opens a planned meal for checking; it is saved only from there. */
export function draftPlanned(m: PlannedMeal, date: string) {
  useNutrition.getState().setDraft({
    title: m.title,
    slot: m.slot,
    date,
    items: m.items.map((i) => ({ ...i, id: newId('it') })),
  })
}
