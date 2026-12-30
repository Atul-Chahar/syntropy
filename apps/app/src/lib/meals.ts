import type { Estimate } from '@syntropy/ai'
import { estimateFood } from '@syntropy/ai'
import {
  type Ask,
  askAbout,
  type Dish,
  itemMacros,
  type Meal,
  type MealItem,
  type MealSlot,
  mealTotals,
  type Reading,
  SLOT_LABEL,
  slotForHour,
} from '@syntropy/nutrition'
import { deletePhoto } from '@/platform/storage'
import { useNutrition, useProfile } from '@/stores'
import type { Draft } from '@/stores/nutrition'
import { type AiResult, withAi } from './ai'
import { addDays, daysBetween, today } from './dates'

/** "for lunch yesterday" says where a meal belongs. */
export function whenFrom(text: string): { slot?: MealSlot; date?: string } {
  const t = text.toLowerCase()
  const slot = t.match(/\b(breakfast|lunch|dinner|snack)\b/)?.[1] as MealSlot | undefined
  return {
    slot,
    date: /\b(yesterday|last night)\b/.test(t) ? addDays(today(), -1) : undefined,
  }
}

export const slotNow = (): MealSlot => slotForHour(new Date().getHours())

export function draftFrom(dishes: Dish[], more: Partial<Draft> & { said?: string } = {}): Draft {
  const asks: Record<string, Ask> = {}
  for (const d of dishes) {
    const a = askAbout(d)
    if (a) asks[d.item.id] = a
  }
  const said = more.said ? whenFrom(more.said) : {}
  return {
    title: dishes.length === 1 ? dishes[0].item.name : '',
    items: dishes.map((d) => d.item),
    ...more,
    asks,
    slot: said.slot ?? more.slot ?? slotNow(),
    date: said.date ?? more.date,
  }
}

/** Dishes from words the phone could not work out alone. */
export const estimateWords = (
  text: string,
  onProgress?: Parameters<typeof estimateFood>[1]['onProgress'],
  signal?: AbortSignal,
): Promise<AiResult<Estimate>> =>
  withAi('text', ({ client, model }) =>
    estimateFood(client, {
      model,
      text,
      slot: whenFrom(text).slot,
      cuisine: useProfile.getState().cuisine,
      onProgress,
      signal,
    }),
  )

/** The best reading there is: the phone's own when it understood every word, else the AI's. */
export async function readMeal(
  text: string,
  local: Reading,
  onProgress?: Parameters<typeof estimateWords>[1],
  signal?: AbortSignal,
): Promise<{ dishes: Dish[]; missed: string[]; trouble?: string }> {
  if (local.sure && local.dishes.length) return { dishes: local.dishes, missed: [] }
  const r = await estimateWords(text, onProgress, signal)
  if (r.ok) return { dishes: r.value.dishes, missed: [] }
  return { dishes: local.dishes, missed: local.missed, trouble: r.message }
}

export const kcalOf = (d: Dish) => Math.round(itemMacros(d.item).kcal)

export type Usual = { key: string; title: string; kcal: number; meal: Meal; times: number }

/**
 * Meals this person tends to eat at this time of day: same foods, counted over two months and
 * weighted towards recent ones. One tap logs them again.
 */
export function usualMeals(meals: Meal[], slot: MealSlot, now = today(), limit = 6): Usual[] {
  const seen = new Map<string, Usual & { score: number }>()
  for (const m of meals) {
    const ago = daysBetween(m.date, now)
    if (ago < 0 || ago > 60 || !m.items.length) continue
    const names = m.items.map((i) => i.name.toLowerCase()).sort()
    const key = names.join('|')
    const score = (m.slot === slot ? 1 : 0.15) * 0.97 ** ago
    const had = seen.get(key)
    if (had) {
      had.score += score
      had.times++
      if (m.date >= had.meal.date) had.meal = m
    } else seen.set(key, { key, title: '', kcal: 0, meal: m, times: 1, score })
  }
  return [...seen.values()]
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map(({ score: _s, ...u }) => ({
      ...u,
      title: mealTitle(u.meal),
      kcal: Math.round(mealTotals(u.meal).kcal),
    }))
}

const listed = (a: string[]) =>
  a.length < 2 ? (a[0] ?? '') : `${a.slice(0, -1).join(', ')} and ${a.at(-1)}`

/** "Dal tadka, 2 rotis and rice" */
export function mealTitle(m: Pick<Meal, 'items' | 'title'>, max = 3): string {
  const names = m.items.map((i, at) => {
    const n = at ? i.name.toLowerCase() : i.name
    return i.unit === 'pc' && i.qty > 1
      ? `${i.qty} ${n.toLowerCase()}${/s$/.test(n) ? '' : 's'}`
      : n
  })
  if (!names.length) return m.title ?? ''
  const cut =
    names.length > max ? [...names.slice(0, max - 1), `${names.length - max + 1} more`] : names
  const s = listed(cut)
  return s.charAt(0).toUpperCase() + s.slice(1)
}

/** Logs the same food again, now. */
export function logAgain(m: Meal, slot: MealSlot, date = today()): string {
  const copy = m.items.map((i) => ({
    ...i,
    id: `it_${Math.random().toString(36).slice(2, 10)}`,
    addedLater: false,
    parts: i.parts?.map((p) => ({ ...p })),
  }))
  return useNutrition.getState().addItems(date, slot, copy)
}

export const slotName = (x: MealSlot) => (x === 'extra' ? 'Between meals' : SLOT_LABEL[x])
export const addTo = (x: MealSlot) =>
  x === 'extra' ? 'Save it' : x === 'snack' ? 'Save as a snack' : `Add to ${x}`
export const savedTo = (x: MealSlot) =>
  x === 'extra' ? 'Saved' : x === 'snack' ? 'Snack saved' : `Added to ${x}`

/** Saves food: into the meal that is already there, or as a new one. */
export function commitMeal(m: {
  slot: MealSlot
  date: string
  time: string
  items: MealItem[]
  title?: string
  photoId?: string
}) {
  const n = useNutrition.getState()
  const there =
    m.slot === 'extra' ? undefined : n.meals.find((x) => x.date === m.date && x.slot === m.slot)
  if (there) {
    n.addItems(m.date, m.slot, m.items, true)
    if (m.photoId && !there.photoId) n.updateMeal(there.id, { photoId: m.photoId })
    else if (m.photoId) void deletePhoto(m.photoId)
  } else n.saveMeal({ ...m, title: m.title || undefined })
  n.setDraft(null)
}
