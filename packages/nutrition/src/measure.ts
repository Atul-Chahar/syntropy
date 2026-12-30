import { formatQty } from './foods'
import { INGREDIENT_BY_ID, type Measure } from './ingredients'
import type { MealItem } from './meals'
import { type FoodPart, withParts } from './parts'
import type { Dish } from './speech'

/** An amount the way a person would say it: 4 eggs, 1 tbsp of butter, 120 g of rice. */
export interface Amount {
  /** How many of `unit`. */
  n: number
  unit: Measure | 'g'
  /** Grams in one unit. */
  each: number
  step: number
}

const ORDER: Partial<Record<string, Measure[]>> = {
  egg: ['pc'],
  bread: ['slice', 'pc'],
  fat: ['tbsp', 'tsp'],
  sweet: ['tbsp', 'tsp', 'scoop', 'pc'],
  sauce: ['tbsp', 'tsp'],
  nut: ['handful', 'tbsp', 'tsp', 'pc'],
  fruit: ['pc', 'cup', 'handful', 'slice'],
  dairy: ['scoop', 'slice', 'glass', 'cup', 'tbsp'],
}
/** Shown in pieces only when a piece is a thing you would count. */
const COUNTED = new Set(['potato', 'sweet-potato', 'sausage', 'bacon', 'chicken-breast', 'bun'])
const WORDS: Record<Measure | 'g', [string, string]> = {
  pc: ['piece', 'pieces'],
  tbsp: ['tbsp', 'tbsp'],
  tsp: ['tsp', 'tsp'],
  cup: ['cup', 'cups'],
  slice: ['slice', 'slices'],
  handful: ['handful', 'handfuls'],
  scoop: ['scoop', 'scoops'],
  glass: ['glass', 'glasses'],
  g: ['g', 'g'],
}

const half = (n: number) => Math.round(n * 2) / 2
export const nice = (n: number) => {
  const r = Math.round(n * 100) / 100
  const whole = Math.floor(r)
  const part = { 0.25: '¼', 0.5: '½', 0.75: '¾' }[Math.round((r - whole) * 100) / 100]
  return part ? `${whole || ''}${part}` : String(Math.round(r * 10) / 10)
}

export function amountOf(p: FoodPart): Amount {
  const ing = p.ingId ? INGREDIENT_BY_ID[p.ingId] : undefined
  if (ing) {
    const said = p.said?.match(/tbsp|tsp|cup|slice|handful|scoop|glass/)?.[0] as Measure | undefined
    const order = [
      ...(said ? [said] : []),
      ...(ORDER[ing.kind] ?? []),
      ...(COUNTED.has(ing.id) ? (['pc'] as const) : []),
    ]
    for (const unit of order) {
      const each = ing.g[unit]
      if (!each) continue
      const n = p.grams / each
      // Only when it comes out as something you would say: 1½ tbsp, not 1.37 tbsp.
      if (unit === said || (n >= 0.45 && n <= 12 && Math.abs(n - half(n)) < 0.07 * Math.max(1, n)))
        return { n: unit === said ? n : half(n), unit, each, step: unit === 'pc' ? 1 : 0.5 }
    }
  }
  return {
    n: Math.round(p.grams),
    unit: 'g',
    each: 1,
    step: p.grams < 30 ? 5 : p.grams < 200 ? 10 : 25,
  }
}

export const amountText = (a: Amount) =>
  a.unit === 'g'
    ? `${Math.round(a.n)} g`
    : a.unit === 'pc'
      ? nice(a.n)
      : `${nice(a.n)} ${WORDS[a.unit][a.n > 1 ? 1 : 0]}`

const LONG: Partial<Record<Measure | 'g', string>> = { tbsp: 'tablespoons', tsp: 'teaspoons' }

/** What the counter counts: "tablespoons", "50 g each". */
export const amountHint = (a: Amount) =>
  a.unit === 'g'
    ? 'grams'
    : a.unit === 'pc'
      ? `${Math.round(a.each)} g each`
      : (LONG[a.unit] ?? WORDS[a.unit][1])

/** "4 eggs, 1 tbsp butter, 40 g onion" */
export function describeParts(parts: FoodPart[]): string {
  return parts
    .filter((p) => p.grams > 0 && p.per100.kcal * p.grams > 50)
    .map((p) => {
      const a = amountOf(p)
      const name = p.name.toLowerCase().split(',')[0]
      if (a.unit === 'pc')
        return `${nice(a.n)} ${a.n > 1 && !/s$/.test(name) ? plural(name) : name}`
      return `${amountText(a)} ${name}`
    })
    .join(', ')
}
const plural = (s: string) =>
  /(o|ch|sh|x)$/.test(s) ? `${s}es` : /[^aeiou]y$/.test(s) ? `${s.slice(0, -1)}ies` : `${s}s`

/** The line under a dish's name. */
export function describeItem(item: MealItem): string {
  if (item.parts?.length) return describeParts(item.parts)
  const q =
    item.unit === 'pc'
      ? `${nice(item.qty)} ${item.qty > 1 ? 'pieces' : 'piece'}`
      : formatQty(item.qty, item.unit)
  const g = item.unitLabel?.match(/(\d+(?:\.\d+)?) ?(g|ml)/)
  return g ? `${q}, ${Math.round(Number(g[1]) * item.qty)} ${g[2]}` : q
}

/** The dish with one ingredient set to a new amount. Zero takes it out. */
export function setPart(item: MealItem, partId: string, grams: number): MealItem {
  const parts = (item.parts ?? [])
    .map((p) =>
      p.id === partId ? { ...p, grams: Math.round(grams * 10) / 10, said: undefined } : p,
    )
    .filter((p) => p.grams > 0)
  return withParts(item, parts)
}

/** Nothing about this dish is a guess any more. */
export const settled = (d: Dish) => !d.ask
