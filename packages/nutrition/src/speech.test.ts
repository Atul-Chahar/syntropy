import { describe, expect, it } from 'vitest'
import { FOODS } from './foods'
import { INGREDIENTS, matchIngredient } from './ingredients'
import { itemMacros } from './meals'
import { fatMissing, partFrom, partsOf, partsTotal, withParts } from './parts'
import { readFood } from './speech'

const kcal = (text: string) => readFood(text).dishes.map((d) => Math.round(itemMacros(d.item).kcal))
const names = (text: string) => readFood(text).dishes.map((d) => `${d.item.qty} ${d.item.name}`)

describe('ingredient table', () => {
  it('has energy that agrees with its macros', () => {
    for (const i of INGREDIENTS) {
      const { kcal, protein, carbs, fat } = i.per
      const sum = protein * 4 + carbs * 4 + fat * 9
      // Fibre and organic acids make plants a little lower than the sum.
      expect(kcal, i.id).toBeLessThanOrEqual(sum * 1.12 + 8)
      if (i.id !== 'cocoa') expect(kcal, i.id).toBeGreaterThanOrEqual(sum * 0.72 - 8)
    }
  })
  it('finds an ingredient however it is written', () => {
    expect(matchIngredient('eggs')?.id).toBe('egg')
    expect(matchIngredient('Whole eggs, scrambled')?.id).toBe('egg')
    expect(matchIngredient('salted butter')?.id).toBe('butter')
    expect(matchIngredient('chopped onions')?.id).toBe('onion')
    expect(matchIngredient('peanut butter')?.id).toBe('peanut-butter')
    expect(matchIngredient('rice, cooked')?.id).toBe('rice')
    expect(matchIngredient('dragon scales')).toBeNull()
  })
})

describe('reading a sentence', () => {
  it('reads the omelette, its butter, and asks about the smoothie', () => {
    const r = readFood(
      'I ate an omelette with 4 eggs cooked in butter, about 1 tablespoon, with salt, and I had a smoothie',
    )
    expect(r.dishes.map((d) => d.item.name)).toEqual(['Omelette', 'Smoothie'])
    const [om, sm] = r.dishes
    expect(om.item.parts?.map((p) => [p.ingId, p.grams])).toEqual([
      ['egg', 200],
      ['butter', 14],
      ['salt', 1],
    ])
    expect(Math.round(itemMacros(om.item).kcal)).toBe(386)
    expect(om.ask).toBeUndefined()
    expect(sm.ask?.options.length).toBeGreaterThan(2)
    expect(r.sure).toBe(true)
  })
  it('answers to a question read as the dish itself', () => {
    const sm = readFood('a smoothie').dishes[0]
    const again = readFood(sm.ask?.options[0].text ?? '')
    expect(again.dishes).toHaveLength(1)
    expect(again.dishes[0].ask).toBeUndefined()
    expect(Math.round(itemMacros(again.dishes[0].item).kcal)).toBeGreaterThan(200)
  })
  it('keeps breads, dal and rice apart', () => {
    expect(names('2 rotis with dal tadka and half a katori of rice')).toEqual([
      '2 Roti',
      '1 Dal tadka',
      '0.5 Rice',
    ])
  })
  it('puts ghee on the roti', () => {
    const r = readFood('two rotis with 1 tsp ghee')
    expect(r.dishes).toHaveLength(1)
    expect(kcal('two rotis with 1 tsp ghee')[0]).toBe(204 + 44)
  })
  it('uses the weight that was said', () => {
    const [a, b] = kcal('200 g chicken breast and 150g rice')
    expect(a).toBe(330)
    expect(b).toBe(195)
  })
  it('understands amounts after the name', () => {
    expect(kcal('chicken breast 200 grams')[0]).toBe(330)
  })
  it('counts one and a half and a couple', () => {
    expect(names('one and a half paratha, a couple of idlis')).toEqual([
      '1.5 Plain paratha',
      '2 Idli',
    ])
  })
  it('builds a sandwich and a bowl of oats', () => {
    const s = readFood('sandwich with 2 slices of brown bread, 2 eggs and a slice of cheese').dishes
    expect(s).toHaveLength(1)
    expect(s[0].item.parts?.map((p) => p.ingId)).toEqual(['brown-bread', 'egg', 'cheese'])
    const o = readFood(
      'porridge with 50 g oats, 200 ml milk, a banana and 1 tbsp peanut butter',
    ).dishes
    expect(o).toHaveLength(1)
    expect(Math.round(itemMacros(o[0].item).kcal)).toBeCloseTo(190 + 122 + 105 + 96, -1)
  })
  it('knows drinks with and without milk', () => {
    expect(kcal('coffee')[0]).toBe(90)
    expect(kcal('black coffee')[0]).toBeLessThan(5)
    expect(kcal('coffee with 100 ml milk and 2 sugars')[0]).toBeCloseTo(61 + 31 + 1, -1)
    expect(kcal('cold coffee')[0]).toBeGreaterThan(140)
    expect(kcal('coffee with milk and 1 teaspoon sugar')).toHaveLength(1)
  })
  it('asks how plain eggs were cooked', () => {
    const r = readFood('I had 3 eggs and 2 slices of bread with butter')
    expect(r.dishes[0].ask?.options[1].text).toContain('3 eggs')
    expect(r.dishes).toHaveLength(2)
  })
  it('says when it did not understand', () => {
    const r = readFood('a plate of zorblax and 2 rotis')
    expect(r.missed).toEqual(['zorblax'])
    expect(r.sure).toBe(false)
  })
  it('every ready answer can be read', () => {
    for (const w of ['smoothie', 'shake', 'salad', 'curry', 'omelette'])
      for (const o of readFood(w).dishes[0].ask?.options ?? []) {
        const r = readFood(o.text!)
        expect(r.sure, o.text).toBe(true)
        expect(r.dishes, o.text).toHaveLength(1)
        expect(itemMacros(r.dishes[0].item).kcal, o.text).toBeGreaterThan(30)
      }
  })
})

describe('ingredients of a dish', () => {
  it('scales with the quantity and accepts additions', () => {
    const roti = readFood('2 rotis').dishes[0].item
    const parts = partsOf(
      roti,
      FOODS.find((f) => f.id === 'roti'),
    )
    const more = withParts(roti, [...parts, partFrom(matchIngredient('ghee')!, 5)])
    expect(Math.round(itemMacros(more).kcal)).toBe(204 + 44)
    const doubled = { ...more, qty: 4 }
    expect(Math.round(partsTotal(partsOf(doubled)).kcal)).toBe(2 * (204 + 44))
  })
  it('notices missing cooking fat', () => {
    expect(fatMissing(readFood('omelette with 3 eggs').dishes[0].item)).toBe(true)
    expect(fatMissing(readFood('omelette with 3 eggs in 1 tsp oil').dishes[0].item)).toBe(false)
  })
})
