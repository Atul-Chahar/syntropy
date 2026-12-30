'use client'

import { Button, Icon, List, Row, Seg, Sheet, Stepper } from '@syntropy/ui/kit'
import { Reorder, useDragControls } from 'motion/react'
import { useState } from 'react'
import { ExThumb } from '@/components/ExThumb'
import { doseText, newRow, stepFor, swapRow } from '@/lib/session'
import { exTitle, isBwExercise } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { useTraining } from '@/stores'
import type { RoutineEx } from '@/stores/training'
import s from './ExerciseList.module.css'
import { PickExercise } from './Finder'

/** The exercises of a session: drag to reorder, tap one to change it. */
export function ExerciseList({
  rows,
  onChange,
  equipment,
}: {
  rows: RoutineEx[]
  onChange: (rows: RoutineEx[]) => void
  equipment?: string[]
}) {
  const S = useTraining((t) => t.S)
  const [open, setOpen] = useState<string | null>(null)
  const [pick, setPick] = useState<'add' | 'swap' | null>(null)
  const row = rows.find((r) => r.id === open)
  const set = (p: Partial<RoutineEx>) =>
    onChange(rows.map((r) => (r.id === open ? { ...r, ...p } : r)))
  return (
    <div className={s.card}>
      <Reorder.Group
        axis="y"
        values={rows}
        onReorder={onChange}
        className={s.group}
        aria-label="Exercises"
      >
        {rows.map((r) => (
          <Item key={r.id} row={r} onOpen={() => setOpen(r.id)} />
        ))}
      </Reorder.Group>
      <button
        type="button"
        className={s.add}
        onClick={() => {
          setOpen(null)
          setPick('add')
        }}
      >
        <Icon name="plus" size={20} stroke={2.4} />
        Add an exercise
      </button>

      <Sheet
        open={!!row && !pick}
        onClose={() => setOpen(null)}
        title={row ? exTitle(row.id) : ''}
        foot={
          <Button kind="solid" size="l" block onClick={() => setOpen(null)}>
            Done
          </Button>
        }
      >
        {row ? <Edit row={row} set={set} /> : null}
        {row ? (
          <List label="More">
            <Row
              title="Swap it"
              lead={<Icon name="swap" size={22} />}
              chevron={false}
              onClick={() => setPick('swap')}
            />
            <Row
              title="See how it is done"
              lead={<Icon name="play" size={22} />}
              href={`/exercise/guide/?ex=${row.id}`}
            />
            <Row
              title="Remove"
              lead={<Icon name="trash" size={22} />}
              chevron={false}
              onClick={() => {
                onChange(rows.filter((r) => r.id !== row.id))
                setOpen(null)
              }}
            />
          </List>
        ) : null}
      </Sheet>
      <PickExercise
        open={!!pick}
        swap={pick === 'swap' ? open : null}
        not={rows.map((r) => r.id)}
        equipment={equipment}
        onClose={() => {
          setPick(null)
          setOpen(null)
        }}
        onPick={(id) => {
          onChange(
            pick === 'swap'
              ? rows.map((r) => (r.id === open ? swapRow(r, id, S) : r))
              : [...rows, newRow(id, S)],
          )
          setPick(null)
          setOpen(null)
        }}
      />
    </div>
  )
}

function Item({ row, onOpen }: { row: RoutineEx; onOpen: () => void }) {
  const drag = useDragControls()
  return (
    <Reorder.Item
      value={row}
      dragListener={false}
      dragControls={drag}
      className={s.item}
      whileDrag={{ scale: 1.03, boxShadow: 'var(--k-float)', zIndex: 2 }}
    >
      <button type="button" className={s.main} onClick={onOpen}>
        <ExThumb id={row.id} />
        <span>
          <b>{exTitle(row.id)}</b>
          <span className="k-small k-2">{doseText(row)}</span>
        </span>
      </button>
      <span
        className={s.grip}
        onPointerDown={(e) => {
          tap()
          drag.start(e)
        }}
        aria-hidden="true"
      >
        <Icon name="drag" size={20} />
      </span>
    </Reorder.Item>
  )
}

function Edit({ row, set }: { row: RoutineEx; set: (p: Partial<RoutineEx>) => void }) {
  const line = (label: string, control: React.ReactNode) => (
    <div className={s.line}>
      <b>{label}</b>
      {control}
    </div>
  )
  if (row.mode === 'cardio')
    return line(
      'Minutes',
      <Stepper
        label="Minutes"
        value={row.min ?? 20}
        min={1}
        max={180}
        step={5}
        onChange={(min) => set({ min })}
      />,
    )
  const lo = row.repsMin ?? row.reps
  return (
    <>
      {line(
        'Sets',
        <Stepper
          label="Sets"
          value={row.sets}
          min={1}
          max={10}
          onChange={(sets) => set({ sets })}
        />,
      )}
      {row.mode === 'time' ? (
        line(
          'Seconds',
          <Stepper
            label="Seconds"
            value={row.sec ?? 40}
            min={5}
            max={600}
            step={5}
            onChange={(sec) => set({ sec })}
          />,
        )
      ) : (
        <>
          <Seg
            label="Kind of reps"
            options={[
              { value: 'range', label: 'A range' },
              { value: 'fixed', label: 'Always the same' },
            ]}
            value={row.repsMin && row.repsMin < row.reps ? 'range' : 'fixed'}
            onChange={(v) =>
              set(
                v === 'range'
                  ? { repsMin: Math.max(1, row.reps - 3), prog: 'double' }
                  : { repsMin: undefined },
              )
            }
          />
          {lo < row.reps
            ? line(
                'From',
                <Stepper
                  label="Fewest reps"
                  value={lo}
                  min={1}
                  max={row.reps - 1}
                  onChange={(repsMin) => set({ repsMin })}
                />,
              )
            : null}
          {line(
            lo < row.reps ? 'To' : 'Reps',
            <Stepper
              label="Reps"
              value={row.reps}
              min={lo < row.reps ? lo + 1 : 1}
              max={60}
              onChange={(reps) => set({ reps })}
            />,
          )}
          {lo < row.reps ? (
            <p className="k-small k-2" style={{ margin: 0 }}>
              When every set reaches {row.reps}, the weight goes up and you start again at {lo}.
            </p>
          ) : null}
        </>
      )}
      {line(
        isBwExercise(row.id) ? 'Added weight' : 'Weight',
        <Stepper
          label="Weight"
          value={row.weight}
          max={500}
          step={stepFor(row.id)}
          display={row.weight ? `${row.weight} kg` : isBwExercise(row.id) ? 'None' : 'Not set'}
          onChange={(weight) => set({ weight })}
        />,
      )}
    </>
  )
}
