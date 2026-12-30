'use client'

import { type AiClient, type CoachAction, coachReply, parseActions } from '@syntropy/ai'
import { useProfile, useTraining } from '@/stores'
import type { TrainingState } from '@/stores/training'
import { withAi } from './ai'
import { buildCoachContext } from './coachContext'
import { rulesOf, setupFrom } from './planApply'
import { type Change, editPlan, type Plan, planInWords, toRows } from './planEdit'

export type DraftTalk =
  | { ok: true; plan: Plan; changes: Change[]; say: string }
  /** They asked for a different plan altogether: what to build it from. */
  | { ok: true; setup: ReturnType<typeof setupFrom>; say: string }
  | { ok: false; message: string }

/**
 * Talking about a plan that is still on the table: "no barbells", "shorter Fridays", "swap the
 * lunges". The coach sees the draft in place of the saved plan, and answers with the same edits
 * it uses in chat, which are applied to the draft only.
 */
export async function talkDraft(
  ask: string,
  draft: Plan,
  about: 'plan' | 'session',
  signal?: AbortSignal,
): Promise<DraftTalk> {
  const profile = useProfile.getState()
  const S: TrainingState = {
    ...useTraining.getState().S,
    routines: draft.routines,
    week: draft.week,
  }
  const rules = rulesOf(profile)
  const ctx = { ...buildCoachContext(), plan: planInWords(S) }
  const lead =
    about === 'plan'
      ? 'I am looking at the plan in CONTEXT before I save it. Change it like this, with a plan action (or plan_new when I ask for something quite different):'
      : 'I am building the single session in CONTEXT. Change it like this, with a plan action that uses its name as the day, or a workout action with the whole new list:'
  const r = await withAi('chat', async ({ client, model }: { client: AiClient; model: string }) => {
    let all = ''
    for await (const bit of coachReply(
      client,
      model,
      ctx,
      [{ role: 'user', text: `${lead} ${ask}` }],
      signal,
    ))
      all += bit
    return all
  })
  if (!r.ok) return { ok: false, message: r.message }
  const { text, actions } = parseActions(r.value, new Set())
  const say = text.split('\n')[0]?.replace(/\*\*/g, '').slice(0, 220) ?? ''
  const of = <T extends CoachAction['type']>(t: T) =>
    actions.find((a): a is Extract<CoachAction, { type: T }> => a.type === t)
  const plan = of('plan')
  if (plan) {
    const e = editPlan(S, plan.ops, rules)
    if (e.changes.length) return { ok: true, plan: e.plan, changes: e.changes, say }
  }
  const one = of('workout')
  if (one && about === 'session') {
    const { rows } = toRows(one.ex, rules, S)
    if (rows.length)
      return {
        ok: true,
        plan: { routines: [{ ...draft.routines[0], ex: rows }], week: draft.week },
        changes: [],
        say,
      }
  }
  const fresh = of('plan_new')
  if (fresh) return { ok: true, setup: setupFrom(fresh, profile), say }
  return { ok: false, message: say || 'I did not get that. Say it another way?' }
}
