import { FOOD_BY_ID } from './foods'
import { type MainSlot, type MealItem, mealTotals, newId } from './meals'
import { withParts } from './parts'

export interface PlannedMeal {
  slot: MainSlot
  title: string
  items: MealItem[]
}
export interface PlannedDay {
  date: string
  meals: PlannedMeal[]
}

const near = (n: number, step: number) => Math.max(step, Math.round(n / step) * step)

/** One food, a little more or less of it, in amounts a person can measure. */
function sized(i: MealItem, k: number): MealItem {
  const id = newId('it')
  if (i.parts?.length)
    return withParts(
      { ...i, id },
      i.parts.map((p) => ({
        ...p,
        id: newId('pt'),
        grams: near(p.grams * k, amountStep(p.grams)),
      })),
    )
  const step = (i.foodId && FOOD_BY_ID[i.foodId]?.step) || 0.5
  const qty = near(i.qty * k, step)
  return { ...i, id, qty, baseQty: qty }
}
const amountStep = (g: number) => (g < 15 ? 0.5 : g < 60 ? 5 : 10)

/**
 * Fits a day's portions to its calorie target. Portions move by at most 30 %: past that, a normal
 * meal stops being one, and it is more honest to show that the day misses the target.
 */
export function fitDay(day: PlannedDay, kcal: number): PlannedDay {
  const total = day.meals.reduce((a, m) => a + mealTotals(m).kcal, 0)
  const k = total ? Math.min(1.3, Math.max(0.7, kcal / total)) : 1
  return { ...day, meals: day.meals.map((m) => ({ ...m, items: m.items.map((i) => sized(i, k)) })) }
}
