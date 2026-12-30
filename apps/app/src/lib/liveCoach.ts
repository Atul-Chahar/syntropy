import type { Entry, SetRow, TrainingState } from '@/stores/training'
import { liveRecords, type RecordKind } from './records'
import { entryMode, isWarmup, setText } from './session'
import { fmtW, isBwExercise, prevFor } from './training'

/*
 * What the coach says next to the set in front of you. Short, from the numbers, and only one
 * thing: the reason for the weight, what the set would mean, or what to change.
 */

const BEST: Record<RecordKind, string> = {
  weight: 'the heaviest you have lifted',
  e1rm: 'your strongest set yet',
  reps: 'the most reps you have done',
  volume: 'your biggest session of this lift',
} as Record<RecordKind, string>

/** What the previous sets of the same number were, warm-ups matched with warm-ups. */
export function lastTime(S: TrainingState, e: Entry): (SetRow | undefined)[] {
  const prev = prevFor(S, e.id)
  const warm = prev.filter(isWarmup)
  const work = prev.filter((s) => !isWarmup(s))
  let w = 0
  let k = 0
  return e.sets.map((s) => (isWarmup(s) ? warm[w++] : work[k++]))
}

export function coachLine(S: TrainingState, e: Entry, si: number): string {
  const row = e.sets[si]
  const mode = entryMode(e)
  const bw = isBwExercise(e.id)
  if (!row) return 'That is this one done. Nice work.'
  if (isWarmup(row)) return 'Warm-up. Slow and easy, feel the movement.'
  if (mode === 'cardio') return 'You should be able to say a short sentence while you go.'
  const before = e.sets.slice(0, si).filter((s) => s.done && !isWarmup(s))
  const last = before.at(-1)
  const prev = lastTime(S, e)[si]
  if (mode === 'time') {
    if (prev?.sec && (row.sec ?? 0) > prev.sec)
      return `${prev.sec} s last time. A little longer now.`
    return 'Breathe the whole way. Stop when your shape goes, not when it burns.'
  }
  if (last && last.r < row.r - 1 && last.w === row.w && !bw)
    return `You got ${last.r} last set. Aim for ${last.r} again, or take a little off.`
  if (last?.rpe === 10) return 'That one took everything. Rest a bit longer, or take a little off.'
  const kinds = liveRecords(
    S,
    e.id,
    e.sets.map((s, i) => (i === si ? { ...s, done: true } : s)),
    si,
  ).map((r) => r.kind)
  const top = (['weight', 'e1rm', 'reps'] as RecordKind[]).find((k) => kinds.includes(k))
  if (top) {
    // The plan raised it: say why. They raised it themselves, by a lot: a word of care.
    const planned = e.plan?.weight ?? e.target?.weight ?? 0
    if (prev && prev.w > 0 && row.w > prev.w) {
      if (row.w <= planned)
        return `You finished every set at ${fmtW(prev.w)} kg, so today it is ${fmtW(row.w)}. That would be ${BEST[top]}.`
      if (row.w > prev.w * 1.12) return 'That is a big jump. Only if the last set felt easy.'
    }
    return `This would be ${BEST[top]}.`
  }
  const kind = e.plan?.kind
  if (!before.length && prev) {
    if (row.w > prev.w && prev.w > 0)
      return `You finished every set at ${fmtW(prev.w)} kg, so today it is ${fmtW(row.w)}.`
    if (row.w < prev.w && kind === 'deload')
      return `${fmtW(prev.w)} kg had stalled. A step back now, past it soon.`
    if (row.r > prev.r) return `${setText(prev, mode, bw)} last time. One more rep is enough.`
    return `Same as last time. Move it better, then we go up.`
  }
  if (!prev && !before.length)
    return bw
      ? 'First time. Stop with two reps still in you.'
      : 'First time. Pick a weight you could lift 12 times.'
  const left = e.sets.slice(si).filter((s) => !s.done).length
  if (left === 1) return 'Last one. Finish it cleanly.'
  if (last?.rpe && last.rpe <= 7) return 'That looked easy. Add a little if you like.'
  return 'Same again. Leave one or two reps in you.'
}

/** "Next, 70 kg for 8." */
export function nextLine(e: Entry, si: number): string {
  const row = e.sets[si]
  const mode = entryMode(e)
  if (mode === 'cardio') return `${row.min ?? 0} minutes`
  if (mode === 'time') return `hold for ${row.sec ?? 0} seconds`
  if (isBwExercise(e.id) && row.w <= 0) return `${row.r} reps`
  return `${fmtW(row.w)} kg for ${row.r}`
}
