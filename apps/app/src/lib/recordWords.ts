import { success } from '@/platform/haptics'
import { toast } from '@/stores'
import type { SetRow, TrainingState } from '@/stores/training'
import { exTitle } from './ex'
import { fmtRecord, HEADLINE, liveRecords, type RecordEvent, type RecordMoment } from './records'

const n = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1))

/** What a record was, said plainly: "Heaviest, 82.5 kg for 5". */
export function recordWords(e: Pick<RecordEvent, 'kind' | 'value' | 'set'>): string {
  const set = e.set ? `${n(e.set.w)} kg for ${e.set.r}` : ''
  if (e.kind === 'weight') return `Heaviest, ${set || fmtRecord('weight', e.value)}`
  if (e.kind === 'e1rm') return `Strongest, ${set || fmtRecord('e1rm', e.value)}`
  if (e.kind === 'reps') return `Most reps, ${e.value}`
  return `Most lifted in a session, ${fmtRecord('volume', e.value)}`
}

/** "Two new bests" */
export function bestsLine(moments: RecordMoment[]): string {
  const k = moments.length
  const word = ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six'][k] ?? String(k)
  return `${word} new ${k === 1 ? 'best' : 'bests'}`
}

/** Called as a set is ticked off: when it breaks a record, says so once, quietly. */
export function announceRecords(S: TrainingState, exId: string, sets: SetRow[], index: number) {
  const live = liveRecords(S, exId, sets, index)
  if (!live.length) return false
  const top = [...live].sort((a, b) => HEADLINE.indexOf(a.kind) - HEADLINE.indexOf(b.kind))[0]
  const set = sets[index]
  const name = exTitle(exId).toLowerCase()
  toast(
    top.kind === 'weight'
      ? `Your heaviest ${name} yet`
      : top.kind === 'reps'
        ? `Your most reps of ${name}, ${top.value}`
        : top.kind === 'e1rm'
          ? `Your strongest ${name} yet, ${n(set.w)} for ${set.r}`
          : `Your most ${name} in one session`,
    { icon: 'trophy' },
  )
  success()
  return true
}
