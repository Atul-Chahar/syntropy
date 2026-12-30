'use client'

import { MAIN_SLOTS, type Meal, type MealSlot, mealTotals, SLOT_LABEL } from '@syntropy/nutrition'
import {
  Bar,
  Button,
  Columns,
  Icon,
  List,
  Macro,
  Num,
  Page,
  Panel,
  RoundButton,
  Row,
  Section,
} from '@syntropy/ui/kit'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { sayFood } from '@/coach/say'
import { addDays, dayName, fmt, shortDate, today } from '@/lib/dates'
import { useDayStats } from '@/lib/foodHistory'
import { logAgain, mealTitle, savedTo, slotName, slotNow, usualMeals } from '@/lib/meals'
import { useToday } from '@/lib/summary'
import { mondayOf } from '@/lib/training'
import { success, tap } from '@/platform/haptics'
import { toast, useNutrition, useUi, useWater } from '@/stores'
import s from './Food.module.css'

/** One day of eating and drinking: what is left, three quick ways to log, and what was eaten. */
export function FoodScreen() {
  const router = useRouter()
  const date = useSearchParams().get('d') ?? today()
  const isToday = date === today()
  const t = useToday(date)
  const all = useNutrition((n) => n.meals)
  const { add, removeLast, glassMl } = useWater()
  const left = Math.round(t.dt.kcal - t.eaten.kcal)
  const has = (x: MealSlot) => t.meals.some((m) => m.slot === x)
  const slot = isToday ? slotNow() : (MAIN_SLOTS.find((x) => !has(x)) ?? 'extra')
  const usual = useMemo(() => usualMeals(all, slot), [all, slot])
  const eaten = [...t.meals].sort((a, b) => (a.time < b.time ? -1 : 1))
  const go = (d: string) => router.replace(d === today() ? '/food/' : `/food/?d=${d}`)
  const day = isToday ? '' : `&d=${date}`

  const repeat = (m: Meal, name: string) => {
    const before = useNutrition.getState().meals
    logAgain(m, slot, date)
    success()
    toast(`${name}. ${savedTo(slot)}`, {
      action: { label: 'Undo', run: () => useNutrition.setState({ meals: before }) },
    })
  }

  return (
    <Page tabs bare>
      <div className={s.top}>
        <h1 className="k-title">Food</h1>
        <div className={s.day}>
          <RoundButton
            kind="plain"
            icon="chevronLeft"
            label="Day before"
            onClick={() => go(addDays(date, -1))}
          />
          <span aria-live="polite">
            {isToday
              ? 'Today'
              : date === addDays(today(), -1)
                ? 'Yesterday'
                : `${dayName(date).slice(0, 3)} ${shortDate(date)}`}
          </span>
          <RoundButton
            kind="plain"
            icon="chevronRight"
            label="Day after"
            disabled={isToday}
            onClick={() => go(addDays(date, 1))}
          />
        </div>
      </div>

      <section className={s.sum} aria-label="Calories and macros">
        <Link href="/goal/" className={s.kcal}>
          <Num value={Math.abs(left)} size={60} />
          <span className="k-2">
            kcal {left >= 0 ? 'left of' : 'over'} {fmt(t.dt.kcal)}
          </span>
        </Link>
        <div className={s.three}>
          <Macro name="Protein" value={t.eaten.protein} target={t.dt.protein} color="blue" />
          <Macro name="Carbs" value={t.eaten.carbs} target={t.dt.carbs} color="yellow" />
          <Macro name="Fat" value={t.eaten.fat} target={t.dt.fat} color="red" />
        </div>
      </section>

      <div className={s.ways}>
        <Button
          kind="solid"
          icon="mic"
          onClick={() =>
            useUi
              .getState()
              .set({ talk: { mode: 'voice', hint: 'food', date: isToday ? undefined : date } })
          }
        >
          Say it
        </Button>
        <Button kind="surface" icon="camera" href={`/scan/?slot=${slot}${day}`}>
          Snap
        </Button>
        <Button kind="surface" icon="search" href={`/meal/add/?slot=${slot}${day}`}>
          Find
        </Button>
      </div>

      {usual.length ? (
        <Section title={isToday ? 'Usual around now' : `Usual for ${slotName(slot).toLowerCase()}`}>
          <div className={s.usual}>
            {usual.map((u) => (
              <button
                key={u.key}
                type="button"
                className={s.again}
                aria-label={`Log ${u.title} again, ${u.kcal} kcal`}
                onClick={() => repeat(u.meal, u.title)}
              >
                <b>{u.title}</b>
                <span>
                  {u.kcal} kcal
                  <Icon name="plus" size={18} stroke={2.4} />
                </span>
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      <Section title="Eaten" link={{ label: 'Week of meals', href: '/food/plan/' }}>
        {eaten.length ? (
          <>
            <List label="Meals">
              {eaten.map((m) => (
                <Row
                  key={m.id}
                  href={`/meal/?id=${m.id}`}
                  chevron={false}
                  title={
                    <>
                      {m.slot === 'extra' ? 'Between meals' : SLOT_LABEL[m.slot]}
                      <span className="k-small k-2" style={{ fontWeight: 430 }}>
                        , {m.time}
                      </span>
                    </>
                  }
                  sub={mealTitle(m, 4)}
                  end={
                    <b className="k-num" style={{ fontSize: 18, color: 'var(--k-ink)' }}>
                      {fmt(Math.round(mealTotals(m).kcal))}
                    </b>
                  }
                />
              ))}
            </List>
            <div className={s.line}>
              <CoachFace size={36} mood="happy" />
              <p>{sayFood(left, t.dt.protein - t.eaten.protein, t.meals.length)}</p>
            </div>
          </>
        ) : (
          <Panel className={s.line}>
            <CoachFace size={44} mood="open" />
            <p>
              {isToday
                ? 'Nothing yet. Tell me what you eat as you eat it, it takes five seconds.'
                : 'Nothing was logged. You can still add it.'}
            </p>
          </Panel>
        )}
      </Section>

      <Panel className={s.water}>
        <div>
          <Icon name="drop" size={24} style={{ color: 'var(--k-sky)' }} />
          <span style={{ flex: 1 }}>
            <b style={{ fontWeight: 620 }}>Water</b>
            <span className="k-small k-2" style={{ display: 'block' }}>
              <Num value={t.water / 1000} decimals={2} /> of {(t.dt.waterMl / 1000).toFixed(1)}{' '}
              litres
            </span>
          </span>
          <RoundButton
            icon="minus"
            label="Take one glass off"
            disabled={!t.water}
            onClick={() => {
              tap()
              removeLast(date)
            }}
          />
          <RoundButton
            icon="plus"
            label={`Add ${glassMl} ml`}
            onClick={() => {
              tap()
              add(glassMl, date)
            }}
          />
        </div>
        <Bar
          value={t.water / t.dt.waterMl}
          color="sky"
          height={10}
          label="Water, share of target"
        />
      </Panel>

      <Week date={date} />
    </Page>
  )
}

function Week({ date }: { date: string }) {
  const mon = mondayOf(date)
  const dates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(mon, i)), [mon])
  const stats = useDayStats(dates)
  const logged = stats.filter((d) => d.meals)
  const avg = logged.length ? logged.reduce((a, d) => a + d.kcal, 0) / logged.length : 0
  return (
    <Section title="This week" link={{ label: 'All days', href: '/food/history/' }}>
      <Panel>
        <Columns
          label={`Calories each day this week, ${Math.round(avg)} on average`}
          height={84}
          data={stats.map((d, i) => ({ label: 'MTWTFSS'[i], value: d.kcal, on: d.date === date }))}
        />
        {logged.length ? (
          <p className="k-small k-2" style={{ marginTop: 12 }}>
            {fmt(Math.round(avg))} kcal a day on average, over {logged.length}{' '}
            {logged.length === 1 ? 'day' : 'days'}
          </p>
        ) : null}
      </Panel>
    </Section>
  )
}
