import { type Dish, mealTotals } from '@syntropy/nutrition'
import { describe, expect, it } from 'vitest'
import type { AiClient } from './client'
import { toDish } from './estimate'
import { breaksDiet, planMeals } from './mealplan'

const dish = (name: string, parts: [string, number, number][]) => ({
  name,
  count: 1,
  unit: 'bowl',
  grams: parts.reduce((a, p) => a + p[1], 0),
  parts: parts.map(([n, grams, kcal]) => ({ name: n, grams, kcal, p: 5, c: 5, f: 2 })),
})
const RAW = {
  note: 'Simple week.',
  meals: [
    {
      id: 'b1',
      name: 'Egg bhurji',
      dishes: [
        dish('Egg bhurji', [
          ['egg', 100, 143],
          ['oil', 5, 44],
        ]),
      ],
    },
    {
      id: 'b2',
      name: 'Paneer bowl',
      dishes: [
        dish('Paneer bowl', [
          ['paneer', 100, 296],
          ['oil', 5, 44],
        ]),
      ],
    },
    {
      id: 'l1',
      name: 'Dal rice',
      dishes: [
        dish('Dal rice', [
          ['cooked dal', 200, 220],
          ['cooked rice', 200, 260],
        ]),
      ],
    },
    {
      id: 's1',
      name: 'Milk and oats',
      dishes: [
        dish('Milk and oats', [
          ['milk', 200, 124],
          ['oats', 40, 152],
        ]),
      ],
    },
  ],
  week: Array.from({ length: 7 }, (_, i) => ({
    breakfast: i % 2 ? 'b1' : 'b2',
    lunch: 'l1',
    snack: 's1',
    dinner: 'l1',
  })),
}
const ai = { generateJSON: async () => structuredClone(RAW) } as unknown as AiClient
const days = Array.from({ length: 7 }, (_, i) => ({
  date: `2026-01-0${i + 1}`,
  weekday: 'Monday',
  kcal: 1700,
  protein: 100,
}))

describe('planMeals', () => {
  it('fits every day to its target', async () => {
    const r = await planMeals(ai, { model: 'm', days, diet: 'nonveg' })
    expect(r.days).toHaveLength(7)
    for (const d of r.days) {
      const kcal = d.meals.reduce((a, m) => a + mealTotals(m).kcal, 0)
      expect(Math.abs(kcal - 1700)).toBeLessThan(120)
    }
  })
  it('replaces a meal the diet does not allow', async () => {
    const r = await planMeals(ai, { model: 'm', days, diet: 'veg' })
    expect(r.days.every((d) => d.meals[0].title === 'Paneer bowl')).toBe(true)
  })
  it('refuses a plan with gaps', async () => {
    await expect(
      planMeals(ai, { model: 'm', days, diet: 'vegan', avoid: ['rice'] }),
    ).rejects.toThrow()
  })
})

describe('breaksDiet', () => {
  const d = (n: string, p: string) =>
    toDish(
      dish(n, [
        [p, 100, 150],
        ['oil', 5, 44],
      ]),
      'text',
    ) as Dish
  it('knows what each diet leaves out', () => {
    expect(breaksDiet(d('Curry', 'chicken'), 'egg')).toBe(true)
    expect(breaksDiet(d('Bhurji', 'egg'), 'egg')).toBe(false)
    expect(breaksDiet(d('Bhurji', 'egg'), 'veg')).toBe(true)
    expect(breaksDiet(d('Baingan', 'eggplant'), 'veg')).toBe(false)
    expect(breaksDiet(d('Shake', 'milk'), 'vegan')).toBe(true)
    expect(breaksDiet(d('Shake', 'soy milk'), 'vegan')).toBe(false)
    expect(breaksDiet(d('Sabzi', 'onion'), 'jain')).toBe(true)
    expect(breaksDiet(d('Sabzi', 'peanuts'), 'nonveg', ['peanut'])).toBe(true)
  })
})
