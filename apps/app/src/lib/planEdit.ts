import type { PlannedEx, PlanOp } from '@syntropy/ai'
import type { Routine, RoutineEx, TrainingState } from '@/stores/training'
import { EX, type Exercise, exTitle } from './ex'
import { available, estimateMinutes, STAPLES } from './plan'

/*
 * Changing the plan in words. The coach proposes small steps ("swap", "move", "add"), this turns
 * them into a new plan next to the old one, and nothing is saved until the person says so.
 * A step that does not fit the plan, the gym or an injury is left out and named.
 */

export type Plan = { routines: Routine[]; week: TrainingState['week'] }
export type Change = { day: string; from?: string; to?: string; why?: string }
export type Edited = { plan: Plan; changes: Change[]; skipped: string[] }

export const WEEKDAYS = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
]
export const MON_FIRST = [1, 2, 3, 4, 5, 6, 0]

const words = (s: string) =>
  s
    .toLowerCase()
    .replace(/\brdls?\b/, 'romanian deadlift')
    .replace(/\bohp\b/, 'overhead press')
    .replace(/\b(db|dbs)\b/, 'dumbbell')
    .replace(/\bbb\b/, 'barbell')
    .replace(/\bkb\b/, 'kettlebell')
    .replace(/pull ?downs?/, 'pulldown')
    .replace(/push ?downs?/, 'pushdown')
    .replace(/pull-?ups?|pullups?/, 'pull-up')
    .replace(/push-?ups?|pushups?/, 'push-up')
    .replace(/chin-?ups?|chinups?/, 'chin-up')
    .replace(/sit-?ups?|situps?/, 'sit-up')
    .split(/[^a-z0-9°]+/)
    .filter((w) => w && !/^(the|a|an|with|on|and|to|of|machine|exercise)$/.test(w))
    .map((w) => (w.length > 3 ? w.replace(/(?<!s)s$/, '') : w))

/** Names people use that no single title covers: the first one that fits the gym is taken. */
const CALLED: [RegExp, string[]][] = [
  [/^(back |barbell |full )*squats?$/, ['0043', '0770', '1760', '0413', '1685']],
  [/^(bodyweight |air )squats?$/, ['1685']],
  [/^(barbell |flat )*bench( press)?$/, ['0025']],
  [/^incline (barbell )?(bench )?press$/, ['0047', '0314', '1299']],
  [/^(standing |barbell |military |overhead |shoulder )+press$/, ['1456', '0091', '0405', '0603']],
  [/^landmine press$/, ['3545', '1299']],
  [/^chest press$/, ['0576', '2144', '0289']],
  [/^(conventional |barbell )*deadlifts?$/, ['0032']],
  [/^hip thrusts?$/, ['3562', '3523', '3236']],
  [/^(rear delt|reverse) fl(y|ies|ys)$/, ['0602', '0154', '0378', '0993']],
  [/^calf raises?$/, ['0605', '1372', '0417', '1373']],
  [/^(leg|hamstring) curls?$/, ['0586', '0599', '0582', '0339']],
  [/^shrugs?$/, ['0406', '0095']],
  [/^(reverse|rear) lunges?$/, ['0381', '0078']],
  [/^step-?ups?$/, ['0431']],
  [/^farmer'?s? (carry|walk)s?$/, ['2133']],
  [/^(rowing machine|rower)$/, ['1161']],
  [/^treadmill( walk)?$/, ['3666', '0685']],
]

const STAPLE = new Set(Object.values(STAPLES).flat())
const TITLES = new Map<string, Set<string>>()
const titleWords = (title: string) => {
  let t = TITLES.get(title)
  if (!t) {
    t = new Set(words(title))
    TITLES.set(title, t)
  }
  return t
}

/** How well a name fits an exercise, by its everyday or its catalogue name. 1 is the same words. */
const fit = (name: string[], id: string) =>
  Math.max(fitTitle(name, exTitle(id)), fitTitle(name, EX[id]?.n ?? ''))

function fitTitle(name: string[], title: string): number {
  const t = titleWords(title)
  const hit = name.filter((w) => t.has(w)).length
  if (!hit) return 0
  return hit / name.length - (t.size - hit) * 0.06
}

type Rules = { equipment: string[]; injuries: string[] }

/** The library exercise someone means by a name, among those their gym and body allow. */
export function findExercise(name: string, rules: Rules): string | null {
  const plain = name.toLowerCase().trim()
  const ok = (ex: Exercise) =>
    !rules.equipment.length || available(ex, rules.equipment, rules.injuries)
  const called = CALLED.find(([re]) => re.test(plain))?.[1].find((id) => EX[id] && ok(EX[id]))
  if (called) return called
  const want = words(name)
  if (!want.length) return null
  let best: string | null = null
  let top = 0.62
  for (const ex of Object.values(EX)) {
    const f = fit(want, ex.id)
    if (f <= 0.52) continue
    const score = f + (STAPLE.has(ex.id) ? 0.25 : 0)
    if (score > top && ok(ex)) {
      top = score
      best = ex.id
    }
  }
  return best
}

const weekdayOf = (s?: string) => {
  const t = s?.trim().slice(0, 3).toLowerCase()
  const i = WEEKDAYS.findIndex((d) => d.slice(0, 3).toLowerCase() === t)
  return i < 0 ? null : i
}
const idsOn = (w: Plan['week'], d: number): string[] =>
  [w[String(d)] ?? []].flat().filter((x) => x && x !== 'rest')

/** "6-8", "10", 12 → the numbers the training engine uses. */
export function readReps(
  r: string | number | undefined,
): Pick<RoutineEx, 'reps' | 'repsMin'> | null {
  const [a, b] = String(r ?? '')
    .split(/\D+/)
    .filter(Boolean)
    .map(Number)
  if (!a || a > 60) return null
  return b && b > a && b <= 60 ? { repsMin: a, reps: b } : { reps: a, repsMin: undefined }
}
export const doseOf = (e: RoutineEx) =>
  e.mode === 'cardio'
    ? `${e.min ?? 10} min`
    : e.mode === 'time'
      ? `${e.sets} × ${e.sec ?? 30} s`
      : `${e.sets} × ${e.repsMin && e.repsMin < e.reps ? `${e.repsMin} to ${e.reps}` : e.reps}`

let n = 0
const newRoutineId = () => `r${Date.now().toString(36)}${(n++).toString(36)}`
const clampSets = (x?: number) => Math.min(8, Math.max(1, Math.round(x || 3)))

/** Turns named exercises into plan rows; ones that cannot be found are reported. */
export function toRows(list: PlannedEx[], rules: Rules, S?: TrainingState) {
  const missing: string[] = []
  const rows: RoutineEx[] = []
  for (const x of list) {
    const id = findExercise(x.ex, rules)
    if (!id || rows.some((r) => r.id === id)) {
      if (!id) missing.push(x.ex)
      continue
    }
    const reps = readReps(x.reps) ?? { reps: 10 }
    rows.push({
      id,
      sets: clampSets(x.sets),
      weight: x.kg ?? S?.exWeights[id]?.w ?? 0,
      ...reps,
      ...('repsMin' in reps && reps.repsMin ? { prog: 'double' } : {}),
    })
  }
  return { rows, missing }
}

export function editPlan(S: TrainingState, ops: PlanOp[], rules: Rules): Edited {
  const plan: Plan = JSON.parse(JSON.stringify({ routines: S.routines, week: S.week }))
  const changes: Change[] = []
  const skipped: string[] = []
  const by = (id: string) => plan.routines.find((r) => r.id === id)
  const named = (name?: string) => {
    const t = name?.trim().toLowerCase()
    return t
      ? (plan.routines.find((r) => r.name.toLowerCase() === t) ??
          plan.routines.find(
            (r) => r.name.toLowerCase().includes(t) || t.includes(r.name.toLowerCase()),
          ))
      : undefined
  }
  const onDay = (day?: string): Routine[] => {
    const d = weekdayOf(day)
    if (d != null) return idsOn(plan.week, d).flatMap((id) => by(id) ?? [])
    const r = named(day)
    return r ? [r] : []
  }
  const dayName = (r: Routine) => {
    const on = MON_FIRST.filter((d) => idsOn(plan.week, d).includes(r.id)).map((d) => WEEKDAYS[d])
    return on.length ? on.join(' and ') : r.name
  }
  /** The row they mean: on that day first, then anywhere in the week. */
  const rowFor = (name: string, day?: string) => {
    const want = words(name)
    const id = findExercise(name, { equipment: [], injuries: [] })
    let best: { r: Routine; i: number; f: number } | null = null
    const today = onDay(day)
    for (const r of [...today, ...plan.routines.filter((x) => !today.includes(x))])
      r.ex.forEach((e, i) => {
        const f = (e.id === id ? 1.2 : fit(want, e.id)) + (today.includes(r) ? 0.3 : 0)
        if (f > 0.55 && (!best || f > best.f)) best = { r, i, f }
      })
    return best as { r: Routine; i: number } | null
  }

  for (const o of ops) {
    const miss = (what: string) => skipped.push(what)
    if (o.op === 'swap' || o.op === 'set' || o.op === 'remove') {
      const at = rowFor(o.ex, o.day)
      if (!at) {
        miss(`${o.ex} is not in your plan`)
        continue
      }
      const e = at.r.ex[at.i]
      const day = dayName(at.r)
      if (o.op === 'remove') {
        if (at.r.ex.length < 2) {
          miss(`${exTitle(e.id)} is the only exercise that day`)
          continue
        }
        at.r.ex.splice(at.i, 1)
        changes.push({ day, from: exTitle(e.id), why: o.why })
      } else if (o.op === 'swap') {
        const id = findExercise(o.to, rules)
        if (!id || id === e.id || at.r.ex.some((x) => x.id === id)) {
          miss(id ? `${exTitle(id)} is already there` : `${o.to} does not fit your gym or injuries`)
          continue
        }
        at.r.ex[at.i] = { ...e, id, weight: S.exWeights[id]?.w ?? 0 }
        changes.push({ day, from: exTitle(e.id), to: exTitle(id), why: o.why })
      } else {
        const next: RoutineEx = { ...e }
        if (o.sets) next.sets = clampSets(o.sets)
        const reps = readReps(o.reps)
        if (reps && !e.mode) Object.assign(next, reps, reps.repsMin ? { prog: 'double' } : {})
        if (o.kg != null && o.kg >= 0 && o.kg < 500) next.weight = o.kg
        const was = `${doseOf(e)}${next.weight !== e.weight && e.weight ? `, ${e.weight} kg` : ''}`
        const now = `${doseOf(next)}${next.weight !== e.weight ? `, ${next.weight} kg` : ''}`
        if (was === now) continue
        at.r.ex[at.i] = next
        changes.push({ day, from: `${exTitle(e.id)} ${was}`, to: now, why: o.why })
      }
    } else if (o.op === 'add') {
      const r = onDay(o.day)[0]
      const id = findExercise(o.ex, rules)
      if (!r || !id || r.ex.some((x) => x.id === id)) {
        miss(
          !r
            ? `There is no session on ${o.day}`
            : id
              ? `${exTitle(id)} is already there`
              : `${o.ex} does not fit your gym or injuries`,
        )
        continue
      }
      const [row] = toRows([{ ...o, ex: exTitle(id) }], rules, S).rows
      const e = { ...row, id }
      r.ex.push(e)
      changes.push({ day: dayName(r), to: `${exTitle(id)} ${doseOf(e)}`, why: o.why })
    } else {
      const d = weekdayOf(o.day)
      if (d == null) {
        miss(`${o.day} is not a day`)
        continue
      }
      const had = idsOn(plan.week, d)
      const was = had.map((id) => by(id)?.name).join(' and ') || 'Rest'
      if (o.op === 'rest') {
        if (!had.length) continue
        delete plan.week[String(d)]
        changes.push({ day: WEEKDAYS[d], from: was, to: 'Rest', why: o.why })
      } else if (o.op === 'move') {
        const to = weekdayOf(o.to)
        if (to == null || to === d || !had.length) {
          miss(`Nothing to move from ${o.day}`)
          continue
        }
        // Whatever was there goes the other way, so no session is lost.
        const other = plan.week[String(to)]
        const swapped = idsOn(plan.week, to).length > 0
        plan.week[String(to)] = plan.week[String(d)]
        if (swapped) plan.week[String(d)] = other
        else delete plan.week[String(d)]
        changes.push({ day: was, from: WEEKDAYS[d], to: WEEKDAYS[to], why: o.why })
      } else if (o.op === 'repeat') {
        const r = named(o.session)
        if (!r) {
          miss(`There is no session called ${o.session}`)
          continue
        }
        if (had.includes(r.id)) continue
        plan.week[String(d)] = r.id
        changes.push({ day: WEEKDAYS[d], from: was, to: r.name, why: o.why })
      } else {
        const { rows, missing } = toRows(o.ex, rules, S)
        for (const m of missing) miss(`${m} does not fit your gym or injuries`)
        if (!rows.length) continue
        const r: Routine = { id: newRoutineId(), name: o.session.slice(0, 40), ex: rows }
        plan.routines.push(r)
        plan.week[String(d)] = r.id
        changes.push({ day: WEEKDAYS[d], from: was, to: r.name, why: o.why })
      }
    }
  }
  return { plan, changes, skipped }
}

/** The week in seven words, Monday first, for the strip that compares now and new. */
export const weekOf = (p: Plan) =>
  MON_FIRST.map((d) => ({
    day: d,
    name: idsOn(p.week, d)
      .map((id) => p.routines.find((r) => r.id === id)?.name)
      .filter(Boolean)
      .join(' + '),
  }))

/** The plan as the coach reads it. */
export const planInWords = (S: TrainingState) =>
  MON_FIRST.flatMap((d) =>
    idsOn(S.week, d).flatMap((id) => {
      const r = S.routines.find((x) => x.id === id)
      return r
        ? [
            {
              day: WEEKDAYS[d],
              session: r.name,
              minutes: estimateMinutes(r),
              exercises: r.ex.map(
                (e) => `${exTitle(e.id)} ${doseOf(e)}${e.weight ? ` at ${e.weight} kg` : ''}`,
              ),
            },
          ]
        : []
    }),
  )
