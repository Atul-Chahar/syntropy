/*
 * Photo or words in, dishes made of ingredients out.
 *
 * The model only does what a table cannot: name the food and judge how much of it there is.
 * Calories come from the ingredient table wherever it knows the ingredient, so the same egg has
 * the same calories every day. Dishes are handed over one by one while the answer is still being
 * written, so the first one is on screen long before the last.
 */
import {
  type AskOption,
  type CuisinePref,
  type Dish,
  type FoodPart,
  itemFromFood,
  type MealItem,
  type MealSlot,
  matchFood,
  matchIngredient,
  newId,
  partFrom,
  type Unit,
  withParts,
} from '@syntropy/nutrition'
import { type AiClient, AiError } from './client'
import { cuisineHint } from './gemini/meal'

export const ESTIMATE_SCHEMA = {
  type: 'object',
  properties: {
    food: { type: 'boolean', description: 'false when there is nothing to eat or drink' },
    title: { type: 'string', description: 'two to four words for the whole meal' },
    dishes: {
      type: 'array',
      maxItems: 12,
      items: {
        type: 'object',
        properties: {
          name: { type: 'string' },
          count: { type: 'number', description: 'pieces, bowls or cups eaten' },
          unit: {
            type: 'string',
            enum: ['pc', 'katori', 'cup', 'glass', 'plate', 'bowl', 'serving', 'tbsp', 'scoop'],
          },
          grams: { type: 'number', description: 'the whole portion as eaten' },
          sure: { type: 'number', description: '0 to 1' },
          parts: {
            type: 'array',
            maxItems: 10,
            items: {
              type: 'object',
              properties: {
                name: { type: 'string' },
                grams: { type: 'number' },
                kcal: { type: 'number' },
                p: { type: 'number' },
                c: { type: 'number' },
                f: { type: 'number' },
              },
              required: ['name', 'grams', 'kcal', 'p', 'c', 'f'],
            },
          },
          ask: {
            type: 'object',
            properties: {
              q: { type: 'string' },
              part: { type: 'string' },
              options: {
                type: 'array',
                maxItems: 4,
                items: {
                  type: 'object',
                  properties: { label: { type: 'string' }, grams: { type: 'number' } },
                  required: ['label', 'grams'],
                },
              },
            },
            required: ['q', 'part', 'options'],
          },
        },
        required: ['name', 'count', 'unit', 'grams', 'sure', 'parts'],
      },
    },
  },
  required: ['food', 'title', 'dishes'],
} as const

/** For photos: also where each dish is, so that its name can be put on the picture. */
const { name: NAME, ...REST } = ESTIMATE_SCHEMA.properties.dishes.items.properties
const SEEN_SCHEMA = {
  ...ESTIMATE_SCHEMA,
  properties: {
    ...ESTIMATE_SCHEMA.properties,
    dishes: {
      ...ESTIMATE_SCHEMA.properties.dishes,
      items: {
        ...ESTIMATE_SCHEMA.properties.dishes.items,
        properties: {
          name: NAME,
          at: {
            type: 'array',
            minItems: 2,
            maxItems: 2,
            items: { type: 'number' },
            description: 'middle of the dish in the photo as [y, x], each 0 to 1000',
          },
          ...REST,
        },
        required: [...ESTIMATE_SCHEMA.properties.dishes.items.required, 'at'],
      },
    },
  },
}

/** A dish, and for photos where it is: 0..1 from the left and from the top. */
export type SeenDish = Dish & { at?: [number, number] }

export const ESTIMATE_SYSTEM = `You weigh food by eye for a nutrition app. You know Indian home cooking and food from everywhere else.
For every dish or drink give its ingredients with grams as eaten (cooked weight, not raw), and calories and protein (p), carbs (c), fat (f) for those grams.
- Always list the cooking fat (oil, ghee, butter, cream) as its own ingredient with a realistic amount. It is the part people forget.
- Use plain ingredient names: "egg", "cooked rice", "paneer", "oil", "onion". Leave out water, salt and spices.
- If the person says an amount, use exactly that amount. 1 egg = 50 g, 1 tsp oil = 4.5 g, 1 tbsp oil = 13.5 g, 1 tbsp butter = 14 g, 1 medium roti = 35 to 40 g, 1 katori = 150 g, 1 glass = 250 ml.
- In a photo, count pieces, and judge size against the plate (about 27 cm), a katori (about 10 cm across), cutlery and hands. Look at depth, not only area.
- A food eaten as it is (an apple, a boiled egg, milk) has one ingredient.
- count and unit are what the person would say: 2 pc, 1 katori, 1 glass.
- Name dishes the way someone from that cuisine would. Never invent food you cannot see or were not told about.
- "ask": only when one unknown amount could change the dish by more than 80 kcal. Ask about that one ingredient in under 8 words, with 3 or 4 amounts to pick from. Leave it out otherwise.
- Put the dish you are most sure of first.`

type RawPart = { name?: string; grams?: number; kcal?: number; p?: number; c?: number; f?: number }
type RawDish = {
  name?: string
  at?: number[]
  count?: number
  unit?: string
  grams?: number
  sure?: number
  parts?: RawPart[]
  ask?: { q?: string; part?: string; options?: { label?: string; grams?: number }[] }
}

const UNITS: Unit[] = ['pc', 'katori', 'cup', 'glass', 'plate', 'bowl', 'serving', 'tbsp', 'scoop']
const ok = (n: unknown, lo: number, hi: number): n is number =>
  typeof n === 'number' && Number.isFinite(n) && n >= lo && n <= hi
const capital = (s: string) => s.trim().replace(/^./, (c) => c.toUpperCase())

/** One ingredient, from the table when it is the same kind of thing the model meant. */
function toPart(raw: RawPart): FoodPart | null {
  if (!raw.name?.trim() || !ok(raw.grams, 0, 3000)) return null
  const ing = matchIngredient(raw.name)
  const kcal = ok(raw.kcal, 0, 5000) && raw.grams > 0 ? (raw.kcal / raw.grams) * 100 : null
  if (ing) {
    // "Rice" can be cooked or raw. When the two disagree widely, the model knew which it saw.
    const near = kcal === null || Math.abs(kcal - ing.per.kcal) < 30 + ing.per.kcal * 0.6
    if (near) return partFrom(ing, raw.grams)
  }
  if (kcal === null || kcal > 905) return null
  const per = (v: unknown) => (ok(v, 0, 1000) ? Math.min(100, (v / raw.grams!) * 100) : 0)
  return {
    id: newId('pt'),
    name: capital(raw.name),
    grams: Math.round(raw.grams * 10) / 10,
    per100: { kcal, protein: per(raw.p), carbs: per(raw.c), fat: per(raw.f) },
  }
}

export function toDish(raw: RawDish, source: MealItem['source']): Dish | null {
  const name = raw.name?.trim()
  if (!name) return null
  const sure = ok(raw.sure, 0, 1) ? raw.sure : 0.6
  const parts = (raw.parts ?? []).map(toPart).filter((p): p is FoodPart => !!p)
  const match = matchFood(name, 0.85)
  const grams = ok(raw.grams, 1, 4000) ? raw.grams : parts.reduce((a, p) => a + p.grams, 0)

  // Something whole that the food table knows: "2 rotis", "a banana".
  if (match && parts.length < 2 && grams > 0) {
    const f = match.food
    const counted = raw.unit === f.unit && ok(raw.count, 0.1, 30)
    const qty = counted ? raw.count! : grams / f.gramsPerUnit
    const step = Math.max(f.step, 0.05)
    return {
      item: itemFromFood(f, Math.max(step, Math.round(qty / step) * step), source, {
        confidence: sure,
      }),
    }
  }
  if (!parts.length) return null

  const count = ok(raw.count, 0.1, 30) ? raw.count : 1
  const item = withParts(
    {
      id: newId('it'),
      name: capital(name),
      qty: count,
      unit: (UNITS.includes(raw.unit as Unit) ? raw.unit : 'serving') as Unit,
      per: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      confidence: sure,
      source,
      addedLater: false,
      baseQty: count,
    },
    parts,
  )
  if (item.per.kcal * item.qty > 4000) return null
  const a = raw.ask
  const options: AskOption[] = (a?.options ?? []).flatMap((o) =>
    o.label?.trim() && ok(o.grams, 0, 1000) && a?.part
      ? [{ label: o.label.trim(), part: { name: a.part, grams: o.grams } }]
      : [],
  )
  return a?.q && options.length > 1 ? { item, ask: { q: a.q.trim(), options } } : { item }
}

/**
 * Reads dishes out of JSON that is still being written. Gives every finished dish, plus the name
 * of the one being written now.
 */
export function readPartial(text: string): { title?: string; dishes: RawDish[]; next?: string } {
  const title = text.match(/"title"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1]
  const at = text.search(/"dishes"\s*:\s*\[/)
  const dishes: RawDish[] = []
  if (at < 0) return { title, dishes }
  let depth = 0
  let from = -1
  let quoted = false
  for (let i = text.indexOf('[', at) + 1; i < text.length; i++) {
    const ch = text[i]
    if (quoted) {
      if (ch === '\\') i++
      else if (ch === '"') quoted = false
    } else if (ch === '"') quoted = true
    else if (ch === '{') {
      if (depth++ === 0) from = i
    } else if (ch === '}') {
      if (--depth === 0) {
        try {
          dishes.push(JSON.parse(text.slice(from, i + 1)))
        } catch {}
        from = -1
      }
    } else if (ch === ']' && depth === 0) break
  }
  const next =
    from >= 0 ? text.slice(from).match(/"name"\s*:\s*"((?:[^"\\]|\\.)*)"/)?.[1] : undefined
  return { title, dishes, next }
}

export interface EstimateInput {
  model: string
  text?: string
  image?: { data: string; mime: string }
  slot?: MealSlot
  cuisine?: CuisinePref
  /** Called each time another dish is ready. `next` is the one being worked out now. */
  onProgress?: (p: { title?: string; dishes: SeenDish[]; next?: string }) => void
  signal?: AbortSignal
  timeoutMs?: number
}
export interface Estimate {
  title: string
  dishes: SeenDish[]
  ms: number
}

export async function estimateFood(ai: AiClient, input: EstimateInput): Promise<Estimate> {
  const words = input.text?.trim().slice(0, 800)
  if (!words && !input.image?.data.trim()) throw new AiError('bad-output', 'nothing to look at')
  const t0 = Date.now()
  const source: MealItem['source'] = input.image ? 'photo' : 'text'
  const ctrl = new AbortController()
  const stop = () => ctrl.abort()
  input.signal?.addEventListener('abort', stop, { once: true })
  // Counts from the last word received, so a long meal is not cut off while it is arriving.
  const limit = input.timeoutMs ?? 30000
  let late = false
  const expire = () => {
    late = true
    ctrl.abort()
  }
  let timer = setTimeout(expire, limit)

  const ready: SeenDish[] = []
  let seen = 0
  let out = ''
  let title: string | undefined
  let last = ''
  const update = () => {
    const now = readPartial(out)
    title = now.title ?? title
    for (; seen < now.dishes.length; seen++) {
      const raw = now.dishes[seen]
      const d = toDish(raw, source)
      const [y, x] = raw.at ?? []
      if (d) ready.push(ok(x, 0, 1000) && ok(y, 0, 1000) ? { ...d, at: [x / 1000, y / 1000] } : d)
    }
    const key = `${ready.length}|${now.next ?? ''}|${title ?? ''}`
    if (key !== last) input.onProgress?.({ title, dishes: [...ready], next: now.next })
    last = key
  }
  try {
    const stream = ai.stream(
      {
        model: input.model,
        system: ESTIMATE_SYSTEM,
        schema: input.image ? SEEN_SCHEMA : ESTIMATE_SCHEMA,
        temperature: 0.2,
        thinkingLevel: 'low',
        imageDetail: 'medium',
        contents: [
          {
            role: 'user',
            parts: [
              ...(input.image
                ? [{ inline_data: { mime_type: input.image.mime, data: input.image.data } }]
                : []),
              {
                text: [
                  input.slot && input.slot !== 'extra' ? `This is my ${input.slot}.` : '',
                  cuisineHint(input.cuisine),
                  words
                    ? input.image
                      ? `About this photo, I say: "${words}". What I say wins over what you see.`
                      : `I ate: ${words}`
                    : 'What is on the plate, and how much of it?',
                ]
                  .filter(Boolean)
                  .join(' '),
              },
            ],
          },
        ],
      },
      ctrl.signal,
    )
    for await (const chunk of stream) {
      clearTimeout(timer)
      timer = setTimeout(expire, limit)
      out += chunk
      update()
    }
  } finally {
    clearTimeout(timer)
    input.signal?.removeEventListener('abort', stop)
  }
  if (late && !ready.length) throw new AiError('timeout', 'timed out')
  if (!ready.length) throw new AiError('blocked', 'no food found')
  return { title: title?.trim() || ready[0].item.name, dishes: ready, ms: Date.now() - t0 }
}
