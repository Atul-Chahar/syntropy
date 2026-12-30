/*
 * A week of meals. The model picks a few meals per slot and says which day gets which, the way
 * people really cook; the ingredient table supplies the calories, and the portions are then fitted
 * to each day's target on the phone.
 */
import {
  type CuisinePref,
  type Dish,
  fitDay,
  INGREDIENT_BY_ID,
  type MainSlot,
  mealTotals,
  type PlannedDay,
} from '@syntropy/nutrition'
import { type AiClient, AiError } from './client'
import { ESTIMATE_SCHEMA, toDish } from './estimate'
import { cuisineHint } from './gemini/meal'

const SLOTS: MainSlot[] = ['breakfast', 'lunch', 'snack', 'dinner']
const { ask: _ask, sure: _sure, ...DISH } = ESTIMATE_SCHEMA.properties.dishes.items.properties

export const MEALPLAN_SCHEMA = {
  type: 'object',
  properties: {
    note: { type: 'string', description: 'one friendly sentence about this week, under 25 words' },
    meals: {
      type: 'array',
      maxItems: 18,
      items: {
        type: 'object',
        properties: {
          id: { type: 'string', description: 'short and unique, such as b1, l2, s1, d3' },
          name: { type: 'string', description: 'what someone would call it, under 6 words' },
          dishes: {
            type: 'array',
            maxItems: 5,
            items: {
              type: 'object',
              properties: DISH,
              required: ['name', 'count', 'unit', 'grams', 'parts'],
            },
          },
        },
        required: ['id', 'name', 'dishes'],
      },
    },
    week: {
      type: 'array',
      minItems: 7,
      maxItems: 7,
      items: {
        type: 'object',
        properties: Object.fromEntries(SLOTS.map((s) => [s, { type: 'string' }])),
        required: SLOTS,
      },
    },
  },
  required: ['note', 'meals', 'week'],
} as const

const SYSTEM = `You plan a week of meals for one person who cooks at home, in a nutrition app.
- meals: 2 or 3 breakfasts, 3 or 4 lunches, 2 or 3 snacks and 3 or 4 dinners. week: seven days in the order given, each naming one meal id per slot. Repeat meals; nobody cooks 28 different ones.
- For every dish list the ingredients with grams as eaten (cooked weight), with kcal, protein (p), carbs (c) and fat (f) for those grams. Always include the cooking fat. Leave out water, salt and spices.
- Use plain ingredient names: "egg", "cooked rice", "paneer", "oil". 1 medium roti = 35 to 40 g, 1 katori = 150 g, 1 tbsp oil = 13.5 g.
- Each day should land near the calorie target and reach the protein target. Spread protein over the meals.
- Obey the diet strictly: veg = no egg, meat or fish; egg = eggs but no meat or fish; vegan = nothing from animals; jain = veg without onion, garlic, potato or other roots. Never use a food they avoid.
- Normal shop ingredients, normal portions, under 40 minutes of cooking. Do what they wish for when it fits these rules.
- When they already have a plan, change only what they ask for and keep the rest the same.`

export interface MealPlanInput {
  model: string
  /** The dates to plan, first to last, with the target for each. */
  days: { date: string; weekday: string; kcal: number; protein: number }[]
  wish?: string
  /** The plan as it is now, when they are changing it. */
  now?: PlannedDay[]
  diet?: string
  avoid?: string[]
  cuisine?: CuisinePref
}

type Raw = {
  note?: string
  meals?: { id?: string; name?: string; dishes?: Parameters<typeof toDish>[0][] }[]
  week?: Partial<Record<MainSlot, string>>[]
}

const MEAT = /\b(chicken|mutton|lamb|beef|pork|bacon|ham|fish|tuna|salmon|prawns?|shrimp|keema)\b/i
const DAIRY = /\b(milk|paneer|curd|dahi|yogh?urt|cheese|butter|ghee|cream|whey|honey|lassi)\b/i
const PLANT = /\b(soya?|almond|oat|coconut|peanut|vegan|tofu|cashew|plant)\b/i
const ROOTS = /\b(onion|garlic|potato(es)?|carrot|radish|beetroot|ginger|aloo)\b/i

/** Whether a dish holds something this person does not eat. The model is not trusted with this. */
export function breaksDiet(d: Dish, diet = 'nonveg', avoid: string[] = []): boolean {
  const names = [d.item.name, ...(d.item.parts ?? []).map((p) => p.name)]
  const kinds = (d.item.parts ?? []).map((p) => (p.ingId ? INGREDIENT_BY_ID[p.ingId]?.kind : ''))
  const says = (r: RegExp) => names.some((n) => r.test(n))
  if (avoid.some((a) => a.trim() && names.some((n) => n.toLowerCase().includes(a.toLowerCase()))))
    return true
  if (diet === 'nonveg') return false
  if (kinds.includes('meat') || kinds.includes('fish') || says(MEAT)) return true
  if (diet === 'egg') return false
  if (kinds.includes('egg') || names.some((n) => /\begg(s|\b)(?!plant|less)/i.test(n))) return true
  if (diet === 'vegan') return names.some((n) => DAIRY.test(n) && !PLANT.test(n))
  return diet === 'jain' && says(ROOTS)
}

export async function planMeals(
  ai: AiClient,
  input: MealPlanInput,
): Promise<{ note: string; days: PlannedDay[] }> {
  const now = input.now?.map(
    (d) => `${d.date}: ${d.meals.map((m) => `${m.slot} ${m.title}`).join('; ')}`,
  )
  const raw = await ai.generateJSON<Raw>({
    model: input.model,
    system: SYSTEM,
    schema: MEALPLAN_SCHEMA,
    temperature: 0.6,
    thinkingLevel: 'low',
    maxOutputTokens: 16000,
    timeoutMs: 90000,
    contents: [
      {
        role: 'user',
        parts: [
          {
            text: [
              `Days: ${input.days.map((d) => `${d.weekday} ${d.kcal} kcal, ${d.protein} g protein`).join('; ')}.`,
              `Diet: ${input.diet ?? 'nonveg'}.`,
              input.avoid?.length ? `Never use: ${input.avoid.join(', ')}.` : '',
              cuisineHint(input.cuisine),
              now?.length ? `My plan now:\n${now.join('\n')}` : '',
              input.wish ? `I want: ${input.wish.slice(0, 500)}` : '',
            ]
              .filter(Boolean)
              .join('\n'),
          },
        ],
      },
    ],
  })
  const book = new Map<string, { name: string; dishes: Dish[] }>()
  for (const m of raw.meals ?? []) {
    const dishes = (m.dishes ?? []).flatMap((d) => toDish(d, 'text') ?? [])
    if (!m.id || !m.name || !dishes.length) continue
    if (dishes.some((d) => breaksDiet(d, input.diet, input.avoid))) continue
    book.set(m.id, { name: m.name, dishes })
  }
  const inSlot = (s: MainSlot) =>
    (raw.week ?? []).flatMap((d) => (d[s] && book.has(d[s]) ? [d[s]] : []))
  const days = input.days.map((day, i) => {
    const meals = SLOTS.flatMap((slot) => {
      // A meal that had to be dropped is replaced by another one planned for the same slot.
      const spare = inSlot(slot)
      const want = raw.week?.[i]?.[slot]
      const m = book.get(want && book.has(want) ? want : (spare[i % (spare.length || 1)] ?? ''))
      return m ? [{ slot, title: m.name, items: m.dishes.map((d) => d.item) }] : []
    })
    return fitDay({ date: day.date, meals }, day.kcal)
  })
  if (days.some((d) => d.meals.length < 3 || d.meals.some((m) => mealTotals(m).kcal < 10)))
    throw new AiError('bad-output', 'the plan had gaps')
  return { note: raw.note?.trim() ?? '', days }
}
