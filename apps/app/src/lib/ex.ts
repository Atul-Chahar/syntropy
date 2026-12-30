import { CATALOGUE, EXIDX } from '@syntropy/core/exercises'
import { EVERYDAY } from './exNames'

/** One catalogue exercise (OpenGym dataset fields). */
export interface Exercise {
  id: string
  n: string
  bp: string
  eq: string
  tg: string
  mg?: string[]
  sm?: string[]
  st?: string[]
  primaries?: string[]
  secondaries?: string[]
  custom?: boolean
}

export const EX = EXIDX as Record<string, Exercise>
export const ALL_EXERCISES = CATALOGUE as Exercise[]

// Catalogue names carry production tags such as "(male)" or "v. 2" that mean nothing to a user,
// and call every plate-loaded machine a "lever".
const clean = (n: string) =>
  n
    .replace(/\s*\((male|female|side pov|back pov|front pov)\)/gi, '')
    .replace(/\s+v\.\s?\d+/i, '')
    .replace(/^lever /i, 'machine ')
    .replace(/^smith /i, 'smith machine ')
    .replace(/^sled /i, '')
    .replace(/^resistance band /i, 'band ')
    .replace(/\bez barbell\b/i, 'EZ-bar')
    .trim()
const upFirst = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export const exTitle = (id: string) => EVERYDAY[id] ?? upFirst(clean(EX[id]?.n ?? 'Exercise'))
