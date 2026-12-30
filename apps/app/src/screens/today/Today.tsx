'use client'

import {
  Bar,
  Button,
  LineChart,
  List,
  Macro,
  Num,
  Page,
  Panel,
  RoundButton,
  Row,
  Section,
} from '@syntropy/ui/kit'
import { AnimatePresence, motion } from 'motion/react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMemo } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { CoachFace } from '@/coach/CoachFace'
import { sayFood, sayToday } from '@/coach/say'
import { Avatar } from '@/components/Avatar'
import { weighInsOf } from '@/lib/bodyData'
import { addDays, dayName, longDate, parseIso, shortDate, today } from '@/lib/dates'
import { photoDue, useProgressPhotos } from '@/lib/photos'
import { muscleRows, readinessOf, trendRate, useToday, weightTrend } from '@/lib/summary'
import { weekDays } from '@/lib/training'
import { useWeight } from '@/lib/units'
import { success, tap } from '@/platform/haptics'
import {
  firstName,
  toast,
  useGoal,
  useNutrition,
  usePhotos,
  useProfile,
  useRuns,
  useTraining,
  useUi,
  useWater,
} from '@/stores'
import s from './Today.module.css'

export function TodayScreen() {
  const router = useRouter()
  const date = today()
  const t = useToday(date)
  const S = useTraining((x) => x.S)
  const start = useTraining((x) => x.start)
  const runs = useRuns((x) => x.runs)
  const name = useProfile((p) => p.name)
  const profileKg = useProfile((p) => p.weightKg)
  const goalKg = useGoal((g) => g.targetKg)
  const rows = useMemo(() => muscleRows(S).rows, [S])
  const readiness = useMemo(() => readinessOf(S), [S])
  const kg = useWeight()

  const line = sayToday({
    S,
    runs,
    hour: new Date().getHours(),
    name: firstName(name),
    kcalLeft: t.dt.kcal - t.eaten.kcal,
    proteinLeft: t.dt.protein - t.eaten.protein,
    mealsToday: t.meals.length,
    waterMl: t.water,
    waterGoal: t.dt.waterMl,
    readiness,
    rows,
  })
  const drink = () => {
    useWater.getState().add()
    success()
  }
  const act = (a?: typeof line.main, main?: boolean) =>
    a ? (
      <Button
        key={a.label}
        kind={main ? 'solid' : 'surface'}
        grow={main}
        href={a.href}
        onClick={
          a.run === 'start'
            ? () => {
                const ids = weekDays(S)
                  .find((d) => d.date === date)
                  ?.routines.map((r) => r.id)
                if (ids?.length) start(ids)
                router.push('/workout/')
              }
            : a.run === 'talk'
              ? () => useUi.getState().set({ talk: { mode: 'voice' } })
              : a.run === 'water'
                ? drink
                : undefined
        }
      >
        {a.label}
      </Button>
    ) : null

  const left = Math.round(t.dt.kcal - t.eaten.kcal)
  const weighIns = weighInsOf(S.bodyweight, profileKg)
  const trend = useMemo(
    () => weightTrend(weighIns).filter((p) => p.d >= addDays(date, -60)),
    [weighIns, date],
  )
  const rate = trendRate(weighIns, 14, date)

  return (
    <Page tabs bare>
      <div className={s.top}>
        <h1 className="k-head" style={{ fontWeight: 580 }}>
          {longDate(date)}
        </h1>
        <Link href="/settings/" aria-label="Profile and settings">
          <Avatar size={40} />
        </Link>
      </div>

      <div>
        <div className={s.stage}>
          <div className={s.figure}>
            <Coach3D move={line.move} view={{ y: 0.9, h: 2.0 }} />
          </div>
          <div className={s.say} aria-live="polite">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={line.text}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{ type: 'spring', bounce: 0, duration: 0.4 }}
              >
                {line.text}
              </motion.p>
            </AnimatePresence>
          </div>
        </div>
        <div className={s.acts}>
          {act(line.main, true)}
          {act(line.other, !line.main)}
        </div>
      </div>

      <div className={s.week}>
        {weekDays(S).map((d) => (
          <Link
            key={d.date}
            href={
              d.done.length ? `/workout/summary/?id=${d.done.at(-1)?.id}` : `/plan/?d=${d.date}`
            }
            className={s.day}
            data-s={d.status === 'rest' && runs.some((r) => r.d === d.date) ? 'done' : d.status}
            data-now={d.date === date}
            aria-label={`${dayName(d.date)}: ${d.done[0]?.name ?? d.routines[0]?.name ?? 'rest'}${d.done.length ? ', done' : ''}`}
          >
            {'SMTWTFS'[d.weekday]}
            <b>{parseIso(d.date).getDate()}</b>
          </Link>
        ))}
      </div>

      <Notes />

      <Panel className={s.eat}>
        <Link href="/food/" className={s.eat} style={{ gap: 12 }}>
          <span className={s.left}>
            <Num value={Math.abs(left)} size={40} />
            <span className="k-2">kcal {left < 0 ? 'over' : 'left'}</span>
          </span>
          <Bar value={t.eaten.kcal / Math.max(1, t.dt.kcal)} height={10} label="Calories eaten" />
          <span className="k-small k-2">
            {sayFood(left, t.dt.protein - t.eaten.protein, t.meals.length)}
          </span>
        </Link>
        <div className={s.macros}>
          <Macro name="Protein" value={t.eaten.protein} target={t.dt.protein} color="blue" />
          <Macro name="Carbs" value={t.eaten.carbs} target={t.dt.carbs} color="yellow" />
          <Macro name="Fat" value={t.eaten.fat} target={t.dt.fat} color="red" />
        </div>
        <div className={s.log}>
          <Button
            icon="mic"
            onClick={() => useUi.getState().set({ talk: { mode: 'voice', hint: 'food' } })}
          >
            Say it
          </Button>
          <Button icon="camera" href="/scan/">
            Snap
          </Button>
          <Button icon="search" href="/meal/add/">
            Find
          </Button>
        </div>
      </Panel>

      <Panel className={s.water}>
        <span className={s.glass} aria-hidden="true">
          <motion.i
            initial={false}
            animate={{ scaleY: Math.min(1, t.water / Math.max(1, t.dt.waterMl)) }}
            transition={{ type: 'spring', bounce: 0.25, duration: 0.7 }}
          />
        </span>
        <span style={{ flex: 1 }}>
          <Num value={t.water / 1000} decimals={t.water % 1000 ? 2 : 1} size={24} />
          <span className="k-small k-2" style={{ display: 'block', marginTop: 3 }}>
            of {(t.dt.waterMl / 1000).toFixed(1)} L water
          </span>
        </span>
        {t.water > 0 ? (
          <RoundButton
            icon="minus"
            label="Undo a glass"
            onClick={() => {
              tap()
              useWater.getState().removeLast()
            }}
          />
        ) : null}
        <RoundButton icon="plus" label="Add a glass" onClick={drink} />
      </Panel>

      <Section title="Body weight" link={{ label: 'Progress', href: '/progress/' }}>
        <Panel className={s.weight}>
          {trend.length > 1 ? (
            <>
              <span className={s.left}>
                <Num value={kg.to(trend.at(-1)!.ema)} decimals={1} size={28} />
                <span className="k-small k-2">
                  {kg.unit}
                  {rate != null && Math.abs(rate) >= 0.05
                    ? `, ${rate < 0 ? 'down' : 'up'} ${Math.abs(kg.to(rate)).toFixed(1)} a week`
                    : ', steady'}
                </span>
              </span>
              <LineChart
                label="Weight over the last two months"
                height={120}
                data={trend.map((p) => ({
                  x: parseIso(p.d).getTime(),
                  y: kg.to(p.ema),
                  label: shortDate(p.d),
                }))}
                dots={trend.map((p) => ({ x: parseIso(p.d).getTime(), y: kg.to(p.w) }))}
                goal={goalKg ? kg.to(goalKg) : undefined}
              />
            </>
          ) : (
            <p className="k-2">
              Step on the scale in the morning, twice a week is enough. After two weigh-ins I can
              show you where it is heading.
            </p>
          )}
          <Button href="/progress/?weigh=1" icon="scale">
            Log weight
          </Button>
        </Panel>
      </Section>
    </Page>
  )
}

/** Things the coach would like to raise: the weekly check-in and progress photos. */
function Notes() {
  const S = useTraining((x) => x.S)
  const meals = useNutrition((x) => x.meals)
  const goal = useGoal()
  const photos = useProgressPhotos()
  const due = photoDue(
    photos,
    usePhotos((p) => p.snoozedUntil),
  )
  const has = meals.length > 0 || S.workouts.length > 0 || S.bodyweight.length >= 2
  const show = !goal.snoozedCheckinUntil || today() >= goal.snoozedCheckinUntil
  const pending = show
    ? (goal.checkins.find((c) => c.status === 'pending') ??
      (has && new Date().getDay() === 0 && !goal.checkins.some((c) => c.date === today())
        ? { headline: 'Five minutes to look at the week and adjust.' }
        : null))
    : null
  if (!pending && !due) return null
  return (
    <List inset={70}>
      {pending ? (
        <Row
          lead={<CoachFace size={38} mood="happy" />}
          title="Weekly check-in"
          sub={pending.headline}
          href="/coach/checkin/"
        />
      ) : null}
      {due ? (
        <Row
          lead={<CoachFace size={38} />}
          title={due.kind === 'first' ? 'Take a day-one photo' : 'Time for a progress photo'}
          sub="The mirror misses slow change. A photo does not."
          href="/progress/photo/?pose=front"
          end={
            <RoundButton
              kind="plain"
              icon="close"
              iconSize={18}
              label="Not now"
              onClick={() => {
                usePhotos.getState().snooze(addDays(today(), 7))
                toast('I will ask again in a week')
              }}
            />
          }
          chevron={false}
        />
      ) : null}
    </List>
  )
}
