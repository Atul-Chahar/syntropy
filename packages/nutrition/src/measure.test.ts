import { describe, expect, it } from 'vitest'
import { INGREDIENT_BY_ID } from './ingredients'
import { itemMacros } from './meals'
import { amountHint, amountOf, amountText, describeItem, setPart } from './measure'
import { partFrom } from './parts'
import { answerAsk, askAbout, readFood } from './speech'

const part = (id: string, g: number) => partFrom(INGREDIENT_BY_ID[id], g)
const say = (id: string, g: number) => amountText(amountOf(part(id, g)))

describe('amounts people would say', () => {
  it('counts eggs, spoons fat, weighs vegetables', () => {
    expect(say('egg', 200)).toBe('4')
    expect(say('butter', 14)).toBe('1 tbsp')
    expect(say('oil', 4.5)).toBe('1 tsp')
    expect(say('oil', 20.4)).toBe('1½ tbsp')
    expect(say('onion', 40)).toBe('40 g')
    expect(say('bread', 56)).toBe('2 slices')
    expect(say('milk', 250)).toBe('1 glass')
    expect(amountHint(amountOf(part('egg', 200)))).toBe('50 g each')
  })

  it('falls back to grams for odd amounts', () => {
    expect(say('butter', 3)).toBe('3 g')
    expect(say('almonds', 14)).toBe('½ handful')
  })
})

describe('a spoken omelette', () => {
  const [omelette] = readFood(
    'omelette with 4 eggs cooked in butter, about 1 tablespoon, with salt',
  ).dishes

  it('reads back as it was said', () => {
    expect(describeItem(omelette.item)).toBe('4 eggs, 1 tbsp butter')
  })

  it('changes with one ingredient', () => {
    const egg = omelette.item.parts!.find((p) => p.ingId === 'egg')!
    const less = setPart(omelette.item, egg.id, 150)
    expect(itemMacros(omelette.item).kcal - itemMacros(less).kcal).toBeCloseTo(71.5, 0)
    expect(describeItem(less)).toBe('3 eggs, 1 tbsp butter')
  })

  it('asks about the fat only when nobody mentioned it', () => {
    expect(askAbout(omelette)).toBeUndefined()
    const [plain] = readFood('omelette with 3 eggs').dishes
    const ask = askAbout(plain)!
    const butter = answerAsk(plain, ask.options.at(-1)!)
    expect(describeItem(butter.item)).toBe('3 eggs, 1 tbsp butter')
    expect(askAbout(answerAsk(plain, ask.options[0]))).toBeUndefined()
  })
})
