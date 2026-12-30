import { answerAsk, askAbout, itemMacros } from '@syntropy/nutrition'
import { describe, expect, it } from 'vitest'
import type { AiClient, GenerateRequest } from './client'
import { estimateFood, readPartial, toDish } from './estimate'

const THALI = {
  food: true,
  title: 'Home thali',
  dishes: [
    {
      name: 'Roti',
      count: 2,
      unit: 'pc',
      grams: 75,
      sure: 0.95,
      parts: [{ name: 'roti', grams: 75, kcal: 220, p: 7, c: 44, f: 2 }],
    },
    {
      name: 'Bhindi masala',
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
          { label: '1 tbsp', grams: 13.5 },
        ],
      },
    },
  ],
}

function fake(text: string, size = 17) {
  const seen: GenerateRequest[] = []
  const ai = {
    provider: 'gemini',
    async *stream(req: GenerateRequest) {
      seen.push(req)
      for (let i = 0; i < text.length; i += size) yield text.slice(i, i + size)
    },
  } as unknown as AiClient
  return { ai, seen }
}

describe('estimateFood', () => {
  it('shows dishes one by one while the answer arrives', async () => {
    const steps: string[] = []
    const { ai, seen } = fake(JSON.stringify(THALI))
    const r = await estimateFood(ai, {
      model: 'm',
      image: { data: 'AA', mime: 'image/jpeg' },
      slot: 'lunch',
      onProgress: (p) => steps.push(`${p.dishes.length}:${p.next ?? ''}`),
    })
    expect(steps).toContain('0:Roti')
    expect(steps).toContain('1:Bhindi masala')
    expect(steps.at(-1)).toBe('2:')
    expect(r.title).toBe('Home thali')
    expect(seen[0].imageDetail).toBe('medium')
    expect(r.dishes.every((d) => d.item.source === 'photo')).toBe(true)
  })

  it('counts pieces from the food table and ingredients from the ingredient table', async () => {
    const r = await estimateFood(fake(JSON.stringify(THALI)).ai, { model: 'm', text: 'thali' })
    expect(r.dishes[0].item).toMatchObject({ foodId: 'roti', qty: 2 })
    const bhindi = r.dishes[1]
    expect(bhindi.item.parts?.find((p) => p.name.toLowerCase().includes('oil'))?.ingId).toBeTruthy()
    // 9 g of oil is close to 80 kcal, and the vegetables add about 40.
    expect(itemMacros(bhindi.item).kcal).toBeGreaterThan(105)
    expect(itemMacros(bhindi.item).kcal).toBeLessThan(135)
  })

  it('applies the answer to a question to that ingredient only', async () => {
    const d = toDish(THALI.dishes[1], 'photo')!
    const before = itemMacros(d.item).kcal
    const ask = askAbout(d)!
    const none = answerAsk(d, ask.options[0])
    expect(itemMacros(none.item).kcal).toBeLessThan(before - 70)
    expect(none.item.id).toBe(d.item.id)
    expect(askAbout(none)).toBeUndefined()
  })

  it('stops when there is no food', async () => {
    const { ai } = fake(JSON.stringify({ food: false, title: '', dishes: [] }))
    await expect(estimateFood(ai, { model: 'm', text: 'a chair' })).rejects.toMatchObject({
      kind: 'blocked',
    })
  })
})

describe('toDish', () => {
  it('trusts the model over the table when they mean different things', () => {
    // Raw rice has almost three times the calories of cooked rice.
    const d = toDish(
      {
        name: 'Rice pudding mix',
        count: 1,
        unit: 'serving',
        grams: 100,
        sure: 0.7,
        parts: [
          { name: 'rice', grams: 50, kcal: 180, p: 3.5, c: 40, f: 0.3 },
          { name: 'sugar', grams: 50, kcal: 200, p: 0, c: 50, f: 0 },
        ],
      },
      'text',
    )!
    expect(itemMacros(d.item).kcal).toBeGreaterThan(350)
  })

  it('drops nonsense', () => {
    expect(toDish({ name: '' }, 'text')).toBeNull()
    expect(
      toDish({ name: 'Zorblax', count: 1, unit: 'pc', grams: 100, parts: [] }, 'text'),
    ).toBeNull()
    expect(
      toDish(
        { name: 'Zorblax', parts: [{ name: 'zorb', grams: 10, kcal: 900, p: 0, c: 0, f: 0 }] },
        'text',
      ),
    ).toBeNull()
  })
})

describe('readPartial', () => {
  it('survives braces and quotes inside names', () => {
    const t = '{"title":"A","dishes":[{"name":"Mum\'s \\"special\\" {dal}","parts":[]},{"name":"Ri'
    expect(readPartial(t).dishes[0].name).toBe('Mum\'s "special" {dal}')
    expect(readPartial(t).dishes).toHaveLength(1)
  })
})
