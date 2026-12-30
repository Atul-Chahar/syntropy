'use client'

import { Button, Icon, List, Row, Sheet } from '@syntropy/ui/kit'
import { Reorder, useDragControls } from 'motion/react'
import { useEffect, useState } from 'react'
import { MON_FIRST, WEEKDAYS } from '@/lib/planEdit'
import { exTitle } from '@/lib/training'
import { success, tap } from '@/platform/haptics'
import { useTraining } from '@/stores'
import type { TrainingState } from '@/stores/training'
import s from './Train.module.css'

type Slot = { key: number; ids: string[] }
const read = (S: TrainingState): Slot[] =>
  MON_FIRST.map((d) => ({
    key: d,
    ids: [S.week[String(d)]].flat().filter((x): x is string => !!x && x !== 'rest'),
  }))

/** The week as seven slots: drag a session to another day, or tap a day to change it. */
export function MyWeek({ open, onClose }: { open: boolean; onClose: () => void }) {
  const S = useTraining((t) => t.S)
  const [slots, setSlots] = useState(() => read(S))
  const [day, setDay] = useState<number | null>(null)
  // biome-ignore lint/correctness/useExhaustiveDependencies: read again each time it opens
  useEffect(() => {
    if (open) setSlots(read(S))
  }, [open, S.week, S.routines])
  const nameOf = (ids: string[]) =>
    ids
      .map((id) => S.routines.find((r) => r.id === id)?.name)
      .filter(Boolean)
      .join(' and ')
  const write = (next: Slot[]) =>
    useTraining.getState().update((x) => {
      const week: TrainingState['week'] = {}
      next.forEach((n, i) => {
        if (n.ids.length)
          week[String(MON_FIRST[i])] = n.ids.length > 1 ? (n.ids as never) : n.ids[0]
      })
      x.week = week
    })
  const put = (id: string | null) => {
    if (day == null) return
    const next = slots.map((n, i) => (MON_FIRST[i] === day ? { ...n, ids: id ? [id] : [] } : n))
    setSlots(next)
    write(next)
    success()
    setDay(null)
  }
  const current = day == null ? [] : (slots[MON_FIRST.indexOf(day)]?.ids ?? [])
  return (
    <>
      <Sheet
        open={open && day == null}
        onClose={onClose}
        title="My week"
        foot={
          <Button kind="solid" size="l" block onClick={onClose}>
            Done
          </Button>
        }
      >
        <p className="k-2" style={{ margin: 0 }}>
          Drag a session to another day, or tap it to change it.
        </p>
        <div className={s.week}>
          <ol aria-hidden="true">
            {MON_FIRST.map((d) => (
              <li key={d}>{WEEKDAYS[d].slice(0, 3)}</li>
            ))}
          </ol>
          <Reorder.Group
            as="ol"
            axis="y"
            values={slots}
            onReorder={setSlots}
            aria-label="Sessions of the week"
          >
            {slots.map((n, i) => (
              <Day
                key={n.key}
                slot={n}
                name={nameOf(n.ids)}
                day={WEEKDAYS[MON_FIRST[i]]}
                onOpen={() => {
                  tap()
                  setDay(MON_FIRST[i])
                }}
                onDrop={() => {
                  write(slots)
                  tap()
                }}
              />
            ))}
          </Reorder.Group>
        </div>
        <List label="Change the plan">
          <Row
            lead={<Icon name="sparkle" size={22} />}
            title="Make me a new plan"
            sub="For your goal, gym and time"
            href="/plan/preview/"
          />
          <Row
            lead={<Icon name="chat" size={22} />}
            title="Tell the coach what to change"
            sub="Shorter Fridays, no lunges, anything"
            href="/coach/chat/?q=I%20want%20to%20change%20my%20training%20plan."
          />
        </List>
      </Sheet>
      <Sheet
        open={open && day != null}
        onClose={() => setDay(null)}
        title={day == null ? '' : WEEKDAYS[day]}
      >
        <List label="Sessions">
          {S.routines.map((r) => (
            <Row
              key={r.id}
              title={r.name}
              sub={r.ex
                .slice(0, 3)
                .map((e) => exTitle(e.id))
                .join(', ')}
              chevron={false}
              end={
                current.includes(r.id) ? (
                  <Icon name="check" size={20} stroke={2.8} style={{ color: 'var(--k-ink)' }} />
                ) : undefined
              }
              onClick={() => put(r.id)}
            />
          ))}
          <Row
            title="Rest"
            chevron={false}
            end={
              current.length ? undefined : (
                <Icon name="check" size={20} stroke={2.8} style={{ color: 'var(--k-ink)' }} />
              )
            }
            onClick={() => put(null)}
          />
        </List>
        <List label="More">
          {current[0] ? (
            <Row title="Change what is in it" href={`/routine/?id=${current[0]}`} />
          ) : null}
          <Row title="Build a new session" href="/routine/?new=1" />
        </List>
      </Sheet>
    </>
  )
}

function Day({
  slot,
  name,
  day,
  onOpen,
  onDrop,
}: {
  slot: Slot
  name: string
  day: string
  onOpen: () => void
  onDrop: () => void
}) {
  const drag = useDragControls()
  return (
    <Reorder.Item
      value={slot}
      dragListener={false}
      dragControls={drag}
      onDragEnd={onDrop}
      className={s.day}
      data-rest={!name}
      whileDrag={{ scale: 1.03, boxShadow: 'var(--k-float)', zIndex: 2 }}
    >
      <button type="button" aria-label={`${day}, ${name || 'rest'}`} onClick={onOpen}>
        {name || 'Rest'}
      </button>
      <span
        className={s.grip}
        aria-hidden="true"
        onPointerDown={(e) => {
          tap()
          drag.start(e)
        }}
      >
        <Icon name="drag" size={20} />
      </span>
    </Reorder.Item>
  )
}
