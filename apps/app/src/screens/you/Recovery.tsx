'use client'

import { Bar, Button, Page, Panel, RoundButton, Section, Seg, Sheet } from '@syntropy/ui/kit'
import { useRouter } from 'next/navigation'
import { useMemo, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { bodyParts, type PartState, readyWord, recoverySays, weekSets } from '@/lib/bodyParts'
import { relDay } from '@/lib/dates'
import { tap } from '@/platform/haptics'
import { useTraining } from '@/stores'
import s from './You.module.css'

/** What is tired, what is fresh, and whether each part gets enough work. */
export function RecoveryScreen() {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const [rear, setRear] = useState(false)
  const [show, setShow] = useState<'rest' | 'work'>('rest')
  const [open, setOpen] = useState<PartState | null>(null)
  const parts = useMemo(() => bodyParts(S), [S])
  const work = useMemo(() => weekSets(S, 28), [S])
  const week = useMemo(() => weekSets(S, 7), [S])
  const setsOf = (id: string) => Math.round(work.find((w) => w.id === id)?.sets ?? 0)
  const lit = Object.fromEntries(
    parts.flatMap((p) =>
      p.slugs.map((m) => [
        m,
        show === 'rest' ? Math.min(1, p.fatigue * 1.15) : Math.min(1, setsOf(p.id) / 14),
      ]),
    ),
  )
  const rows =
    show === 'rest'
      ? [...parts].sort((a, b) => b.hours - a.hours || b.fatigue - a.fatigue)
      : [...parts].sort((a, b) => setsOf(b.id) - setsOf(a.id))
  const low = parts.filter((p) => p.main && setsOf(p.id) < 8).map((p) => p.name.toLowerCase())
  return (
    <Page title="Recovery" back={() => router.back()}>
      <p className="k-head" style={{ margin: 0, fontSize: 21, lineHeight: 1.22 }}>
        {show === 'rest'
          ? recoverySays(parts)
          : low.length
            ? `More sets for your ${low.slice(0, 2).join(' and ')} would help them grow.`
            : 'Every big muscle gets enough work to grow.'}
      </p>
      <div className={s.body}>
        <Coach3D
          move="idle"
          look="form"
          turn
          muscles={lit}
          view={{ yaw: rear ? 180 : 0 }}
          label={
            show === 'rest'
              ? 'Your body, with tired muscles lit. Drag to turn.'
              : 'Your body, with the most trained muscles lit. Drag to turn.'
          }
        />
        <div className={s.turn}>
          <RoundButton
            kind="surface"
            icon="loop"
            label={rear ? 'See the front' : 'See the back'}
            onClick={() => {
              tap()
              setRear(!rear)
            }}
          />
        </div>
      </div>
      <Seg
        label="Show"
        options={[
          { value: 'rest', label: 'How rested' },
          { value: 'work', label: 'Sets a week' },
        ]}
        value={show}
        onChange={setShow}
      />
      <Panel>
        {rows.map((p) => {
          const n = setsOf(p.id)
          const rested = Math.max(0.04, 1 - p.fatigue)
          return (
            <button
              key={p.id}
              type="button"
              className={s.part}
              onClick={() => {
                tap()
                setOpen(p)
                setRear(!!p.back)
              }}
            >
              <b>{p.name}</b>
              {show === 'rest' ? (
                <Bar
                  value={rested}
                  color={p.hours > 0 ? 'coach' : 'ink'}
                  height={8}
                  label={`${Math.round(rested * 100)} percent rested`}
                />
              ) : (
                <Bar
                  value={Math.min(1, n / 20)}
                  color={n >= 10 ? 'ink' : 'coach'}
                  height={8}
                  label={`${n} sets a week`}
                />
              )}
              <small>{show === 'rest' ? readyWord(p.hours) : `${n} sets`}</small>
            </button>
          )
        })}
      </Panel>
      <p className="k-small k-2" style={{ margin: 0 }}>
        {show === 'rest'
          ? 'An estimate from your sets and how hard they were, not a measurement. How you feel counts more.'
          : 'An average over four weeks. Between 10 and 20 sets a week works for most people.'}
      </p>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name ?? ''}>
        {open ? (
          <>
            <p style={{ margin: 0 }}>
              {open.last
                ? `Trained ${relDay(open.last).toLowerCase()}, ${Math.round(week.find((w) => w.id === open.id)?.sets ?? 0)} sets in the last seven days. `
                : 'Not trained yet. '}
              {open.hours > 0
                ? `Give it until ${/today|Tonight|Tomorrow/.test(readyWord(open.hours)) ? readyWord(open.hours).toLowerCase() : readyWord(open.hours)}.`
                : 'It is ready for more.'}
            </p>
            <Button
              kind="solid"
              size="l"
              block
              href={`/routine/?new=1&train=${open.group === 'core' ? 'core' : open.name.toLowerCase()}`}
            >
              Build a session for it
            </Button>
            <Button size="l" block href={`/library/?group=${open.group}`}>
              See exercises
            </Button>
          </>
        ) : null}
      </Sheet>
      <Section title="More">
        <Button
          block
          href="/coach/chat/?q=How%20recovered%20am%20I%2C%20and%20what%20should%20I%20train%20next%3F"
        >
          Ask what to train next
        </Button>
      </Section>
    </Page>
  )
}
