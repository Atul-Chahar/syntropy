'use client'

import type { CoachAction } from '@syntropy/ai'
import { GlassCard, Icon, PillButton, Segmented } from '@syntropy/ui'
import { useMemo, useState } from 'react'
import { estimateMinutes } from '@/lib/plan'
import { buildPlan, putPlan, rulesOf, setupFrom } from '@/lib/planApply'
import { type Change, doseOf, editPlan, type Plan, weekOf } from '@/lib/planEdit'
import { exTitle } from '@/lib/training'
import { success } from '@/platform/haptics'
import { toast, useProfile, useTraining } from '@/stores'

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
      <GlassCard
        radius={20}
        padding="13px 16px"
        style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: 14 }}
      >
        <Icon name={state === 'used' ? 'check' : 'close'} size={17} />
        {state === 'used' ? 'You are using this plan' : 'You kept your plan'}
      </GlassCard>
    )
  if (!made) return null
  const { now, next, changes, skipped, setup } = made
  const shown = weekOf(tab === 'new' ? next : now)
  const before = weekOf(now)
  const line = { fontSize: 12.5, lineHeight: 1.45, color: 'var(--sy-ink-mid)' }

  const use = () => {
    const undo = putPlan(next, setup)
    success()
    onAnswer('used')
    toast('Your plan is changed', { icon: 'check', action: { label: 'Undo', run: undo } })
  }

  return (
    <GlassCard
      tone="crimson"
      as="section"
      aria-label="Suggested plan"
      radius={26}
      padding={16}
      style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
    >
      {now.routines.length ? (
        <Segmented
          label="Compare plans"
          fill
          options={[
            { value: 'now', label: 'Now' },
            { value: 'new', label: 'New' },
          ]}
          value={tab}
          onChange={setTab}
        />
      ) : null}
      <ol
        aria-label={tab === 'new' ? 'The new week' : 'Your week now'}
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0,1fr))',
          gap: 4,
        }}
      >
        {shown.map((d, i) => {
          const fresh =
            tab === 'new' && !!now.routines.length && !!d.name && d.name !== before[i].name
          return (
            <li
              key={d.day}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
                fontSize: 10.5,
                color: 'var(--sy-ink-soft)',
              }}
            >
              <span className="sy-mono" aria-hidden="true">
                {LETTER[i]}
              </span>
              <span
                style={{
                  width: '100%',
                  height: 38,
                  padding: '0 3px',
                  boxSizing: 'border-box',
                  borderRadius: 'var(--sq-10)',
                  display: 'grid',
                  placeItems: 'center',
                  textAlign: 'center',
                  lineHeight: 1.1,
                  overflow: 'hidden',
                  color: fresh ? '#0A0A0A' : '#FFFFFF',
                  background: fresh
                    ? '#FFFFFF'
                    : d.name
                      ? 'rgba(255,255,255,0.16)'
                      : 'rgba(255,255,255,0.05)',
                }}
              >
                {d.name ? d.name.split(/[\s:,]/)[0].slice(0, 6) : ''}
                <span className="sy-sr-only">
                  {d.day}: {d.name || 'rest'}
                </span>
              </span>
            </li>
          )
        })}
      </ol>
      <ul
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          display: 'flex',
          flexDirection: 'column',
          gap: 11,
        }}
      >
        {changes.map((c, i) => (
          <li key={i} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
            <span
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                gap: 6,
                fontSize: 14.5,
              }}
            >
              {c.from ? <s style={{ color: 'var(--sy-ink-soft)' }}>{c.from}</s> : null}
              {c.from && c.to ? <Icon name="chevronRight" size={13} /> : null}
              {c.to ? <span>{c.to}</span> : null}
            </span>
            <span style={line}>
              {c.day}
              {c.why ? `. ${c.why.replace(/\.$/, '')}.` : ''}
            </span>
          </li>
        ))}
        {all
          ? next.routines
              .filter((r) => Object.values(next.week).flat().includes(r.id))
              .map((r) => (
                <li key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 14.5 }}>
                    {r.name}, about {estimateMinutes(r)} min
                  </span>
                  <span style={line}>
                    {r.ex
                      .map((e) => `${exTitle(e.id)} ${doseOf(e).replace(' × ', '×')}`)
                      .join(', ')}
                  </span>
                </li>
              ))
          : null}
      </ul>
      {skipped.length ? (
        <p style={{ margin: 0, ...line }}>Left out: {skipped.join('. ')}.</p>
      ) : null}
      <button
        type="button"
        onClick={() => setAll(!all)}
        style={{
          alignSelf: 'flex-start',
          minHeight: 44,
          margin: '-8px 0',
          padding: 0,
          border: 0,
          background: 'transparent',
          font: 'inherit',
          fontSize: 13.5,
          color: '#FFD98A',
          cursor: 'pointer',
        }}
      >
        {all ? 'Show less' : 'Show every exercise'}
      </button>
      <div style={{ display: 'flex', gap: 8 }}>
        <PillButton
          height={48}
          block
          onClick={use}
          style={{ background: '#FFFFFF', color: '#0A0A0A', boxShadow: 'none' }}
        >
          Use this plan
        </PillButton>
        <PillButton variant="outline" height={48} onClick={() => onAnswer('kept')}>
          {now.routines.length ? 'Keep mine' : 'Not now'}
        </PillButton>
      </div>
    </GlassCard>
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
