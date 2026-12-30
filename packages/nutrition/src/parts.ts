import type { Food } from './foods'
import { INGREDIENT_BY_ID, type Ingredient } from './ingredients'
import { type Macros, type MealItem, newId, ZERO } from './meals'

/** One ingredient of a dish: how much of it is in the whole portion, and its values per 100 g. */
export interface FoodPart {
  id: string
  name: string
  grams: number
  per100: Macros
  /** Row in the ingredient table, when the values come from there and not from the AI. */
  ingId?: string
  /** What was said: "1 tbsp", "4". */
  said?: string
}

const r1 = (n: number) => Math.round(n * 10) / 10

export const partMacros = (p: FoodPart): Macros => ({
  kcal: (p.per100.kcal * p.grams) / 100,
  protein: (p.per100.protein * p.grams) / 100,
  carbs: (p.per100.carbs * p.grams) / 100,
  fat: (p.per100.fat * p.grams) / 100,
})

export const partsTotal = (parts: FoodPart[]): Macros =>
  parts.map(partMacros).reduce(
    (a, b) => ({
      kcal: a.kcal + b.kcal,
      protein: a.protein + b.protein,
      carbs: a.carbs + b.carbs,
      fat: a.fat + b.fat,
    }),
    ZERO,
  )

export const partFrom = (ing: Ingredient, grams: number, said?: string): FoodPart => ({
  id: newId('pt'),
  name: ing.name,
  grams: r1(grams),
  per100: ing.per,
  ingId: ing.id,
  ...(said ? { said } : {}),
})

/** Recomputes a dish from its ingredients. The parts describe `qty` units together. */
export function withParts(item: MealItem, parts: FoodPart[]): MealItem {
  const t = partsTotal(parts)
  const q = item.qty || 1
  const grams = parts.reduce((a, p) => a + p.grams, 0)
  return {
    ...item,
    foodId: undefined,
    parts,
    unitLabel: `${Math.round(grams / q)} g`,
    per: {
      kcal: r1(t.kcal / q),
      protein: r1(t.protein / q),
      carbs: r1(t.carbs / q),
      fat: r1(t.fat / q),
    },
  }
}

/**
 * The ingredients of a dish for the amount eaten now. A dish from the food table that was never
 * broken down is its own single part, so that "add a spoon of ghee" works on everything.
 */
export function partsOf(item: MealItem, food?: Food): FoodPart[] {
  if (item.parts?.length) {
    // The stored parts are for the quantity at the time; scale them to the quantity now.
    const t = partsTotal(item.parts)
    const now = item.per.kcal * item.qty
    const k = t.kcal > 0.5 ? now / t.kcal : 1
    return Math.abs(k - 1) < 0.01
      ? item.parts
      : item.parts.map((p) => ({ ...p, grams: r1(p.grams * k) }))
  }
  const perUnit =
    food?.gramsPerUnit ?? (Number(item.unitLabel?.match(/(\d+(?:\.\d+)?) ?g/)?.[1]) || 100)
  const k = 100 / perUnit
  return [
    {
      id: newId('pt'),
      name: item.name,
      grams: r1(perUnit * item.qty),
      per100: {
        kcal: item.per.kcal * k,
        protein: item.per.protein * k,
        carbs: item.per.carbs * k,
        fat: item.per.fat * k,
      },
    },
  ]
}

const NEEDS_FAT = new Set(['egg', 'meat', 'fish', 'plant', 'veg'])
/** True when something was cooked and nobody mentioned oil, butter or ghee. */
export function fatMissing(item: MealItem): boolean {
  if (!item.parts?.length) return false
  if (/boiled|raw|salad|poached|steamed|smoothie|shake|juice|sandwich|sushi/i.test(item.name))
    return false
  const kinds = item.parts.map((p) => (p.ingId ? INGREDIENT_BY_ID[p.ingId]?.kind : undefined))
  if (item.parts.some((p) => /oil|butter|ghee|fat/i.test(p.name))) return false
  return kinds.includes('egg') || kinds.filter((k) => k && NEEDS_FAT.has(k)).length > 1
}
