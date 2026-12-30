'use client'

import { BottomSheet, Icon, IconButton, PillButton } from '@syntropy/ui'
import Link from 'next/link'
import { useEffect, useMemo, useState } from 'react'
import { ExerciseMedia } from '@/components/ExerciseMedia'
import { exTitle } from '@/lib/ex'
import { aboutEx, findExercises, GROUPS, type Group, swapsFor } from '@/lib/library'
import { planInput } from '@/lib/planApply'
import { useDictation } from '@/lib/useDictation'
import { useProfile, useTraining } from '@/stores'

/** Finding an exercise by name or muscle, with a moving picture of each. For a swap, what fits first. */
export function PickExercise({
  open,
  swap,
  not = [],
  onClose,
  onPick,
}: {
  open: boolean
  /** The exercise being replaced. */
  swap?: string | null
  /** Already in the session. */
  not?: string[]
  onClose: () => void
  onPick: (id: string) => void
}) {
  const S = useTraining((t) => t.S)
  const profile = useProfile()
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<Group | null>(null)
  const [all, setAll] = useState(false)
  const [limit, setLimit] = useState(30)
  const mic = useDictation(q, setQ)
  useEffect(() => {
    if (!open) return
    setQ('')
    setGroup(null)
    setLimit(30)
  }, [open])
  const list = useMemo(() => {
    if (!open) return []
    if (swap && !q.trim() && !group) return swapsFor(swap, planInput(profile), not)
    return findExercises({ q, group, kit: all ? null : planInput(profile).equipment }, S)
  }, [open, swap, q, group, all, S, profile, not])

  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title={swap ? `Instead of ${exTitle(swap)}` : 'Add an exercise'}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        <label
          className="sy-glass"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 52,
            padding: '0 4px 0 14px',
            borderRadius: 'var(--sq-18)',
          }}
        >
          <Icon name="search" size={18} style={{ color: 'var(--sy-ink-soft)' }} />
          <span className="sy-sr-only">Search exercises</span>
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value)
              setLimit(30)
            }}
            placeholder={mic.on ? 'Listening…' : 'Bench, squat, curl…'}
            autoComplete="off"
            style={{
              flexGrow: 1,
              minWidth: 0,
              height: 44,
              border: 0,
              outline: 'none',
              background: 'transparent',
              font: 'inherit',
              fontSize: 15,
              color: '#FFFFFF',
            }}
          />
          <IconButton
            icon={mic.on ? 'stop' : 'mic'}
            label={mic.on ? 'Stop listening' : 'Say the exercise'}
            variant="plain"
            onClick={() => void mic.toggle()}
          />
        </label>
        <div
          className="hide-scroll"
          role="group"
          aria-label="Muscles"
          style={{ display: 'flex', gap: 6, overflowX: 'auto' }}
        >
          {GROUPS.map((g) => {
            const on = g.value === group
            return (
              <button
                key={g.value}
                type="button"
                aria-pressed={on}
                onClick={() => {
                  setGroup(on ? null : g.value)
                  setLimit(30)
                }}
                style={{
                  height: 44,
                  padding: '0 15px',
                  borderRadius: 22,
                  font: 'inherit',
                  fontSize: 13.5,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  background: on ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                  color: on ? '#0A0A0A' : '#FFFFFF',
                  border: '1px solid rgba(255,255,255,0.1)',
                }}
              >
                {g.label}
              </button>
            )
          })}
        </div>
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '46dvh',
            overflowY: 'auto',
          }}
        >
          {list.slice(0, limit).map((id, i) => (
            <div
              key={id}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) 44px',
                alignItems: 'center',
                borderTop: i ? '1px solid rgba(255,255,255,0.07)' : undefined,
              }}
            >
              <button
                type="button"
                onClick={() => onPick(id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  minHeight: 72,
                  padding: 0,
                  border: 0,
                  background: 'transparent',
                  textAlign: 'left',
                  font: 'inherit',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                <ExerciseMedia exId={id} size={56} />
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                  <span style={{ fontSize: 15, letterSpacing: '-0.01em' }}>{exTitle(id)}</span>
                  <span style={{ fontSize: 12.5, color: 'var(--sy-ink-soft)' }}>
                    {not.includes(id) ? 'Already in this session' : aboutEx(id)}
                  </span>
                </span>
              </button>
              <Link
                href={`/exercise/guide/?ex=${id}`}
                aria-label={`How to do ${exTitle(id)}`}
                style={{
                  width: 44,
                  height: 44,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#FFD98A',
                }}
              >
                <Icon name="play" size={18} />
              </Link>
            </div>
          ))}
          {!list.length ? (
            <p style={{ margin: '14px 4px', fontSize: 14, color: 'var(--sy-ink-mid)' }}>
              Nothing found{all ? '.' : ' for the equipment in your gym.'}
            </p>
          ) : null}
          {list.length > limit ? (
            <PillButton variant="ghost" height={44} onClick={() => setLimit(limit + 40)}>
              Show more
            </PillButton>
          ) : null}
        </div>
        <PillButton variant="ghost" height={44} fontSize={13.5} onClick={() => setAll(!all)}>
          {all ? 'Only what my gym has' : 'Show every exercise'}
        </PillButton>
      </div>
    </BottomSheet>
  )
}
