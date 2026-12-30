'use client'

import type { CoachAction } from '@syntropy/ai'
import { Button, Icon, Panel, Seg } from '@syntropy/ui/kit'
import { useMemo, useState } from 'react'
import { estimateMinutes } from '@/lib/plan'
import { buildPlan, putPlan, rulesOf, setupFrom } from '@/lib/planApply'
import { type Change, doseOf, editPlan, type Plan, weekOf } from '@/lib/planEdit'
import { exTitle } from '@/lib/training'
import { success } from '@/platform/haptics'
import { toast, useProfile, useTraining } from '@/stores'
import s from './PlanChange.module.css'

type PlanAction = Extract<CoachAction, { type: 'plan' | 'plan_new' }>
const LETTER = 'MTWTFSS'

/** The coach's proposal next to the plan as it is. Nothing changes until it is accepted. */
export function PlanChange({
  action,
  state,
  onAnswer,
}: {
  action: PlanAction
  state?: 'used' | 'kept'
  onAnswer: (a: 'used' | 'kept') => void
}) {
  const [tab, setTab] = useState<'now' | 'new'>('new')
  const [all, setAll] = useState(false)
  const made = useProposal(action, !state)

  if (state)
    return (
      <Panel className={s.done}>
        <Icon name={state === 'used' ? 'check' : 'close'} size={20} stroke={2.6} />
        {state === 'used' ? 'You are using this plan' : 'You kept your plan'}
      </Panel>
    )
  if (!made) return null
  const { now, next, changes, skipped, setup } = made
  const shown = weekOf(tab === 'new' ? next : now)
  const other = weekOf(now)

  const use = () => {
    const undo = putPlan(next, setup)
    success()
    onAnswer('used')
    toast('Your plan is changed', { action: { label: 'Undo', run: undo } })
  }

  return (
    <Panel className={s.card}>
      {now.routines.length ? (
        <Seg
          label="Compare plans"
          options={[
            { value: 'now', label: 'Now' },
            { value: 'new', label: 'New' },
          ]}
          value={tab}
          onChange={setTab}
        />
      ) : null}
      <ol className={s.week} aria-label={tab === 'new' ? 'The new week' : 'Your week now'}>
        {shown.map((d, i) => (
          <li key={d.day}>
            <span aria-hidden="true">{LETTER[i]}</span>
            <b
              data-off={d.name ? undefined : ''}
              data-new={
                tab === 'new' && now.routines.length && d.name && d.name !== other[i].name
                  ? ''
                  : undefined
              }
            >
              {d.name || <span className="k-sr">Rest</span>}
            </b>
          </li>
        ))}
      </ol>
      <ul className={s.list}>
        {changes.map((c, i) => (
          <li key={i}>
            <span className={s.swap}>
              {c.from ? <s>{c.from}</s> : null}
              {c.from && c.to ? <Icon name="chevronRight" size={15} stroke={2.6} /> : null}
              {c.to ? <span>{c.to}</span> : null}
            </span>
            <small>
              {c.day}
              {c.why ? `. ${c.why.replace(/\.$/, '')}.` : ''}
            </small>
          </li>
        ))}
        {all
          ? next.routines
              .filter((r) => Object.values(next.week).flat().includes(r.id))
              .map((r) => (
                <li key={r.id}>
                  <span className={s.swap}>
                    {r.name}, about {estimateMinutes(r)} min
                  </span>
                  <small>
                    {r.ex
                      .map((e) => `${exTitle(e.id)} ${doseOf(e).replace(' × ', '×')}`)
                      .join(', ')}
                  </small>
                </li>
              ))
          : null}
      </ul>
      {skipped.length ? <p className="k-small k-2">Left out: {skipped.join('. ')}.</p> : null}
      <Button
        kind="plain"
        size="s"
        onClick={() => setAll(!all)}
        style={{ alignSelf: 'flex-start' }}
      >
        {all ? 'Show less' : 'Show every exercise'}
      </Button>
      <div className={s.foot}>
        <Button kind="solid" grow onClick={use}>
          Use this plan
        </Button>
        <Button onClick={() => onAnswer('kept')}>
          {now.routines.length ? 'Keep mine' : 'Not now'}
        </Button>
      </div>
    </Panel>
  )
}

/** Works the action out against today's plan. Null when nothing in it can be done. */
function useProposal(action: PlanAction, on: boolean) {
  const S = useTraining((t) => t.S)
  const profile = useProfile()
  return useMemo(() => {
    if (!on) return null
    const now: Plan = { routines: S.routines, week: S.week }
    if (action.type === 'plan') {
      const e = editPlan(S, action.ops, rulesOf(profile))
      return e.changes.length
        ? { now, next: e.plan, changes: e.changes, skipped: e.skipped, setup: undefined }
        : null
    }
    const setup = setupFrom(action, profile)
    const next = buildPlan(setup, S)
    const count = (p: Plan) => weekOf(p).filter((d) => d.name).length
    const mins = (p: Plan) =>
      Math.round(
        p.routines.reduce((a, r) => a + estimateMinutes(r), 0) / Math.max(1, p.routines.length),
      )
    const changes: Change[] = [
      {
        day: action.why?.replace(/\.$/, '') || 'Built for your goal, your gym and your time',
        from: now.routines.length ? `${count(now)} days, ${mins(now)} min` : undefined,
        to: `${count(next)} days, about ${mins(next)} min`,
      },
    ]
    return { now, next, changes, skipped: [] as string[], setup }
  }, [S, profile, action, on])
}
