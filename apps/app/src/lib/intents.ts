import { type Reading, readFood } from '@syntropy/nutrition'

/*
 * What did the person mean? Short, everyday things ("I weigh 72.4", "two glasses of water",
 * "ran 5 k in 28 minutes", "3 eggs and toast") are understood right here: instantly, offline and
 * without spending any AI. Everything else goes to the coach.
 */
export type Intent =
  | { kind: 'food'; reading: Reading }
  | { kind: 'weight'; kg: number }
  | { kind: 'water'; ml: number }
  | { kind: 'run'; meters: number; sec: number }
  | { kind: 'ask' }

const NUM: Record<string, number> = {
  a: 1,
  an: 1,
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
  half: 0.5,
}
const N = '(\\d+(?:[.,]\\d+)?|an?|one|two|three|four|five|six|seven|eight|nine|ten|half(?: an?)?)'
const num = (s: string) => NUM[s.split(' ')[0]] ?? Number(s.replace(',', '.'))

const QUESTION =
  /^(why|what|whats|how|should|shall|can|could|would|will|is|are|am|do|does|did|when|where|which|who|tell me|show me|help|explain|give me|make|build|create|plan|change|swap|replace|move|suggest|recommend|i want|i need|i'd like|my (knee|shoulder|back|elbow|hip|wrist|neck|ankle)|.* hurts?\b)/
const LOGS = /\b(ate|eaten|had|having|drank|log|add|just finished|for (breakfast|lunch|dinner))\b/

export function understand(text: string, imperial = false): Intent {
  const t = text
    .toLowerCase()
    .replace(/[?!]/g, ' ')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\s+/g, ' ')
    .trim()
  if (!t) return { kind: 'ask' }

  // I weigh 72.4 / weight is 72 kg / weighed in at 160 pounds
  const w = t.match(
    /\b(?:weigh(?:ed|s|ing)?(?: in)?|weight|scale)\b[^\d]{0,24}(\d{2,3}(?:\.\d+)?)\s*(kg|kilos?|kilograms?|lbs?|pounds?)?/,
  )
  if (w && !QUESTION.test(t.replace(/^my weight/, ''))) {
    const lb = w[2] ? /^(lb|pound)/.test(w[2]) : imperial
    const kg = lb ? Number(w[1]) * 0.45359237 : Number(w[1])
    if (kg >= 30 && kg <= 250) return { kind: 'weight', kg: Math.round(kg * 10) / 10 }
  }

  // ran 5 k in 28 minutes
  const r = t.match(
    /\b(?:ran|run|jogged|jog|running)\b.*?(\d+(?:\.\d+)?)\s*(k|km|kms|kilometers?|kilometres?|mi|miles?)\b/,
  )
  if (r && !QUESTION.test(t)) {
    const meters = Number(r[1]) * (/^mi/.test(r[2]) ? 1609.34 : 1000)
    const h = t.match(new RegExp(`${N}\\s*(?:hours?|hrs?|h)\\b`))
    const m = t.match(new RegExp(`${N}\\s*(?:minutes?|mins?|m)\\b`))
    const s = t.match(/(\d{1,2})\s*(?:seconds?|secs?)\b/)
    const clock = t.match(/\b(\d{1,3}):(\d{2})(?::(\d{2}))?\b/)
    const sec = clock
      ? clock[3]
        ? Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3])
        : Number(clock[1]) * 60 + Number(clock[2])
      : (h ? num(h[1]) * 3600 : 0) + (m ? num(m[1]) * 60 : 0) + (s ? Number(s[1]) : 0)
    if (meters >= 200 && meters <= 200000 && (!sec || (sec / meters) * 1000 > 120))
      return { kind: 'run', meters: Math.round(meters), sec: Math.round(sec) }
  }

  // two glasses of water / 500 ml water / a litre and a half of water. Only water, nothing else.
  if (/\bwater\b/.test(t) && !/\b(and|with|rice|melon|coconut)\b/.test(t) && !QUESTION.test(t)) {
    const g = t.match(
      new RegExp(
        `${N}\\s*(?:(?:big|small|large)\\s*)?(glass(?:es)?|cups?|bottles?|l|lit(?:re|er)s?|ml)\\b`,
      ),
    )
    if (g) {
      const each = /^glass|^cup/.test(g[2])
        ? 250
        : /^bottle/.test(g[2])
          ? 500
          : g[2] === 'ml'
            ? 1
            : 1000
      const ml = Math.round(num(g[1]) * each)
      if (ml >= 50 && ml <= 5000) return { kind: 'water', ml }
    } else if (t.split(' ').length <= 4) return { kind: 'water', ml: 250 }
  }

  const reading = readFood(text)
  const words = t.split(' ').length
  const asks = QUESTION.test(t) || /\?\s*$/.test(text)
  if (reading.dishes.length && (!asks || LOGS.test(t))) {
    // Mostly understood: it is a meal. A stray food word in a long sentence is not.
    if (reading.sure || LOGS.test(t) || reading.missed.length <= Math.max(2, words * 0.34))
      return { kind: 'food', reading }
  }
  if (!asks && /\b(ate|eaten|had|drank)\b/.test(t)) return { kind: 'food', reading }
  return { kind: 'ask' }
}
