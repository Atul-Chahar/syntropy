import { FOODS, type Food, type Unit } from './foods'
import {
  INGREDIENT_BY_ID,
  INGREDIENT_NAMES,
  type Ingredient,
  type Measure,
  matchIngredient,
  nameKey,
} from './ingredients'
import { type ItemSource, itemFromFood, type MealItem, newId } from './meals'
import { type FoodPart, fatMissing, partFrom, withParts } from './parts'

/*
 * Reads a spoken or typed description of food without any AI:
 *
 *   "omelette with 4 eggs cooked in butter, about 1 tablespoon, with salt, and a smoothie"
 *
 * becomes an omelette made of 200 g egg and 14 g butter, and a smoothie with a question attached.
 * It runs on every word while the person is still talking, costs nothing and works offline. When
 * it cannot account for every word it says so, and the AI takes over.
 */

export interface Ask {
  q: string
  options: AskOption[]
}
export interface AskOption {
  label: string
  /** Replaces the dish when chosen, and is read by the same parser. */
  text?: string
  /** Or sets how much of one ingredient is in the dish. */
  part?: { name: string; grams: number }
}
export interface Dish {
  item: MealItem
  ask?: Ask
}
export interface Reading {
  dishes: Dish[]
  /** Words that were not understood. */
  missed: string[]
  /** True when every word was understood, so no AI is needed. */
  sure: boolean
}

const WORDS: Record<string, number> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
  eleven: 11,
  twelve: 12,
  fifteen: 15,
  twenty: 20,
  thirty: 30,
  forty: 40,
  fifty: 50,
  hundred: 100,
  ek: 1,
  teen: 3,
  char: 4,
  paanch: 5,
}

type Amount = Measure | 'g' | 'katori' | 'bowl' | 'plate' | 'can' | 'serving'
const MEASURE: Record<string, [Amount, number]> = {
  tablespoon: ['tbsp', 1],
  tbsp: ['tbsp', 1],
  tbs: ['tbsp', 1],
  spoon: ['tbsp', 1],
  spoonful: ['tbsp', 1],
  chamach: ['tbsp', 1],
  teaspoon: ['tsp', 1],
  tsp: ['tsp', 1],
  cup: ['cup', 1],
  mug: ['cup', 1.2],
  glass: ['glass', 1],
  bowl: ['bowl', 1],
  katori: ['katori', 1],
  plate: ['plate', 1],
  slice: ['slice', 1],
  piece: ['pc', 1],
  pc: ['pc', 1],
  pcs: ['pc', 1],
  handful: ['handful', 1],
  scoop: ['scoop', 1],
  serving: ['serving', 1],
  portion: ['serving', 1],
  can: ['can', 1],
  tin: ['can', 1],
  bottle: ['can', 1.5],
  gram: ['g', 1],
  gramme: ['g', 1],
  gm: ['g', 1],
  gms: ['g', 1],
  g: ['g', 1],
  grams: ['g', 1],
  kg: ['g', 1000],
  kilo: ['g', 1000],
  ml: ['g', 1],
  millilitre: ['g', 1],
  milliliter: ['g', 1],
  litre: ['g', 1000],
  liter: ['g', 1000],
  ounce: ['g', 28.35],
  oz: ['g', 28.35],
}
const SIZE: Record<string, number> = {
  small: 0.75,
  medium: 1,
  regular: 1,
  large: 1.3,
  big: 1.3,
  huge: 1.6,
  extra: 1,
}
const STYLE = new Set(
  'chopped sliced diced grated fresh plain melted organic boneless skinless lean homemade ripe frozen whole raw salted unsalted hot cold warm iced nice tasty'.split(
    ' ',
  ),
)
const JOIN = new Set(
  'with in using made containing topped mixed cooked fried tossed stuffed filled and of on plus from'.split(
    ' ',
  ),
)
const NEW = new Set('then also after later separately besides'.split(' '))
const NOISE = new Set(
  `i ate eat eaten had have having just my me the a an some about around roughly approximately approx maybe like
  was were is it its that this for to today yesterday morning evening night lunch dinner breakfast snack brunch
  so um uh er hmm okay ok well kind sort bit little really very pretty much more extra another by at am pm
  meal food drank drink drinking eating got took taken there which contained inside each per total whatever know
  dont do not sure think guess probably only and with in of on or as well too bread's side please log add track
  few minutes ago work home from restaurant`.split(/\s+/),
)

/** Dishes that are the sum of what goes in them. `main` is assumed when nobody says how much. */
interface Recipe {
  name: string
  unit: Unit
  main?: { any: string[]; add: string; grams: number; ask?: Ask }
  /** Extra things that are always there. */
  base?: [string, number][]
  /** Use the recipe only when something of this kind was said to be in it. */
  needs?: string
  ask?: Ask
}
const opt = (label: string, text: string) => ({ label, text })
const eggs = (dish: string): Ask => ({
  q: 'How many eggs?',
  options: [1, 2, 3, 4].map((n) => opt(String(n), `${dish} with ${n} eggs`)),
})
const RECIPES: Record<string, Recipe> = {}
const recipe = (names: string[], r: Omit<Recipe, 'name'> & { name?: string }) => {
  for (const n of names)
    RECIPES[nameKey(n)] = { name: r.name ?? n.replace(/^./, (c) => c.toUpperCase()), ...r }
}
recipe(['omelette', 'omelet', 'masala omelette', 'cheese omelette', 'amlet'], {
  name: 'Omelette',
  unit: 'pc',
  main: { any: ['egg', 'egg-white'], add: 'egg', grams: 100, ask: eggs('omelette') },
})
recipe(['scrambled eggs', 'scrambled egg', 'egg bhurji', 'anda bhurji'], {
  name: 'Scrambled eggs',
  unit: 'serving',
  main: { any: ['egg', 'egg-white'], add: 'egg', grams: 100, ask: eggs('scrambled eggs') },
})
recipe(['smoothie', 'fruit smoothie', 'smoothie bowl'], {
  name: 'Smoothie',
  unit: 'glass',
  ask: {
    q: 'What went in the smoothie?',
    options: [
      opt('Banana and milk', 'smoothie with 1 banana and 250 ml milk'),
      opt('Berries and curd', 'smoothie with 100 g berries, 150 g curd and 1 teaspoon honey'),
      opt('Banana, oats, whey', 'smoothie with 1 banana, 30 g oats, 1 scoop whey and 250 ml milk'),
      opt('Mango and milk', 'smoothie with 150 g mango, 200 ml milk and 1 teaspoon sugar'),
    ],
  },
})
recipe(['shake', 'milkshake', 'protein shake', 'banana shake', 'mango shake'], {
  name: 'Shake',
  unit: 'glass',
  ask: {
    q: 'What was in the shake?',
    options: [
      opt('Whey and water', 'shake with 1 scoop whey and water'),
      opt('Whey and milk', 'shake with 1 scoop whey and 250 ml milk'),
      opt('Banana and milk', 'shake with 1 banana, 250 ml milk and 1 teaspoon sugar'),
      opt('With ice cream', 'shake with 250 ml milk, 1 scoop ice cream and 1 tablespoon sugar'),
    ],
  },
})
recipe(['salad'], {
  unit: 'bowl',
  ask: {
    q: 'What was in the salad?',
    options: [
      opt('Just vegetables', 'salad with 150 g mixed vegetables'),
      opt('With oil dressing', 'salad with 150 g mixed vegetables and 1 tablespoon olive oil'),
      opt(
        'With chicken',
        'salad with 120 g mixed vegetables, 120 g chicken and 1 tablespoon olive oil',
      ),
      opt('With paneer', 'salad with 120 g mixed vegetables, 80 g paneer and 1 teaspoon olive oil'),
    ],
  },
})
recipe(['sandwich', 'toastie'], {
  name: 'Sandwich',
  unit: 'pc',
  main: { any: ['bread', 'brown-bread', 'bun', 'tortilla'], add: 'bread', grams: 56 },
  ask: {
    q: 'What was in the sandwich?',
    options: [
      opt(
        'Vegetables, butter',
        'sandwich with 2 slices bread, 60 g vegetables and 1 teaspoon butter',
      ),
      opt('Cheese', 'sandwich with 2 slices bread, 2 slices cheese and 1 teaspoon butter'),
      opt('Chicken, mayo', 'sandwich with 2 slices bread, 80 g chicken and 1 tablespoon mayo'),
      opt('Egg', 'sandwich with 2 slices bread, 2 eggs and 1 teaspoon butter'),
    ],
  },
})
recipe(['oatmeal', 'porridge', 'overnight oats', 'bowl of oats'], {
  name: 'Oats',
  unit: 'bowl',
  main: { any: ['oats'], add: 'oats', grams: 40 },
})
recipe(['pancake', 'pancakes', 'protein pancakes'], {
  name: 'Pancakes',
  unit: 'serving',
  main: { any: ['flour', 'oats', 'egg'], add: 'flour', grams: 60 },
})
recipe(['stir fry', 'bowl', 'buddha bowl', 'burrito bowl', 'rice bowl', 'wrap', 'pasta dish'], {
  unit: 'bowl',
})
recipe(['coffee', 'black coffee'], {
  name: 'Coffee',
  unit: 'cup',
  base: [['black-coffee', 100]],
  needs: 'dairy',
})
recipe(['tea'], { unit: 'cup', base: [['water', 100]], needs: 'dairy' })
recipe(['cold coffee', 'iced coffee', 'frappe'], {
  name: 'Cold coffee',
  unit: 'glass',
  main: {
    any: ['milk', 'toned-milk', 'skim-milk', 'oat-milk', 'almond-milk', 'soy-milk'],
    add: 'milk',
    grams: 200,
  },
  base: [['sugar', 10]],
})
recipe(['juice', 'fruit juice'], {
  name: 'Juice',
  unit: 'glass',
  ask: {
    q: 'Which juice?',
    options: [
      opt('Orange', '1 glass orange juice'),
      opt('Apple', '1 glass apple juice'),
      opt('Sugarcane', '1 glass sugarcane juice'),
      opt('Mixed fruit', '1 glass juice with 150 g mixed berries and 1 tablespoon sugar'),
    ],
  },
})
recipe(['curry', 'sabzi', 'sabji', 'subzi'], {
  name: 'Sabzi',
  unit: 'katori',
  ask: {
    q: 'Which one was it?',
    options: [
      opt('Mixed vegetables', '1 katori mix veg'),
      opt('Potato', '1 katori aloo sabzi'),
      opt('Paneer', '1 katori matar paneer'),
      opt('Chicken', '1 katori chicken curry'),
    ],
  },
})
/** Table foods that take only spreads and sweeteners on top; anything else is its own dish. */
const TOPPING = new Set(['fat', 'sweet', 'sauce', 'nut', 'free'])
const TAKES_ALL =
  /omelette|sandwich|salad|smoothie|shake|bowl|oat|pasta|spaghetti|noodle|fried rice|poha|upma|pancake|wrap|burger|toast|muesli|cornflake|coffee|chai|latte|yogurt|dahi/i

type Lex = { food?: Food; ing?: Ingredient; rec?: string }
const LEX = new Map<string, Lex>()
for (const [k, ing] of INGREDIENT_NAMES) LEX.set(k, { ing })
for (const f of FOODS)
  for (const n of [f.name, ...(f.aliases ?? [])]) {
    const k = nameKey(n.replace(/\(.*?\)/g, ''))
    // "1 scoop whey" would swallow the amount.
    if (!k || MEASURE[k.split(' ')[0]] || /^\d/.test(k)) continue
    const at = LEX.get(k)
    if (!at) LEX.set(k, { food: f })
    else if (!at.food) at.food = f
  }
for (const [name, id] of Object.entries({
  paratha: 'paratha',
  dosa: 'dosa',
  pizza: 'pizza-cheese',
  momo: 'momos',
  dumpling: 'momos',
  shawarma: 'chicken-shawarma',
  egg: 'boiled-egg',
  coffee: 'coffee',
  tea: 'chai',
})) {
  const food = FOODS.find((f) => f.id === id)
  if (food) LEX.set(nameKey(name), { ...LEX.get(nameKey(name)), food })
}
for (const k of Object.keys(RECIPES)) LEX.set(k, { ...LEX.get(k), rec: k })
const MAX = Math.max(...[...LEX.keys()].map((k) => k.split(' ').length))

type Tok =
  | { t: 'num'; n: number; weak?: boolean }
  | { t: 'measure'; m: Amount; k: number }
  | { t: 'size'; k: number }
  | { t: 'name'; key: string; lex: Lex }
  | { t: 'join'; w: string }
  | { t: 'new' }
  | { t: 'sep' }
  | { t: 'miss'; w: string }

function tokenise(text: string): Tok[] {
  const s = text
    .toLowerCase()
    .replace(/½/g, ' 0.5 ')
    .replace(/¼/g, ' 0.25 ')
    .replace(/¾/g, ' 0.75 ')
    .replace(/(\d+)\s*\/\s*(\d+)/g, (_m, a, b) => String(Number(a) / Number(b)))
    .replace(/\b(\w+) and a half\b/g, (m, w) =>
      WORDS[w] || Number(w) ? String((WORDS[w] ?? Number(w)) + 0.5) : m,
    )
    .replace(/\bhalf an?\b|\ba half\b|\bhalf\b|\baadha\b/g, ' 0.5 ')
    .replace(/\bquarter of an?\b|\ba quarter\b/g, ' 0.25 ')
    .replace(/\b(a )?couple( of)?\b/g, ' 2 ')
    .replace(/\ba dozen\b/g, ' 12 ')
    .replace(/(\d)\s*(g|gm|gms|ml|kg|tbsp|tsp|oz|pcs?)\b/g, '$1 $2 ')
    .replace(/(\d),(\d{3})/g, '$1$2')
    .replace(/(\D)\.(\s|$)/g, '$1 . ')
    .replace(/[;:\n!?]/g, ' . ')
    .replace(/,/g, ' , ')
    .replace(/[^a-z0-9., ñèé]+/g, ' ')
  const w = s.split(/\s+/).filter(Boolean)
  const out: Tok[] = []
  for (let i = 0; i < w.length; i++) {
    if (w[i] === ',') {
      out.push({ t: 'sep' })
      continue
    }
    if (w[i] === '.') {
      out.push({ t: 'new' })
      continue
    }
    // The longest name that starts here.
    let hit = 0
    for (let n = Math.min(MAX, w.length - i); n > 0; n--) {
      const key = nameKey(w.slice(i, i + n).join(' '))
      const lex = LEX.get(key)
      if (lex) {
        out.push({ t: 'name', key, lex })
        hit = n
        break
      }
    }
    if (hit) {
      i += hit - 1
      continue
    }
    const one = nameKey(w[i])
    if (/^\d+(\.\d+)?$/.test(w[i])) out.push({ t: 'num', n: Number(w[i]) })
    else if (WORDS[w[i]]) out.push({ t: 'num', n: WORDS[w[i]] })
    else if (w[i] === 'a' || w[i] === 'an' || w[i] === 'another')
      out.push({ t: 'num', n: 1, weak: true })
    else if (MEASURE[w[i]] ?? MEASURE[one]) {
      const [m, k] = MEASURE[w[i]] ?? MEASURE[one]
      out.push({ t: 'measure', m, k })
    } else if (SIZE[w[i]]) out.push({ t: 'size', k: SIZE[w[i]] })
    else if (NEW.has(w[i])) out.push({ t: 'new' })
    else if (JOIN.has(w[i])) out.push({ t: 'join', w: w[i] })
    else if (STYLE.has(w[i]) || NOISE.has(w[i]) || w[i].length < 2) continue
    else out.push({ t: 'miss', w: w[i] })
  }
  return out
}

interface Mention {
  lex: Lex
  key: string
  n?: number
  weak?: boolean
  m?: Amount
  k: number
  size: number
  /** Comes after "with", "in" or "of", or continues such a list. */
  joined: boolean
  /** A pause or "then" stands before it. */
  fresh: boolean
}

function mentions(toks: Tok[]): Mention[] {
  const out: Mention[] = []
  type Qty = { n?: number; weak?: boolean; m?: Amount; k: number; size: number }
  let qty = null as Qty | null
  let joined = false
  let fresh = false
  // "butter, about 1 tablespoon": an amount with nothing after it belongs to what came before.
  const giveBack = () => {
    const last = out.at(-1)
    if (qty && (!qty.weak || qty.m) && last && (last.n == null || last.weak)) {
      last.n = qty.n ?? 1
      last.weak = false
      last.m = qty.m
      last.k = qty.k
    }
    qty = null
  }
  for (const t of toks) {
    if (t.t === 'num') {
      if (qty?.n != null && !qty.weak && !qty.m && t.n < 1) qty.n += t.n
      else if (qty?.n === 1 && qty.weak) qty = { ...qty, n: t.n, weak: t.weak }
      else {
        if (qty) giveBack()
        qty = { n: t.n, weak: t.weak, k: 1, size: 1 }
      }
    } else if (t.t === 'measure') {
      const q: Qty = qty ?? { n: 1, k: 1, size: 1 }
      qty = { ...q, m: t.m, k: q.m ? q.k : t.k }
    } else if (t.t === 'size') qty = { ...(qty ?? { k: 1 }), size: t.k }
    else if (t.t === 'name') {
      out.push({ lex: t.lex, key: t.key, k: 1, size: 1, joined, fresh, ...qty })
      qty = null
      joined = false
      fresh = false
    } else if (t.t === 'sep') giveBack()
    else if (t.t === 'new') {
      giveBack()
      fresh = true
      joined = false
    } else if (t.t === 'join') {
      // "1 tablespoon of butter" keeps the amount for what follows.
      if (t.w !== 'of') {
        giveBack()
        if (t.w !== 'and' && t.w !== 'plus') joined = true
      }
    }
  }
  giveBack()
  return out
}

function gramsOf(ing: Ingredient, m: Mention): number {
  const n = (m.n ?? 0) * m.size
  if (!m.n || (m.weak && !m.m && !ing.g.pc && !ing.g.slice)) return ing.usual * m.size
  const u = m.m
  if (u === 'g') return m.n * m.k
  if (u === 'katori' || u === 'bowl') return n * m.k * (ing.g.cup ? ing.g.cup * 0.65 : 150)
  if (u === 'plate') return n * 250
  if (u === 'can') return n * m.k * (ing.kind === 'fish' ? 120 : 240)
  if (u === 'serving') return n * ing.usual
  if (u) return n * m.k * (ing.g[u] ?? DEFAULT_G[u])
  // A bare number counts pieces, or slices, or spoons for things that have neither.
  return n * (ing.g.pc ?? ing.g.slice ?? ing.g.scoop ?? ing.g.tbsp ?? ing.usual)
}
const DEFAULT_G: Record<Measure, number> = {
  pc: 50,
  tbsp: 15,
  tsp: 5,
  cup: 150,
  slice: 25,
  handful: 30,
  scoop: 30,
  glass: 250,
}
const sayQty = (m: Mention) =>
  m.n && (!m.weak || m.m) ? `${m.n}${m.m && m.m !== 'pc' ? ` ${m.m}` : ''}` : undefined

function foodQty(f: Food, m: Mention): number {
  const n = (m.n ?? 1) * m.size
  if (m.m === 'g') return Math.round(((m.n ?? 1) * m.k * 100) / f.gramsPerUnit) / 100
  // Two bowls of something counted in katoris are bigger than two katoris.
  if (m.m === 'bowl' && f.unit === 'katori') return n * 1.5
  if (m.m === 'cup' && f.unit === 'katori') return n
  if (m.m === 'plate' && f.unit === 'katori') return n * 2
  if (m.m === 'tbsp' && f.unit !== 'tbsp') return Math.round((n * 15 * 100) / f.gramsPerUnit) / 100
  if (m.m === 'tsp') return Math.round((n * 5 * 100) / f.gramsPerUnit) / 100
  return Math.round(n * m.k * 100) / 100
}

const LIQUID = /\b(milk|juice|water|coffee|tea)\b/i
const BOWLS: Partial<Record<Amount, Unit>> = {
  katori: 'katori',
  bowl: 'bowl',
  cup: 'cup',
  glass: 'glass',
}

function single(ing: Ingredient, m: Mention, source: ItemSource): MealItem {
  const counted = !m.m && !!m.n && !!(ing.g.pc || ing.g.slice)
  const grams = gramsOf(ing, m)
  const bowl = m.m && BOWLS[m.m]
  const qty = counted || bowl ? (m.n ?? 1) : 1
  return withParts(
    {
      id: newId('it'),
      name: ing.name.replace(/, (cooked|boiled|black|canned)$/, ''),
      qty,
      unit: bowl ?? (counted ? 'pc' : LIQUID.test(ing.name) ? 'glass' : 'serving'),
      per: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
      source,
      addedLater: false,
      confidence: m.n ? 0.95 : 0.7,
    },
    [partFrom(ing, grams, sayQty(m))],
  )
}

/** Turns a dish and what was said about it into numbers. */
function build(head: Mention, parts: Mention[], source: ItemSource): Dish | null {
  const rec = head.lex.rec ? RECIPES[head.lex.rec] : undefined
  const food = head.lex.food
  const list: FoodPart[] = parts
    .filter((p) => p.lex.ing)
    .map((p) => partFrom(p.lex.ing as Ingredient, gramsOf(p.lex.ing as Ingredient, p), sayQty(p)))
  const real = list.filter((p) => INGREDIENT_BY_ID[p.ingId ?? '']?.kind !== 'free')
  const kinds = real.map((p) => INGREDIENT_BY_ID[p.ingId ?? '']?.kind)
  const fits = rec?.needs ? kinds.includes(rec.needs as never) : real.length > 0 || !!rec?.base
  if (rec && fits) {
    let ask: Ask | undefined
    let all = list
    if (rec.main && !real.some((p) => rec.main?.any.includes(p.ingId ?? ''))) {
      all = [partFrom(INGREDIENT_BY_ID[rec.main.add], rec.main.grams), ...all]
      ask = rec.main.ask
    }
    if (rec.base?.every(([id]) => !all.some((p) => p.ingId === id)))
      all = [...rec.base.map(([id, g]) => partFrom(INGREDIENT_BY_ID[id], g)), ...all]
    const qty = head.m === 'g' || !head.n ? 1 : head.n
    const item = withParts(
      {
        id: newId('it'),
        name: rec.name,
        qty,
        unit: rec.unit,
        per: { kcal: 0, protein: 0, carbs: 0, fat: 0 },
        source,
        addedLater: false,
        confidence: ask ? 0.6 : 0.95,
      },
      all,
    )
    return { item, ask }
  }
  if (rec && !food) {
    if (rec.ask)
      return {
        item: { ...(build(...firstOption(rec), source)?.item as MealItem), confidence: 0.3 },
        ask: rec.ask,
      }
    return null
  }
  if (food) {
    const item = itemFromFood(food, Math.max(0.1, foodQty(food, head)), source, {
      confidence: head.n ? 0.92 : 0.8,
    })
    // "2 rotis with ghee": the table's roti, plus the ghee.
    if (real.length) {
      const base: FoodPart = {
        id: newId('pt'),
        name: food.name,
        grams: Math.round(food.gramsPerUnit * item.qty),
        per100: {
          kcal: (food.kcal * 100) / food.gramsPerUnit,
          protein: (food.protein * 100) / food.gramsPerUnit,
          carbs: (food.carbs * 100) / food.gramsPerUnit,
          fat: (food.fat * 100) / food.gramsPerUnit,
        },
      }
      return { item: withParts(item, [base, ...real]), ask: undefined }
    }
    const n = head.n ?? 1
    if (head.key === 'egg')
      return {
        item,
        ask: {
          q: n === 1 ? 'How was the egg cooked?' : 'How were the eggs cooked?',
          options: [
            opt('Boiled', `${n} boiled eggs`),
            opt('Fried in oil', `omelette with ${n} eggs and 1 teaspoon oil`),
            opt('In butter', `omelette with ${n} eggs and 2 teaspoons butter`),
            opt('Without fat', `omelette with ${n} eggs`),
          ],
        },
      }
    if (rec?.ask || rec?.main) item.name = rec.name
    return { item, ask: rec?.ask ?? (rec?.main && !head.m ? rec.main.ask : undefined) }
  }
  if (head.lex.ing) {
    const ing = head.lex.ing
    if (!real.length) return ing.kind === 'free' ? null : { item: single(ing, head, source) }
    const main = partFrom(ing, gramsOf(ing, head), sayQty(head))
    const it = single(ing, head, source)
    return { item: withParts(it, [main, ...real]) }
  }
  return null
}

function firstOption(rec: Recipe): [Mention, Mention[]] {
  const ms = mentions(tokenise(rec.ask?.options[0].text ?? ''))
  return [ms[0], ms.slice(1)]
}

export function readFood(text: string, source: ItemSource = 'text'): Reading {
  const toks = tokenise(text)
  const ms = mentions(toks)
  const groups: { head: Mention; parts: Mention[] }[] = []
  for (const m of ms) {
    const g = groups.at(-1)
    const { ing, food, rec } = m.lex
    // Which reading of the word fits here: an ingredient of the last dish, or a dish of its own?
    let part = false
    if (g && ing && !m.fresh && !rec) {
      const isRec = !!g.head.lex.rec
      const headName = g.head.lex.food?.name ?? g.head.key
      const all = isRec || TAKES_ALL.test(headName)
      const listed = m.joined || g.parts.length > 0
      const takes = all || TOPPING.has(ing.kind)
      // "roti and dal": with no "with", only things nobody eats alone join the dish before.
      const spoon = m.m === 'tsp' || m.m === 'tbsp'
      part = takes && (listed || (TOPPING.has(ing.kind) && spoon) || ing.kind === 'free')
      // A counted dish in a list is its own thing: "omelette with butter, 2 rotis".
      if (part && food && !isRec && ing.kind === 'bread') part = false
      if (part && isRec && ing.kind === 'bread' && !/sandwich|toastie/.test(g.head.key))
        part = false
    }
    if (part && g) g.parts.push(m)
    else groups.push({ head: m, parts: [] })
  }
  const dishes: Dish[] = []
  for (const g of groups) {
    const d = build(g.head, g.parts, source)
    if (d) dishes.push(d)
  }
  const missed = toks.flatMap((t) => (t.t === 'miss' ? [t.w] : []))
  return { dishes, missed, sure: dishes.length > 0 && missed.length === 0 }
}

const FATS: AskOption[] = [
  { label: 'No', part: { name: 'oil', grams: 0 } },
  { label: '1 tsp oil', part: { name: 'oil', grams: 4.5 } },
  { label: '1 tbsp oil', part: { name: 'oil', grams: 13.5 } },
  { label: '1 tsp ghee', part: { name: 'ghee', grams: 4.5 } },
  { label: '1 tbsp butter', part: { name: 'butter', grams: 14 } },
]
/** The question worth asking about a dish: its own, or the cooking fat nobody mentioned. */
export function askAbout(dish: Dish): Ask | undefined {
  if (dish.ask) return dish.ask
  return fatMissing(dish.item) ? { q: 'Cooked in oil or butter?', options: FATS } : undefined
}

/** The dish after an answer was picked. */
export function answerAsk(dish: Dish, opt: AskOption): Dish {
  if (opt.text) {
    const next = readFood(opt.text, dish.item.source).dishes[0]
    return next ? { ...next, item: { ...next.item, id: dish.item.id } } : dish
  }
  if (!opt.part) return { item: dish.item }
  const { name, grams } = opt.part
  const ing = matchIngredient(name)
  const same = (p: FoodPart) =>
    (ing && p.ingId === ing.id) || p.name.toLowerCase() === name.toLowerCase()
  const had = dish.item.parts ?? []
  if (!ing) {
    // Something only the AI knows: scale what it already listed.
    const parts = had.map((p) => (same(p) ? { ...p, grams } : p))
    return { item: withParts(dish.item, parts) }
  }
  const at = had.findIndex(same)
  const part = partFrom(ing, grams)
  const parts = at < 0 ? [...had, part] : had.map((p, i) => (i === at ? { ...part, id: p.id } : p))
  return { item: withParts(dish.item, parts) }
}
