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

const food = (name: string, parts: [string, number, number, number][], unit = 'bowl') => ({
  name,
  count: 1,
  unit,
  grams: parts.reduce((a, p) => a + p[1], 0),
  parts: parts.map(([n, grams, kcal, p]) => ({ name: n, grams, kcal, p, c: 0, f: 0 })),
})
const WEEK = {
  note: 'Paneer, dal and eggs carry the protein, and lunch is quick on training days.',
  meals: [
    {
      id: 'b1',
      name: 'Masala omelette and roti',
      dishes: [
        food('Masala omelette', [
          ['egg', 150, 215, 19],
          ['onion', 30, 12, 0],
          ['oil', 5, 44, 0],
        ]),
        food('Roti', [['roti', 40, 120, 4]], 'pc'),
      ],
    },
    {
      id: 'b2',
      name: 'Oats with milk and banana',
      dishes: [
        food('Oats with banana', [
          ['oats', 50, 190, 7],
          ['milk', 250, 155, 8],
          ['banana', 100, 89, 1],
        ]),
      ],
    },
    {
      id: 'l1',
      name: 'Rajma, rice and dahi',
      dishes: [
        food('Rajma', [
          ['cooked rajma', 200, 254, 17],
          ['oil', 9, 80, 0],
        ]),
        food('Rice', [['cooked rice', 200, 260, 5]]),
        food('Dahi', [['curd', 150, 92, 5]]),
      ],
    },
    {
      id: 'l2',
      name: 'Chicken curry and roti',
      dishes: [
        food('Chicken curry', [
          ['chicken breast', 180, 297, 55],
          ['oil', 9, 80, 0],
        ]),
        food('Roti', [['roti', 80, 240, 8]]),
      ],
    },
    {
      id: 's1',
      name: 'Roasted chana and an apple',
      dishes: [
        food('Roasted chana', [['roasted chana', 40, 150, 8]]),
        food('Apple', [['apple', 180, 94, 0]]),
      ],
    },
    {
      id: 'd1',
      name: 'Paneer bhurji and roti',
      dishes: [
        food('Paneer bhurji', [
          ['paneer', 120, 355, 22],
          ['tomato', 80, 14, 1],
          ['oil', 5, 44, 0],
        ]),
        food('Roti', [['roti', 80, 240, 8]]),
      ],
    },
    {
      id: 'd2',
      name: 'Dal, sabzi and roti',
      dishes: [
        food('Dal tadka', [
          ['cooked dal', 220, 242, 15],
          ['ghee', 5, 45, 0],
        ]),
        food('Bhindi', [
          ['okra', 120, 40, 2],
          ['oil', 7, 62, 0],
        ]),
        food('Roti', [['roti', 80, 240, 8]]),
      ],
    },
  ],
  week: Array.from({ length: 7 }, (_, i) => ({
    breakfast: i % 2 ? 'b2' : 'b1',
    lunch: i % 2 ? 'l2' : 'l1',
    snack: 's1',
    dinner: i % 3 ? 'd1' : 'd2',
  })),
}

const act = (text: string, actions: unknown[]) => `${text}\nACTIONS: ${JSON.stringify(actions)}`

function reply(q: string): string {
  const s = q.toLowerCase()
  if (/three days|3 days|only train|new plan|build me/.test(s))
    return act(
      'Three days is enough, if each day trains your whole body.\n\nYou keep the big lifts and most of your weekly sets. You lose some of the smaller exercises.',
      [
        {
          label: 'Three-day plan',
          type: 'plan_new',
          days: 3,
          why: 'Each muscle still gets trained two or three times a week',
        },
      ],
    )
  if (/shoulder|hurt|pain/.test(s))
    return act(
      'Let us take the strain off your shoulder first.\n\nPressing with dumbbells and a neutral grip lets it move the way it wants to. If it still hurts after two weeks, or hurts at rest, see a physio.',
      [
        {
          label: 'Easier on your shoulder',
          type: 'plan',
          ops: [
            {
              op: 'swap',
              ex: 'Overhead press',
              to: 'Dumbbell shoulder press',
              why: 'Your hands can turn in',
            },
            {
              op: 'swap',
              ex: 'Bench press',
              to: 'Dumbbell bench press',
              why: 'Less load at the bottom',
            },
          ],
        },
      ],
    )
  if (/not working|change (it|my plan)|bored/.test(s))
    return act(
      'You press more than you pull, and your legs only get one day.\n\nThese changes even that out without making any session longer.',
      [
        {
          label: 'A more even week',
          type: 'plan',
          ops: [
            {
              op: 'set',
              ex: 'Squat',
              sets: 3,
              reps: 5,
              kg: 80,
              why: 'Five percent lighter for a week, then up again',
            },
            {
              op: 'swap',
              ex: 'Lat pulldown',
              to: 'Chest-supported row',
              why: 'More for your upper back',
            },
            {
              op: 'add',
              day: 'Push',
              ex: 'Face pull',
              sets: 3,
              reps: 15,
              why: 'Looks after your shoulders',
            },
          ],
        },
      ],
    )
  if (/squat|bench|stuck|plateau|stopped|progress/.test(s)) {
    const lift = /bench/.test(s) ? 'Bench press' : 'Squat'
    return act(
      `Your ${lift.toLowerCase()} is held back by effort, not by strength.\n\nMost of your last sets go to failure, which leaves the sets after them weaker.\n\n- Take **5% off** for one week\n- Stop **one or two reps** before failure\n- Train it **twice a week**`,
      [
        { label: 'Chart', type: 'chart', of: 'lift', lift },
        { label: 'See the forecast', type: 'open', to: 'forecast' },
      ],
    )
  }
  if (/20 min|twenty min|short|quick/.test(s))
    return act(
      'Twenty minutes is plenty for one good round.\n\nThree exercises, three sets each, about a minute of rest.',
      [
        {
          label: 'Start it now',
          type: 'workout',
          name: '20 minutes',
          ex: [
            { ex: 'Goblet squat', sets: 3, reps: 12 },
            { ex: 'Dumbbell bench press', sets: 3, reps: 10 },
            { ex: 'One-arm dumbbell row', sets: 3, reps: 10 },
          ],
        },
      ],
    )
  if (/weight/.test(s))
    return act(
      'Your weight has barely moved in two weeks.\n\nThat usually means you eat close to what you burn. Log oil, ghee and drinks for one week first: they are the easiest to miss.',
      [
        { label: 'Weight', type: 'chart', of: 'weight' },
        { label: 'Look at my goal', type: 'open', to: 'goal' },
      ],
    )
  if (/dinner|eat|food|meal|protein|hungry/.test(s))
    return act(
      'Go for protein tonight.\n\nPaneer bhurji with 2 rotis and a katori of dahi gets you close to your target without going over.',
      [
        {
          label: 'Add this dinner',
          type: 'log_meal',
          text: 'paneer bhurji, 2 rotis and 1 katori dahi',
        },
        { label: 'Plan my week', type: 'meals', wish: 'high protein dinners' },
      ],
    )
  if (/tired|sleep|recover|sore/.test(s))
    return act(
      'Your legs are still recovering from the last session.\n\nMake tomorrow an easy one: a 30 minute walk and an early night.',
      [{ label: 'See recovery', type: 'open', to: 'recovery' }],
    )
  return act(
    'You are on track today.\n\nI checked your meals, your training and how recovered you are. Keep the next session as planned.',
    [{ label: 'Open my plan', type: 'open', to: 'plan' }],
  )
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
  async generateJSON<T>(req: GenerateRequest) {
    await wait(900)
    if (JSON.stringify(req.schema).includes('"week"')) return structuredClone(WEEK) as T
    return { summary: 'Your plan is already well balanced.', changes: [] } as T
  },
  ping: async () => true,
}
