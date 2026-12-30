'use client'

import type { AiClient, GenerateRequest } from '@syntropy/ai'

/*
 * Stands in for the AI in the public web demo, which has no key: canned answers that arrive at
 * the speed a real one would. Never used in the phone app.
 */
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

const PLATE = {
  food: true,
  title: 'Home thali',
  dishes: [
    {
      name: 'Dal tadka',
      at: [346, 354],
      count: 1,
      unit: 'katori',
      grams: 150,
      sure: 0.9,
      parts: [
        { name: 'cooked dal', grams: 140, kcal: 112, p: 7, c: 18, f: 1 },
        { name: 'ghee', grams: 5, kcal: 45, p: 0, c: 0, f: 5 },
      ],
    },
    {
      name: 'Bhindi masala',
      at: [354, 656],
      count: 1,
      unit: 'katori',
      grams: 130,
      sure: 0.8,
      parts: [
        { name: 'okra', grams: 100, kcal: 33, p: 2, c: 7, f: 0.2 },
        { name: 'onion', grams: 20, kcal: 8, p: 0.2, c: 2, f: 0 },
        { name: 'oil', grams: 9, kcal: 80, p: 0, c: 0, f: 9 },
      ],
      ask: {
        q: 'How much oil in the bhindi?',
        part: 'oil',
        options: [
          { label: 'None', grams: 0 },
          { label: '1 tsp', grams: 4.5 },
          { label: '2 tsp', grams: 9 },
          { label: '1 tbsp', grams: 13.6 },
        ],
      },
    },
    { name: 'Roti', at: [627, 333], count: 2, unit: 'pc', grams: 75, sure: 0.95, parts: [] },
    {
      name: 'Steamed rice',
      at: [635, 687],
      count: 0.5,
      unit: 'katori',
      grams: 70,
      sure: 0.85,
      parts: [],
    },
  ],
}

function reply(q: string): string {
  const s = q.toLowerCase()
  if (/squat|bench|stuck|plateau|stopped|progress/.test(s))
    return 'You have been at the same weight for a few weeks, and I can see two reasons.\n\nYou train it once a week, and most of your last sets go to failure, which leaves the sets after them weaker.\n\nTry this: take 5% off for one week, stop one or two reps before failure, and train it twice a week.\nACTIONS: [{"label":"Show the numbers","type":"open","to":"forecast"},{"label":"Open my plan","type":"open","to":"plan"}]'
  if (/dinner|eat|food|meal|protein|hungry/.test(s))
    return 'Go for protein tonight. Paneer bhurji with 2 rotis and a katori of dahi gets you close to your target without going over.\nACTIONS: [{"label":"Log it","type":"log_meal","text":"paneer bhurji, 2 rotis and 1 katori dahi"}]'
  if (/tired|sleep|recover|sore/.test(s))
    return 'Your legs are still recovering from the last session, so make tomorrow an easy one: a 30 minute walk and an early night.\nACTIONS: [{"label":"See recovery","type":"open","to":"recovery"}]'
  return 'I checked your meals, your training and how recovered you are, and you are on track today. Keep the next session as planned.\nACTIONS: [{"label":"Open my plan","type":"open","to":"plan"}]'
}

async function* pour(text: string, size: number, ms: number, signal?: AbortSignal) {
  for (let i = 0; i < text.length; i += size) {
    if (signal?.aborted) return
    await wait(ms)
    yield text.slice(i, i + size)
  }
}

const lastWords = (req: GenerateRequest) =>
  req.contents
    .at(-1)
    ?.parts.map((p) => ('text' in p ? p.text : ''))
    .join(' ') ?? ''

export const demoAi: AiClient = {
  provider: 'gemini',
  async *stream(req, signal) {
    await wait(500)
    if (req.schema) yield* pour(JSON.stringify(PLATE), 40, 60, signal)
    else yield* pour(reply(lastWords(req)), 6, 24, signal)
  },
  async generate(req) {
    await wait(900)
    return reply(lastWords(req))
  },
  async generateJSON<T>() {
    await wait(900)
    return { summary: 'Your plan is already well balanced.', changes: [] } as T
  },
  ping: async () => true,
}
