'use client'

import { type GoalType, type Pace, type Targets, trendRate, weightTrend } from '@syntropy/nutrition'
import {
  Button,
  LineChart,
  List,
  Num,
  Page,
  Panel,
  Row,
  Section,
  Seg,
  Stepper,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { weighInsOf } from '@/lib/bodyData'
import { addDays, daysBetween, fmt, shortDate, today } from '@/lib/dates'
import { targetsFor } from '@/lib/summary'
import { useWeight } from '@/lib/units'
import { success } from '@/platform/haptics'
import { toast, useGoal, useNutrition, useProfile, useTraining } from '@/stores'
import s from './Food.module.css'

const GOALS: { value: GoalType; name: string; sub: string }[] = [
  { value: 'cut', name: 'Lose fat', sub: 'Keep the muscle' },
  { value: 'gain', name: 'Build muscle', sub: 'Slowly, with little fat' },
  { value: 'recomp', name: 'Do both', sub: 'Same weight, less fat' },
  { value: 'maintain', name: 'Stay here', sub: 'Hold what you built' },
]
const PACES: { value: Pace; label: string }[] = [
  { value: 'gentle', label: 'Gentle' },
  { value: 'steady', label: 'Steady' },
  { value: 'faster', label: 'Faster' },
]

/** What you are after, how fast, and what that means for every day's food. */
export function GoalScreen() {
  const router = useRouter()
  const first = useSearchParams().get('onboarding') === '1'
  const profile = useProfile()
  const S = useTraining((x) => x.S)
  const meals = useNutrition((n) => n.meals)
  const goal = useGoal()
  const kg = useWeight()
  const [type, setType] = useState<GoalType>(goal.type)
  const [pace, setPace] = useState<Pace>(goal.pace)
  // A target of one's own only makes sense while the direction stays the same.
  const [target, setTarget] = useState<number | null>(goal.targetKg ?? null)
  const t = targetsFor(profile, S, goal, meals, today(), type, pace, target)
  const weighIns = useMemo(
    () => weighInsOf(S.bodyweight, profile.weightKg),
    [S.bodyweight, profile.weightKg],
  )
  const trend = useMemo(() => weightTrend(weighIns), [weighIns])
  const now = trend.length ? Math.round((trend.at(-1)?.ema ?? 0) * 10) / 10 : profile.weightKg
  const paced = type === 'cut' || type === 'gain'
  const show = (x: number, d = 1) => `${kg.to(x).toFixed(d)} ${kg.unit}`

  const pick = (g: GoalType) => {
    if ((g === 'cut') !== (type === 'cut') || (g === 'gain') !== (type === 'gain')) setTarget(null)
    setType(g)
  }
  const save = () => {
    goal.choose(type, pace, paced ? target : null)
    success()
    toast('Goal saved')
    router.replace(first ? '/onboarding/training/' : '/food/')
  }

  const chart = useMemo(() => {
    const day = (d: string) => daysBetween(today(), d)
    const past = trend.filter((p) => day(p.d) >= -42)
    if (!paced || !past.length) return null
    const weeks = t.weeks ?? 8
    const by = Math.abs(t.rateKgPerWeek) / now
    const ahead = Array.from({ length: weeks }, (_, i) => {
      const w = i + 1
      const v = type === 'cut' ? now * (1 - by) ** w : now * (1 + by) ** w
      return {
        x: w * 7,
        y: kg.to(type === 'cut' ? Math.max(t.targetWeightKg, v) : Math.min(t.targetWeightKg, v)),
        label: i === weeks - 1 ? shortDate(addDays(today(), weeks * 7)) : undefined,
      }
    })
    return {
      data: past.map((p, i) => ({
        x: day(p.d),
        y: kg.to(p.ema),
        label: i ? undefined : shortDate(p.d),
      })),
      ahead,
    }
  }, [trend, t, type, now, paced, kg])
  const seen = trendRate(weighIns, 21, today())

  return (
    <Page
      title={first ? 'What are you after?' : 'Your goal'}
      back={() => router.back()}
      foot={
        <Button kind="solid" size="l" block onClick={save}>
          {first ? 'Next' : 'Save goal'}
        </Button>
      }
    >
      <div className={s.goals} role="radiogroup" aria-label="Goal">
        {GOALS.map((g) => (
          <button
            key={g.value}
            type="button"
            role="radio"
            aria-checked={type === g.value}
            onClick={() => pick(g.value)}
          >
            <b>{g.name}</b>
            <span>{g.sub}</span>
          </button>
        ))}
      </div>

      {paced ? (
        <>
          <Section title="Target weight">
            <Panel>
              <div className={s.line}>
                <p>
                  <b style={{ fontWeight: 620 }}>From {show(now)}</b>
                  <span className="k-small k-2" style={{ display: 'block' }}>
                    {t.weeks
                      ? `there around ${shortDate(addDays(today(), t.weeks * 7))}, in ${t.weeks} weeks`
                      : 'today'}
                    {t.targetBodyFatPct != null
                      ? `, near ${Math.round(t.targetBodyFatPct)}% body fat`
                      : ''}
                  </span>
                </p>
                <Stepper
                  label="target weight"
                  value={Math.round(t.targetWeightKg * 2) / 2}
                  min={type === 'cut' ? 35 : now + 0.5}
                  max={type === 'cut' ? now - 0.5 : 200}
                  step={0.5}
                  display={kg.to(t.targetWeightKg).toFixed(1)}
                  onChange={setTarget}
                />
              </div>
              {chart ? (
                <div style={{ marginTop: 16 }}>
                  <LineChart
                    label={`Weight so far, and the plan from ${show(now)} to ${show(t.targetWeightKg)}`}
                    height={140}
                    data={chart.data}
                    forecast={chart.ahead}
                  />
                </div>
              ) : null}
            </Panel>
          </Section>
          <Section title="Pace">
            <Seg label="Pace" options={PACES} value={pace} onChange={setPace} />
            <p className="k-small k-2">{paceText(t, show, seen)}</p>
          </Section>
        </>
      ) : null}

      <Section title="Every day">
        <Panel className={s.sum}>
          <div className={s.grid2}>
            <div>
              <Num value={t.kcalTraining} size={34} />
              <span className="k-small k-2" style={{ display: 'block', marginTop: 4 }}>
                kcal on training days
              </span>
            </div>
            <div>
              <Num value={t.kcalRest} size={34} />
              <span className="k-small k-2" style={{ display: 'block', marginTop: 4 }}>
                kcal on rest days
              </span>
            </div>
          </div>
          <div className={s.facts}>
            {(
              [
                ['Protein', t.protein, 'blue'],
                ['Carbs', t.carbsTraining, 'yellow-text'],
                ['Fat', t.fat, 'red'],
              ] as const
            ).map(([n, v, c]) => (
              <div key={n}>
                <span>
                  <Num value={v} size={20} style={{ color: `var(--k-${c})` }} /> g
                </span>
                <span className="k-small k-2">{n}</span>
              </div>
            ))}
          </div>
        </Panel>
        <div className={s.line} style={{ alignItems: 'flex-start' }}>
          <CoachFace size={36} mood="open" />
          <p className="k-small">{why(t)}</p>
        </div>
      </Section>

      <Section title="Where these come from">
        <List>
          <Row
            title="Body fat"
            sub={
              t.bodyFatEstimated
                ? 'Estimated from height and weight, which reads high for muscular people'
                : 'The value you measured'
            }
            end={`${t.bodyFatEstimated ? 'about ' : ''}${Math.round(t.bodyFatPct)}%`}
            href="/onboarding/body/?edit=1"
          />
          <Row
            title="Weight without fat"
            sub={`Muscle for your height: ${t.ffmi.toFixed(1)} FFMI`}
            end={show(t.leanKg)}
          />
          <Row
            title="Protein"
            sub={`Studies go up to about ${t.proteinMax} g for you`}
            end={`${t.protein} g`}
          />
          <Row title="Water" end={`${(t.waterMl / 1000).toFixed(1)} litres`} />
        </List>
        <p className="k-tiny k-2">
          Based on Mifflin 1990, Helms 2014, Murphy 2022, Refalo 2025, Morton 2018 and Iraki 2019,
          and about 7,700 kcal for a kilogram of body fat.
        </p>
      </Section>
    </Page>
  )
}

function paceText(t: Targets, show: (kg: number, d?: number) => string, seen: number | null) {
  const plan = `About ${show(Math.abs(t.rateKgPerWeek), 2)} a week ${t.type === 'cut' ? 'down' : 'up'}.`
  const limit = t.floored ? ' Slower than you picked, so that you do not lose muscle.' : ''
  if (seen == null) return `${plan}${limit} Weigh in a few times a week and I will compare.`
  const diff = seen - t.rateKgPerWeek
  const how =
    Math.abs(diff) < 0.1
      ? 'right on it'
      : (t.rateKgPerWeek < 0 ? diff < 0 : diff > 0)
        ? 'faster than that'
        : 'slower than that'
  return `${plan}${limit} The last three weeks you were ${how}.`
}

function why(t: Targets) {
  const m = fmt(t.maintenanceKcal)
  const from =
    t.maintenanceSource === 'measured'
      ? `You burn about ${m} kcal a day. I measured that from ${t.measuredDays} days of your own food and weight.`
      : t.maintenanceSource === 'blended'
        ? `You burn about ${m} kcal a day, going by ${t.measuredDays} days of your own food and weight and a formula. It gets sharper with every day you log.`
        : `You burn about ${m} kcal a day. That is a formula for now. After two weeks of food and weigh-ins I will measure it from your own body.`
  return t.deltaKcal
    ? `${from} This goal ${t.deltaKcal < 0 ? 'takes off' : 'adds'} ${fmt(Math.abs(t.deltaKcal))}.`
    : from
}
