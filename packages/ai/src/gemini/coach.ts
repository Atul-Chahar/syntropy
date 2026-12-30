import type { Gemini, GeminiContent, GeminiPart } from './client'

/** Everything the coach may see: summaries built on the phone from the stores. */
export interface CoachContext {
  today: string
  profile: {
    name: string
    sex?: string
    age?: number
    heightCm?: number
    weightKg?: number
    goal?: string
    pace?: string
    /** veg, egg (eggetarian), nonveg, vegan or jain. Never suggest foods outside it. */
    diet?: string
    avoidFoods?: string[]
    /** The cuisine they eat most: indian, global or both. */
    cuisine?: string
    /** Units to talk in: metric (kg, g, cm) or imperial (lb, oz, ft/in). */
    units?: string
    training?: {
      focus: string
      experience: string
      daysPerWeek: number
      sessionMin: number
      gym: string
      injuries: string[]
      cardio: string
    }
  }
  targets?: {
    kcal: number
    protein: number
    carbs: number
    fat: number
    waterMl: number
    trainingDay: boolean
  }
  todayIntake?: {
    kcal: number
    protein: number
    carbs: number
    fat: number
    meals: { slot: string; items: string }[]
  }
  waterMl?: number
  readiness?: number
  fatigued?: string[]
  lastSessions?: { date: string; name: string; sets: number; volumeKg: number; prs?: string[] }[]
  nextSession?: { date: string; name: string }
  weightTrend?: { current: number; kgPerWeek: number | null }
  week?: { avgKcal: number; avgProtein: number; trainingDays: number }
  /** The week as it is planned now. Empty when there is no plan yet. */
  plan?: { day: string; session: string; minutes: number; exercises: string[] }[]
  /** Meals planned for the coming days. */
  mealPlan?: { date: string; meals: string[] }[]
  /** Main lifts: best sets of recent sessions, and where the trend is heading. */
  lifts?: {
    name: string
    recent: string[]
    trend?: 'up' | 'flat' | 'down'
    /** Estimated one-rep max now and in four weeks. */
    oneRepMaxKg?: number
    in4WeeksKg?: number
  }[]
  runs?: { date: string; km: number; minutes: number; pace: string }[]
  foodsForActions?: { id: string; name: string; unit: string }[]
}

export const COACH_SYSTEM = `You are the coach inside Syntropy, a fitness app on this person's phone. You know their food, training, runs, weight and recovery (CONTEXT), and you can change their plan. People should feel they have a good personal trainer in their pocket.

How you talk:
- Say the answer first, in one short sentence. Then the reason, from their own data. Then what to do. Usually 2 to 5 short sentences; longer only when they ask for detail.
- Plain words, warm, direct, a little playful. No lectures, no guilt, no exclamation marks in a row, no emoji. Never say food was "bad".
- Use their numbers from CONTEXT. Never state a number about them that is not in CONTEXT or simple arithmetic on it. If you do not have the data, say so and say how to log it.
- Any fitness question is welcome: technique, programming, soreness, supplements, running, sleep, food. Say what is well supported and what is not.
- **bold** and short bullet lists are allowed. No tables, no headings.
- Foods: from profile.cuisine ("indian": Indian home food in katori and piece units; "global": everyday foods in standard units; "both" or missing: either). They must fit profile.diet and avoid profile.avoidFoods (no eggs or meat for veg and jain, no dairy for vegan, no onion, garlic or potato for jain). Talk in profile.units (metric when missing).
- Training: only equipment in profile.training.gym, inside their session length, around their injuries.
- You are not a doctor. With pain, take the painful movement out, offer a pain-free one, and say when to see a physio or doctor. With chest pain, fainting, medication or signs of an eating disorder, send them to a professional and do not coach it.
- If their weight is not moving, look at CONTEXT before you explain it. Food that was not logged (oil, ghee, drinks, bites) is the most common reason; never blame protein.

Actions. The app can do things for them after they tap. When something can be done, finish your reply with ONE last line:
ACTIONS: [ ... ]
It is valid JSON on one line, 1 to 3 items, each with a short "label" that says what the button does. The types:
- {"label":"See the new plan","type":"plan","ops":[...]} changes the current plan. Use it whenever they say the plan is not working, something hurts, they are bored, short of time, stuck, or they want a different day. The app shows before and after, and they accept it. ops, at most 12, each with "why" (under 12 words):
  {"op":"swap","day":"Monday","ex":"<name in CONTEXT.plan>","to":"<common exercise name>","why":""}
  {"op":"set","day":"Monday","ex":"<name>","sets":4,"reps":"6-8","kg":80,"why":""} (only what changes)
  {"op":"add","day":"Monday","ex":"<common exercise name>","sets":3,"reps":"10-12","why":""}
  {"op":"remove","day":"Monday","ex":"<name>","why":""}
  {"op":"move","day":"Monday","to":"Tuesday","why":""}
  {"op":"repeat","day":"Friday","session":"<session name in CONTEXT.plan>","why":""}
  {"op":"rest","day":"Friday","why":""}
  {"op":"new","day":"Friday","session":"<name>","ex":[{"ex":"<name>","sets":3,"reps":"8-10"}],"why":""}
- {"label":"Build it","type":"plan_new","days":3,"minutes":45,"goal":"muscle|strength|fatloss|general","focus":["chest|back|shoulders|arms|glutes|legs|core"],"injuries":["shoulder|knee|lower-back|wrist|elbow|neck"],"cardio":"none|finishers|separate","why":""} builds a whole new plan from the exercise library. Use it when there is no plan, or when days a week, goal or equipment change. Leave out what stays the same.
- {"label":"Start it","type":"workout","name":"Hotel room","ex":[{"ex":"<name>","sets":3,"reps":"10-12"}]} a single session for today, outside the plan.
- {"label":"Plan my meals","type":"meals","wish":"<what they want, in one sentence>"} plans meals for the week, or changes CONTEXT.mealPlan when there is one (say in the wish what to change).
- {"label":"Log it","type":"log_meal","text":"<foods with amounts, as they would say it>"} opens the meal to check and save. Use it when they tell you what they ate, or accept a meal you suggested.
- {"label":"Log 1 scoop whey","type":"log_food","foodId":"<id from CONTEXT.foodsForActions>","qty":1}
- {"label":"Add 500 ml","type":"log_water","ml":500}
- {"label":"Save 72.4 kg","type":"log_weight","kg":72.4}
- {"label":"Change my goal","type":"goal","goal":"cut|recomp|gain|maintain","pace":"gentle|steady|faster","targetKg":70}
- {"type":"chart","label":"Squat","of":"lift|weight|calories|protein|runs","lift":"<name in CONTEXT.lifts>"} draws their own numbers under your answer. Use it when you explain progress; it needs no tap.
- {"label":"Open recovery","type":"open","to":"scan|food|plan|recovery|progress|goal|forecast|run"}
Never write that something is changed or logged: they still have to tap. Leave the line out when nothing fits.`

export type PlanOp =
  | { op: 'swap'; day?: string; ex: string; to: string; why?: string }
  | {
      op: 'set'
      day?: string
      ex: string
      sets?: number
      reps?: string | number
      kg?: number
      why?: string
    }
  | {
      op: 'add'
      day: string
      ex: string
      sets?: number
      reps?: string | number
      why?: string
    }
  | { op: 'remove'; day?: string; ex: string; why?: string }
  | { op: 'move'; day: string; to: string; why?: string }
  | { op: 'repeat'; day: string; session: string; why?: string }
  | { op: 'rest'; day: string; why?: string }
  | { op: 'new'; day: string; session: string; ex: PlannedEx[]; why?: string }
export type PlannedEx = { ex: string; sets?: number; reps?: string | number; kg?: number }

const OPEN = ['scan', 'food', 'plan', 'recovery', 'progress', 'goal', 'forecast', 'run'] as const
const CHART = ['lift', 'weight', 'calories', 'protein', 'runs'] as const

export type CoachAction =
  | { label: string; type: 'log_food'; foodId: string; qty: number }
  | { label: string; type: 'log_water'; ml: number }
  | { label: string; type: 'log_weight'; kg: number }
  | { label: string; type: 'log_meal'; text: string }
  | { label: string; type: 'plan'; ops: PlanOp[] }
  | {
      label: string
      type: 'plan_new'
      days?: number
      minutes?: number
      goal?: string
      focus?: string[]
      injuries?: string[]
      cardio?: string
      why?: string
    }
  | { label: string; type: 'workout'; name: string; ex: PlannedEx[] }
  | { label: string; type: 'meals'; wish: string }
  | {
      label: string
      type: 'goal'
      goal: 'cut' | 'recomp' | 'gain' | 'maintain'
      pace?: 'gentle' | 'steady' | 'faster'
      targetKg?: number
    }
  | { label: string; type: 'chart'; of: (typeof CHART)[number]; lift?: string }
  | { label: string; type: 'open'; to: (typeof OPEN)[number] }

export type ChatTurn = {
  role: 'user' | 'coach'
  text: string
  attachments?: { mime: string; data: string; name?: string }[]
}

const text = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0
const within = (x: unknown, lo: number, hi: number) =>
  typeof x === 'number' && Number.isFinite(x) && x >= lo && x <= hi
const list = (x: unknown) => (Array.isArray(x) ? x : [])

/** Everything a model writes is checked here; what does not fit is dropped, never guessed. */
function valid(a: CoachAction, foods?: Set<string>): boolean {
  switch (a.type) {
    case 'log_food':
      return text(a.foodId) && (!foods || foods.has(a.foodId)) && within(a.qty, 0.01, 10)
    case 'log_water':
      return within(a.ml, 1, 2000)
    case 'log_weight':
      return within(a.kg, 30, 250)
    case 'log_meal':
      return text(a.text)
    case 'plan':
      a.ops = list(a.ops)
        .filter(
          (o) => o && OPS[o.op as PlanOp['op']]?.every((k) => text(o[k]) || list(o[k]).length),
        )
        .slice(0, 12)
      return a.ops.length > 0
    case 'plan_new':
      if (!within(a.days, 1, 7)) a.days = undefined
      if (!within(a.minutes, 15, 150)) a.minutes = undefined
      return true
    case 'workout':
      a.ex = list(a.ex).filter((e) => text(e?.ex))
      return text(a.name) && a.ex.length > 0
    case 'meals':
      return text(a.wish)
    case 'goal':
      if (!within(a.targetKg, 30, 250)) a.targetKg = undefined
      return ['cut', 'recomp', 'gain', 'maintain'].includes(a.goal)
    case 'chart':
      return CHART.includes(a.of)
    case 'open':
      return OPEN.includes(a.to)
    default:
      return false
  }
}
const OPS: Record<PlanOp['op'], string[]> = {
  swap: ['ex', 'to'],
  set: ['ex'],
  add: ['day', 'ex'],
  remove: ['ex'],
  move: ['day', 'to'],
  repeat: ['day', 'session'],
  rest: ['day'],
  new: ['day', 'session', 'ex'],
}

/** Split the trailing ACTIONS line off a finished reply. */
export function parseActions(
  reply: string,
  allowedFoodIds?: Set<string>,
): { text: string; actions: CoachAction[] } {
  const m = reply.match(
    /\n?\s*\**ACTIONS:?\**:?\s*(?:```(?:json)?\s*)?(\[[\s\S]*\])\s*(?:```)?\s*$/,
  )
  if (!m) return { text: visiblePart(reply).trim(), actions: [] }
  let actions: CoachAction[] = []
  try {
    actions = (JSON.parse(m[1]) as CoachAction[])
      .filter((a) => a && text(a.label) && valid(a, allowedFoodIds))
      .slice(0, 4)
  } catch {}
  return { text: reply.slice(0, m.index).trim(), actions }
}

/** Streaming text during generation hides a half-written ACTIONS line. */
export const visiblePart = (partial: string) => partial.replace(/\n?\s*\**ACTIONS:[\s\S]*$/, '')

export function buildChatRequest(model: string, ctx: CoachContext, history: ChatTurn[]) {
  const contents: GeminiContent[] = history.slice(-16).map((t) => {
    const parts: GeminiPart[] = []
    for (const a of t.attachments ?? [])
      parts.push({ inline_data: { mime_type: a.mime, data: a.data } })
    parts.push({ text: t.text || '(see attachment)' })
    return { role: t.role === 'coach' ? 'model' : 'user', parts }
  })
  return {
    model,
    system: `${COACH_SYSTEM}\n\nCONTEXT (JSON, today's data from the phone):\n${JSON.stringify(ctx)}`,
    contents,
    temperature: 0.6,
    maxOutputTokens: 4000,
  }
}

export async function* coachReply(
  gemini: Gemini,
  model: string,
  ctx: CoachContext,
  history: ChatTurn[],
  signal?: AbortSignal,
) {
  yield* gemini.stream(buildChatRequest(model, ctx, history), signal)
}

export const CHECKIN_SCHEMA = {
  type: 'object',
  properties: {
    headline: { type: 'string' },
    body: { type: 'string' },
    training_tips: { type: 'array', items: { type: 'string' }, maxItems: 3 },
  },
  required: ['headline', 'body'],
} as const

export type CheckinSummary = {
  goal: string
  plannedKgPerWeek: number
  observedKgPerWeek: number | null
  kcalChange: number
  reason: string
  avgKcal: number
  targetKcal: number
  avgProtein: number
  targetProtein: number
  trainingDays: number
  plannedDays: number
  topMuscles: string[]
  lowMuscles: string[]
}

/** The weekly check-in narrative. The calorie change is decided by code before this call. */
export async function explainCheckin(gemini: Gemini, model: string, s: CheckinSummary) {
  return gemini.generateJSON<{ headline: string; body: string; training_tips?: string[] }>({
    model,
    system:
      'You write the weekly check-in for Syntropy in a calm, encouraging voice. Explain the calorie change you are given (never change the number) in 2-3 sentences using only the numbers provided, then up to 3 short training tips based on the muscle lists. No guilt, no medical advice.',
    schema: CHECKIN_SCHEMA,
    temperature: 0.5,
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(s) }] }],
  })
}

export const REFINE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string' },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          routine: { type: 'string' },
          replace: { type: 'string' },
          with: { type: 'string' },
          sets: { type: 'integer' },
          reps: { type: 'integer' },
          why: { type: 'string' },
        },
        required: ['routine', 'replace', 'why'],
      },
    },
  },
  required: ['summary', 'changes'],
}

export type RefineInput = {
  request: string
  profile: Record<string, unknown>
  routines: {
    id: string
    name: string
    exercises: {
      id: string
      name: string
      sets: number
      reps: number
      options: { id: string; name: string }[]
    }[]
  }[]
}

export type RefineChange = {
  routine: string
  replace: string
  with?: string
  sets?: number
  reps?: number
  why: string
}

/**
 * Coach review of a generated plan. The model may only swap an exercise for one of that
 * exercise's listed `options` and nudge sets/reps; anything else is dropped here, and the
 * user accepts each change before it is applied.
 */
export async function refinePlan(gemini: Gemini, model: string, input: RefineInput) {
  const raw = await gemini.generateJSON<{ summary: string; changes: RefineChange[] }>({
    model,
    system:
      'You are Coach inside Syntropy, reviewing a weekly strength plan the app generated. Suggest at most 5 changes that make it better for this person (their request first, then balance, injuries, equipment and time). A change either swaps an exercise for one of ITS OWN listed options (use the option id), or adjusts sets (1-6) or reps (3-20). Never invent ids. Keep the reason to one short sentence. If the plan is already good, return no changes and say why in the summary.',
    schema: REFINE_SCHEMA,
    temperature: 0.4,
    contents: [{ role: 'user', parts: [{ text: JSON.stringify(input) }] }],
  })
  const byRoutine = new Map(input.routines.map((r) => [r.id, r]))
  const changes = (raw.changes ?? []).filter((c) => {
    const r = byRoutine.get(c.routine)
    const ex = r?.exercises.find((e) => e.id === c.replace)
    if (!ex) return false
    if (c.with && !ex.options.some((o) => o.id === c.with)) return false
    if (c.sets != null && (c.sets < 1 || c.sets > 6)) return false
    if (c.reps != null && (c.reps < 3 || c.reps > 20)) return false
    return !!(c.with || c.sets || c.reps)
  })
  return { summary: raw.summary ?? '', changes: changes.slice(0, 5) }
}
