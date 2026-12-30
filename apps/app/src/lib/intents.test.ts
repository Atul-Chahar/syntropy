import { describe, expect, it } from 'vitest'
import { understand } from './intents'

const kind = (t: string) => understand(t).kind

describe('understand', () => {
  it('knows a meal when it hears one', () => {
    for (const t of [
      'omelette with 4 eggs cooked in butter about 1 tablespoon with salt and a smoothie',
      '3 eggs and toast',
      'I had 2 rotis with dal',
      'for lunch I ate rajma chawal',
      'log a banana',
      'I ate something called zorblax',
    ])
      expect(kind(t), t).toBe('food')
  })

  it('sends questions and plan changes to the coach', () => {
    for (const t of [
      'why has my squat stopped going up',
      'what should I eat for dinner',
      'how much protein is in 4 eggs?',
      'can I eat rice at night',
      'my shoulder hurts when I press overhead',
      'I want to train three days a week',
      'make me a meal plan with paneer and eggs',
      'this plan is not working for me',
    ])
      expect(kind(t), t).toBe('ask')
  })

  it('reads body weight in either unit', () => {
    expect(understand('I weigh 72.4 today')).toEqual({ kind: 'weight', kg: 72.4 })
    expect(understand('my weight is 72,4 kg')).toEqual({ kind: 'weight', kg: 72.4 })
    expect(understand('weighed in at 160 pounds')).toEqual({ kind: 'weight', kg: 72.6 })
    expect(understand('I weigh 160', true)).toEqual({ kind: 'weight', kg: 72.6 })
    expect(kind('why is my weight stuck at 74')).toBe('ask')
  })

  it('reads water', () => {
    expect(understand('two glasses of water')).toEqual({ kind: 'water', ml: 500 })
    expect(understand('I drank 750 ml of water')).toEqual({ kind: 'water', ml: 750 })
    expect(understand('half a litre of water')).toEqual({ kind: 'water', ml: 500 })
    expect(understand('drank water')).toEqual({ kind: 'water', ml: 250 })
    expect(kind('watermelon and a glass of milk')).toBe('food')
  })

  it('reads runs', () => {
    expect(understand('ran 5 k in 28 minutes')).toEqual({ kind: 'run', meters: 5000, sec: 1680 })
    expect(understand('I ran 3.2 km in 18:30')).toEqual({ kind: 'run', meters: 3200, sec: 1110 })
    expect(understand('ran 10 km in an hour and 2 minutes')).toEqual({
      kind: 'run',
      meters: 10000,
      sec: 3720,
    })
    expect(understand('I ran 2 miles')).toMatchObject({ kind: 'run', meters: 3219, sec: 0 })
    expect(kind('should I run 5 km tomorrow')).toBe('ask')
  })
})
