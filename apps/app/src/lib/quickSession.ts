import type { RoutineEx, TrainingState } from '@/stores/training'
import {
  ALL_ITEM_IDS,
  candidates,
  estimateMinutes,
  type PlanInput,
  SLOT_INFO,
  type Slot,
  slotOf,
} from './plan'
import { newRow } from './session'

/*
 * "Something for back and biceps, only dumbbells" → a session. Read on the phone, so it is instant
 * and works without AI: which muscles, what equipment, how long. Exercises come from the same
 * ranked lists as the weekly plan, and weights from what was lifted before.
 */

const MUSCLES: { re: RegExp; name: string; slots: Slot[] }[] = [
  {
    re: /\bpush\b/,
    name: 'Push',
    slots: ['h-push', 'v-push', 'incline-push', 'lateral-raise', 'triceps', 'fly'],
  },
  {
    re: /\bpull\b/,
    name: 'Pull',
    slots: ['v-pull', 'h-pull', 'rear-delt', 'biceps', 'h-pull', 'biceps'],
  },
  {
    re: /\bupper( body)?\b/,
    name: 'Upper body',
    slots: ['h-push', 'h-pull', 'v-push', 'v-pull', 'biceps', 'triceps', 'lateral-raise'],
  },
  {
    re: /\b(full|whole|total)[ -]?body\b|\beverything\b/,
    name: 'Full body',
    slots: ['squat', 'h-push', 'h-pull', 'hinge', 'v-push', 'core-flex', 'biceps'],
  },
  {
    re: /\bchest|pecs?\b/,
    name: 'Chest',
    slots: ['h-push', 'incline-push', 'fly', 'dip', 'h-push'],
  },
  {
    re: /\bback\b(?! ?(pain|hurts|ache))|\blats?\b/,
    name: 'Back',
    slots: ['v-pull', 'h-pull', 'h-pull', 'rear-delt', 'v-pull'],
  },
  {
    re: /\bshoulders?\b(?! ?(pain|hurts?|ache))|\bdelts?\b/,
    name: 'Shoulders',
    slots: ['v-push', 'lateral-raise', 'rear-delt', 'lateral-raise'],
  },
  { re: /\barms?\b/, name: 'Arms', slots: ['biceps', 'triceps', 'biceps', 'triceps'] },
  { re: /\bbiceps?\b|\bcurls?\b/, name: 'Biceps', slots: ['biceps', 'biceps', 'biceps'] },
  { re: /\btriceps?\b/, name: 'Triceps', slots: ['triceps', 'dip', 'triceps'] },
  {
    re: /\blegs?\b|\blower( body)?\b/,
    name: 'Legs',
    slots: ['squat', 'hinge', 'lunge', 'ham-curl', 'quad-iso', 'calf'],
  },
  {
    re: /\bquads?\b|\bthighs?\b/,
    name: 'Quads',
    slots: ['squat', 'leg-press', 'quad-iso', 'lunge'],
  },
  { re: /\bhams?(trings?)?\b/, name: 'Hamstrings', slots: ['hinge', 'ham-curl', 'ham-curl'] },
  {
    re: /\bglutes?\b|\bbooty\b|\bhips?\b/,
    name: 'Glutes',
    slots: ['glute', 'hinge', 'lunge', 'glute'],
  },
  { re: /\bcal(f|ves)\b/, name: 'Calves', slots: ['calf', 'calf'] },
  {
    re: /\bcore\b|\babs?\b|\bstomach\b|\bbelly\b/,
    name: 'Core',
    slots: ['core-flex', 'core-anti', 'core-flex', 'carry'],
  },
  { re: /\bcardio\b|\bconditioning\b|\bfat burn/, name: 'Cardio', slots: ['cardio', 'cardio'] },
]

const HOME = ['bodyweight', 'mat']
const KIT: { re: RegExp; ids: (all: string[]) => string[] }[] = [
  { re: /\bdumb ?bells?\b/, ids: (all) => all.filter((i) => /dumbbell|bench/.test(i)) },
  { re: /\bkettle ?bells?\b/, ids: (all) => all.filter((i) => /kettlebell/.test(i)) },
  { re: /\bbar ?bells?\b/, ids: (all) => all.filter((i) => /barbell|rack|bench|plate/.test(i)) },
  { re: /\bcables?\b/, ids: (all) => all.filter((i) => /cable|pulldown|row/.test(i)) },
  { re: /\bbands?\b/, ids: (all) => all.filter((i) => /band/.test(i)) },
  {
    re: /\bmachines?\b/,
    ids: (all) => all.filter((i) => !/dumbbell|barbell|kettlebell|band/.test(i)),
  },
]
const NO_KIT =
  /\b(no|without( any)?) (equipment|gym|weights|machines?)\b|\bbody ?weight\b|\bat home\b|\bhotel\b|\bcalisthenics\b/

export interface Asked {
  name: string
  slots: Slot[]
  minutes?: number
  equipment?: string[]
  /** Nothing in the words named a muscle. */
  open: boolean
}

export function readAsk(text: string, equipment: string[]): Asked {
  const t = text.toLowerCase()
  const min = t.match(/(\d{2,3})\s*(?:-| )?\s*(?:min|minutes|mins)\b/)
  const hour = /\b(an|one|1) hour\b/.test(t) ? 60 : /\bhalf an hour\b/.test(t) ? 30 : undefined
  const hit = MUSCLES.filter((m) => m.re.test(t))
  // One of each in turn, so "back and biceps" is both and not all back first.
  const slots: Slot[] = []
  for (let i = 0; i < 7; i++) for (const m of hit) if (m.slots[i]) slots.push(m.slots[i])
  const all = equipment.length ? equipment : ALL_ITEM_IDS
  const kits = KIT.filter((k) => k.re.test(t))
  const kit = NO_KIT.test(t)
    ? all.filter((i) => HOME.some((h) => i.includes(h)))
    : kits.length
      ? [...new Set(kits.flatMap((k) => k.ids(ALL_ITEM_IDS)))]
      : undefined
  return {
    name: hit.length
      ? hit
          .slice(0, 3)
          .map((m, i) => (i ? m.name.toLowerCase() : m.name))
          .join(hit.length > 2 ? ', ' : ' and ')
      : 'Quick session',
    slots,
    minutes: min ? Number(min[1]) : hour,
    equipment: kit,
    open: !hit.length,
  }
}

/** Slots for "surprise me": the muscles that have rested longest. */
export function freshSlots(fatigue: Record<string, number>): Slot[] {
  const of: [Slot, string[]][] = [
    ['squat', ['quadriceps', 'gluteal']],
    ['h-push', ['chest', 'triceps']],
    ['h-pull', ['upper-back', 'biceps']],
    ['hinge', ['hamstring', 'gluteal']],
    ['v-push', ['deltoids', 'triceps']],
    ['v-pull', ['upper-back', 'biceps']],
    ['core-flex', ['abs']],
  ]
  const load = ([, ms]: [Slot, string[]]) => Math.max(...ms.map((m) => fatigue[m] ?? 0))
  return of
    .map((x, i) => ({ x, k: load(x) + i * 0.02 }))
    .sort((a, b) => a.k - b.k)
    .map(({ x }) => x[0])
}

export function buildSession(
  slots: Slot[],
  minutes: number,
  input: PlanInput,
  S: TrainingState,
): RoutineEx[] {
  const rows: RoutineEx[] = []
  const used = new Set<string>()
  // Big lifts first, whatever order they were named in.
  const order = [...slots].sort(
    (a, b) => Number(SLOT_INFO[b].compound) - Number(SLOT_INFO[a].compound),
  )
  for (const slot of order) {
    const id = candidates(slot, input).find((x) => !used.has(x))
    if (!id) continue
    const row = newRow(id, S)
    if (estimateMinutes({ ex: [...rows, row] }) > minutes + 3) {
      if (rows.length >= 2) continue
      row.sets = 2
    }
    used.add(id)
    rows.push(row)
  }
  // Time left over goes into more sets of what is there, big lifts first.
  for (let i = 0; i < rows.length * 2; i++) {
    const r = rows[i % rows.length]
    if (r.mode || r.sets >= 5) continue
    r.sets++
    if (estimateMinutes({ ex: rows }) > minutes + 1) {
      r.sets--
      break
    }
  }
  return rows
}

/** Makes a session fit the time: small lifts lose sets first, then leave. Spare time adds sets. */
export function fitTo(list: RoutineEx[], minutes: number): RoutineEx[] {
  let rows = list.map((r) => ({ ...r }))
  const est = () => estimateMinutes({ ex: rows })
  const small = (r: RoutineEx) => !SLOT_INFO[slotOf(r.id)]?.compound
  for (let n = 0; n < 40 && est() > minutes + 3; n++) {
    const cut =
      rows.findLast((r) => small(r) && r.sets > 2) ?? rows.findLast((r) => !r.mode && r.sets > 3)
    if (cut) cut.sets--
    else if (rows.length > 2) rows = rows.filter((r) => r !== (rows.findLast(small) ?? rows.at(-1)))
    else break
  }
  for (let n = 0; n < 40 && est() < minutes - 4; n++) {
    const grow = rows.filter((r) => r.mode !== 'cardio' && r.sets < 5)
    if (!grow.length) break
    grow.reduce((a, b) => (b.sets < a.sets ? b : a)).sets++
  }
  return rows
}
