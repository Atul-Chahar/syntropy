'use client'

import { dayTotals, weightTrend } from '@syntropy/nutrition'
import { GlassCard } from '@syntropy/ui'
import { type ReactNode, useMemo } from 'react'
import { weighInsOf } from '@/lib/bodyData'
import { addDays, DAY_MS, daysBetween, shortDate, today } from '@/lib/dates'
import { forecastLift } from '@/lib/forecast'
import { useToday } from '@/lib/summary'
import { exTitle, mondayOf } from '@/lib/training'
import { useWeight } from '@/lib/units'
import { useNutrition, useProfile, useRuns, useTraining } from '@/stores'
import { Bars, LineChart } from './Chart'

export type ChartOf = 'lift' | 'weight' | 'calories' | 'protein' | 'runs'

/** One of the person's own series, small enough to sit in an answer. Nothing when it is empty. */
export function DataChart({ of, exId }: { of: ChartOf; exId?: string }) {
  if (of === 'lift') return exId ? <LiftForecast exId={exId} /> : null
  if (of === 'weight') return <WeightChart />
  if (of === 'runs') return <RunChart />
  return <FoodChart of={of} />
}

const Frame = ({
  title,
  note,
  children,
}: {
  title: string
  note?: string
  children: ReactNode
}) => (
  <GlassCard
    as="section"
    aria-label={title}
    radius={24}
    padding={16}
    style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
  >
    <span style={{ fontSize: 14.5, letterSpacing: '-0.01em' }}>{title}</span>
    {children}
    {note ? (
      <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45, color: 'var(--sy-ink-mid)' }}>
        {note}
      </p>
    ) : null}
  </GlassCard>
)

/** Where a lift is heading over the next four weeks, or what is missing to say so. */
export function LiftForecast({ exId, empty = null }: { exId: string; empty?: ReactNode }) {
  const S = useTraining((t) => t.S)
  const f = useMemo(() => forecastLift(S, exId, 4), [S, exId])
  if (!f) return empty
  const x = (t: number) => (t - Date.now()) / DAY_MS
  const tail = f.points[f.points.length - 1]
  const last = f.weeks[3]
  const kg = (v: number) => `${Math.round(v)} kg`
  return (
    <Frame
      title={`${exTitle(exId)}, best single you could lift`}
      note={`About ${kg(f.now)} now, and likely ${Math.round(last.lo)} to ${kg(last.hi)} in four weeks if you keep training like this. Estimated from ${f.sessions} sessions.`}
    >
      <LineChart
        label={`${exTitle(exId)}: estimated best single over ${f.points.length} sessions, now ${kg(f.now)}, likely ${kg(last.y)} in four weeks`}
        data={f.points.map((p) => ({ x: x(p.t), y: p.y }))}
        next={f.weeks.map((w) => ({ x: x(w.t), y: w.y }))}
        band={[
          { x: x(tail.t), lo: tail.y, hi: tail.y },
          ...f.weeks.map((w) => ({ x: x(w.t), lo: w.lo, hi: w.hi })),
        ]}
        labels={[shortDate(f.points[0].d), 'in 4 weeks']}
        format={kg}
      />
    </Frame>
  )
}

function WeightChart() {
  const raw = useTraining((t) => t.S.bodyweight)
  const own = useProfile((p) => p.weightKg)
  const kg = useWeight()
  const pts = useMemo(
    () => weightTrend(weighInsOf(raw, own)).filter((p) => daysBetween(p.d, today()) <= 60),
    [raw, own],
  )
  if (pts.length < 2) return null
  const x = (d: string) => -daysBetween(d, today())
  const last = pts[pts.length - 1]
  return (
    <Frame title="Your weight, smoothed">
      <LineChart
        color="#9FC46E"
        label={`Weight trend from ${kg.to(pts[0].ema).toFixed(1)} to ${kg.to(last.ema).toFixed(1)} ${kg.unit}`}
        dots={pts.map((p) => ({ x: x(p.d), y: kg.to(p.w) }))}
        data={pts.map((p) => ({ x: x(p.d), y: kg.to(p.ema) }))}
        labels={[shortDate(pts[0].d), shortDate(last.d)]}
        format={(v) => `${v.toFixed(1)} ${kg.unit}`}
      />
    </Frame>
  )
}

function FoodChart({ of }: { of: 'calories' | 'protein' }) {
  const meals = useNutrition((n) => n.meals)
  const { dt } = useToday()
  const days = useMemo(
    () =>
      Array.from({ length: 14 }, (_, i) => {
        const d = addDays(today(), i - 13)
        const t = dayTotals(meals.filter((m) => m.date === d))
        return { d, v: of === 'calories' ? t.kcal : t.protein }
      }),
    [meals, of],
  )
  if (!days.some((d) => d.v)) return null
  const goal = of === 'calories' ? dt.kcal : dt.protein
  return (
    <Frame title={of === 'calories' ? 'Calories, last two weeks' : 'Protein, last two weeks'}>
      <Bars
        label={`${of} each day for two weeks, target ${goal}`}
        color={of === 'protein' ? '#9FC46E' : '#FFD98A'}
        goal={goal}
        data={days.map((d, i) => ({
          label: i % 2 ? String(Number(d.d.slice(8))) : '',
          value: d.v,
        }))}
      />
    </Frame>
  )
}

export function RunChart() {
  const runs = useRuns((r) => r.runs)
  const weeks = useMemo(() => {
    const mon = mondayOf(today())
    return Array.from({ length: 8 }, (_, i) => {
      const from = addDays(mon, (i - 7) * 7)
      const to = addDays(from, 7)
      const m = runs.filter((r) => r.d >= from && r.d < to).reduce((a, r) => a + r.meters, 0)
      return { from, km: m / 1000 }
    })
  }, [runs])
  if (!weeks.some((w) => w.km)) return null
  return (
    <Frame title="Kilometres a week">
      <Bars
        color="#F0560F"
        label={`Kilometres run in each of the last eight weeks: ${weeks.map((w) => w.km.toFixed(1)).join(', ')}`}
        data={weeks.map((w, i) => ({
          label: i === 7 ? 'now' : String(Number(w.from.slice(8))),
          value: w.km,
          on: i === 7,
        }))}
      />
    </Frame>
  )
}
