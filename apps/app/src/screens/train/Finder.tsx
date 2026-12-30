'use client'

import { registerCustom } from '@syntropy/core/exercises'
import { Button, Chips, Empty, Field, Icon, List, Row, Sheet } from '@syntropy/ui/kit'
import { type ReactNode, useDeferredValue, useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { ExThumb } from '@/components/ExThumb'
import type { Exercise } from '@/lib/ex'
import { aboutEx, findExercises, GROUPS, type Group, swapsFor } from '@/lib/library'
import { planInput } from '@/lib/planApply'
import { exTitle } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { useProfile, useTraining } from '@/stores'
import s from './Finder.module.css'

const KIT: { value: string; label: string }[] = [
  { value: 'mine', label: 'In my gym' },
  { value: 'dumbbell', label: 'Dumbbells' },
  { value: 'barbell', label: 'Barbell' },
  { value: 'cable', label: 'Cable' },
  { value: 'leverage machine', label: 'Machines' },
  { value: 'body weight', label: 'No equipment' },
  { value: 'kettlebell', label: 'Kettlebell' },
  { value: 'band', label: 'Bands' },
]

/** Search and browse exercises. Rows either pick one or open it. */
export function Finder({
  onPick,
  hrefFor,
  not = [],
  first,
  end,
  start,
}: {
  onPick?: (id: string) => void
  hrefFor?: (id: string) => string
  /** Already there. */
  not?: string[]
  /** Shown before anything is typed, such as good swaps. */
  first?: { title: string; ids: string[] }
  end?: (id: string) => ReactNode
  /** The muscle group it opens on. */
  start?: Group | null
}) {
  const S = useTraining((t) => t.S)
  const gym = useProfile((p) => p.equipment)
  const known = S.routines.length + S.workouts.length > 0
  const [q, setQ] = useState('')
  const [group, setGroup] = useState<Group | null>(
    first ? null : (start ?? (known ? 'mine' : 'chest')),
  )
  const [kit, setKit] = useState<string | null>(gym.length ? 'mine' : null)
  const [limit, setLimit] = useState(30)
  const [create, setCreate] = useState(false)
  const typed = useDeferredValue(q.trim())
  const ids = useMemo(
    () =>
      findExercises(
        {
          q: typed,
          group: typed ? null : group,
          kit: kit === 'mine' ? gym : null,
          eq: kit && kit !== 'mine' ? kit : null,
        },
        S,
      ).filter((id) => !not.includes(id)),
    [typed, group, kit, gym, S, not],
  )
  const showFirst = first && !typed && !group
  const list = showFirst ? first.ids : ids.slice(0, limit)
  return (
    <div className={s.root}>
      <div className={s.search}>
        <Icon name="search" size={20} stroke={2.2} />
        <Field
          label="Search exercises"
          hideLabel
          raised
          placeholder="Search, like chest press or abs"
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setLimit(30)
          }}
        />
      </div>
      <Chips
        label="Muscle"
        scroll
        raised
        options={GROUPS.filter((g) => g.value !== 'mine' || known)}
        value={group ? [group] : []}
        onToggle={(v) => {
          setGroup(group === v && first ? null : (v as Group))
          setQ('')
          setLimit(30)
        }}
      />
      {showFirst || (group === 'mine' && !typed) ? null : (
        <Chips
          label="Equipment"
          scroll
          raised
          options={KIT.filter((k) => k.value !== 'mine' || gym.length)}
          value={kit ? [kit] : []}
          onToggle={(v) => {
            setKit(kit === v ? null : v)
            setLimit(30)
          }}
        />
      )}
      {showFirst ? <h3 className="k-head">{first.title}</h3> : null}
      {list.length ? (
        <List inset={66} label="Exercises">
          {list.map((id) => (
            <Row
              key={id}
              lead={<ExThumb id={id} size={52} />}
              title={exTitle(id)}
              sub={aboutEx(id)}
              href={hrefFor?.(id)}
              chevron={!!hrefFor}
              end={end?.(id)}
              onClick={
                onPick
                  ? () => {
                      tap()
                      onPick(id)
                    }
                  : undefined
              }
            />
          ))}
        </List>
      ) : (
        <Empty
          title={typed ? `Nothing called “${typed}”` : 'Nothing here yet'}
          action={
            <Button kind="solid" onClick={() => setCreate(true)}>
              Add it yourself
            </Button>
          }
        >
          {kit === 'mine'
            ? 'Your gym may not have it. Tap “In my gym” to look at everything.'
            : 'Try another word, or add your own exercise.'}
        </Empty>
      )}
      {!showFirst && ids.length > limit ? (
        <Button block onClick={() => setLimit(limit + 40)}>
          Show more
        </Button>
      ) : null}
      {list.length ? (
        <Button kind="plain" icon="plus" onClick={() => setCreate(true)}>
          Add your own exercise
        </Button>
      ) : null}
      <CreateExercise
        open={create}
        name={typed}
        onClose={() => setCreate(false)}
        onSaved={(id) => {
          setCreate(false)
          setQ('')
          onPick?.(id)
        }}
      />
    </div>
  )
}

/** Pick an exercise, in a sheet: to add one, or to put one in the place of another. */
export function PickExercise({
  open,
  onClose,
  onPick,
  swap,
  not,
  equipment,
}: {
  open: boolean
  onClose: () => void
  onPick: (id: string) => void
  /** The exercise to replace. */
  swap?: string | null
  not?: string[]
  equipment?: string[]
}) {
  const profile = useProfile()
  const input = planInput(profile)
  const ids = swap
    ? swapsFor(swap, equipment?.length ? { ...input, equipment } : input, not)
    : undefined
  return (
    <Sheet open={open} onClose={onClose} title={swap ? 'Swap it for' : 'Add an exercise'}>
      <div style={{ minHeight: '70dvh' }}>
        <Finder
          onPick={onPick}
          not={not}
          first={ids?.length && swap ? { title: 'Trains the same muscles', ids } : undefined}
        />
      </div>
    </Sheet>
  )
}

const PARTS: { value: string; label: string }[] = [
  { value: 'chest', label: 'Chest' },
  { value: 'back', label: 'Back' },
  { value: 'shoulders', label: 'Shoulders' },
  { value: 'upper arms', label: 'Arms' },
  { value: 'upper legs', label: 'Legs' },
  { value: 'lower legs', label: 'Calves' },
  { value: 'waist', label: 'Core' },
  { value: 'cardio', label: 'Cardio' },
]
const TARGET: Record<string, string> = {
  chest: 'pectorals',
  back: 'lats',
  shoulders: 'delts',
  'upper arms': 'biceps',
  'upper legs': 'quads',
  'lower legs': 'calves',
  waist: 'abs',
  cardio: 'cardiovascular system',
}

function CreateExercise({
  open,
  name: seed,
  onClose,
  onSaved,
}: {
  open: boolean
  name: string
  onClose: () => void
  onSaved: (id: string) => void
}) {
  const [name, setName] = useState<string | null>(null)
  const [bp, setBp] = useState('chest')
  const [eq, setEq] = useState('dumbbell')
  const n = (name ?? seed).trim()
  const save = () => {
    const ex: Exercise = {
      id: `my${Date.now().toString(36)}`,
      n,
      bp,
      eq,
      tg: TARGET[bp],
      custom: true,
    }
    useTraining.getState().update((S) => {
      S.customEx = [...S.customEx, ex]
      registerCustom(S.customEx as never)
    })
    setName(null)
    onSaved(ex.id)
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Your own exercise"
      foot={
        <Button kind="solid" size="l" block disabled={n.length < 2} onClick={save}>
          Add it
        </Button>
      }
    >
      <Field
        label="What do you call it?"
        value={name ?? seed}
        placeholder="Landmine press"
        onChange={(e) => setName(e.target.value)}
      />
      <div style={{ display: 'grid', gap: 10 }}>
        <h3 className="k-head">What does it work?</h3>
        <Chips label="Muscle" options={PARTS} value={[bp]} onToggle={setBp} />
      </div>
      <div style={{ display: 'grid', gap: 10 }}>
        <h3 className="k-head">What do you use?</h3>
        <Chips
          label="Equipment"
          options={KIT.filter((k) => k.value !== 'mine')}
          value={[eq]}
          onToggle={setEq}
        />
      </div>
      <p
        className="k-small k-2"
        style={{ margin: 0, display: 'flex', gap: 10, alignItems: 'center' }}
      >
        <CoachFace size={30} />
        <span>I will track its weights and records like any other lift.</span>
      </p>
    </Sheet>
  )
}
