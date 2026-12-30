'use client'

import { dayTotals, weightTrend } from '@syntropy/nutrition'
import { Columns, LineChart, Panel } from '@syntropy/ui/kit'
import { useMemo } from 'react'
import { weighInsOf } from '@/lib/bodyData'
import { addDays, DAY_MS, daysBetween, shortDate, today } from '@/lib/dates'
import { exTitle } from '@/lib/ex'
import { forecastLift } from '@/lib/forecast'
import { useToday } from '@/lib/summary'
import { mondayOf } from '@/lib/training'
import { useWeight } from '@/lib/units'
import { useNutrition, useProfile, useRuns, useTraining } from '@/stores'

export type ChartOf = 'lift' | 'weight' | 'calories' | 'protein' | 'runs'

/** One of the person's own series, small enough to sit in an answer. Nothing when it is empty. */
export function DataChart({ of, exId }: { of: ChartOf; exId?: string }) {
  if (of === 'lift') return exId ? <LiftChart exId={exId} /> : null
  if (of === 'weight') return <WeightChart />
  if (of === 'runs') return <RunChart />
  return <FoodChart of={of} />
}

const Frame = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <Panel style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
    <b style={{ fontWeight: 620 }}>{title}</b>
    {children}
  </Panel>
)

export function LiftChart({ exId, empty = null }: { exId: string; empty?: React.ReactNode }) {
  const S = useTraining((t) => t.S)
  const kg = useWeight()
  const f = useMemo(() => forecastLift(S, exId, 4), [S, exId])
  if (!f) return empty
  const x = (t: number) => (t - Date.now()) / DAY_MS
  const tail = f.points[f.points.length - 1]
  return (
    <Frame title={`${exTitle(exId)}, best single you could lift`}>
      <LineChart
        label={`${exTitle(exId)}: estimated best single over ${f.points.length} sessions, now ${Math.round(kg.to(f.now))} ${kg.unit}, likely ${Math.round(kg.to(f.weeks[3].y))} in four weeks`}
        height={124}
        data={f.points.map((p, i) => ({
          x: x(p.t),
          y: kg.to(p.y),
          label: i ? undefined : shortDate(p.d),
        }))}
        forecast={f.weeks.map((w, i) => ({
          x: x(w.t),
          y: kg.to(w.y),
          label: i === 3 ? 'in 4 weeks' : undefined,
        }))}
        band={[
          { x: x(tail.t), lo: kg.to(tail.y), hi: kg.to(tail.y) },
          ...f.weeks.map((w) => ({ x: x(w.t), lo: kg.to(w.lo), hi: kg.to(w.hi) })),
        ]}
        format={(v) => `${Math.round(v)} ${kg.unit}`}
      />
    </Frame>
  )
}

export function WeightChart() {
  const raw = useTraining((t) => t.S.bodyweight)
  const own = useProfile((p) => p.weightKg)
  const kg = useWeight()
  const pts = useMemo(
    () => weightTrend(weighInsOf(raw, own)).filter((p) => daysBetween(p.d, today()) <= 60),
    [raw, own],
  )
  if (pts.length < 2) return null
  const x = (d: string) => -daysBetween(d, today())
  return (
    <Frame title="Your weight">
      <LineChart
        label={`Weight trend from ${kg.to(pts[0].ema).toFixed(1)} to ${kg.to(pts[pts.length - 1].ema).toFixed(1)} ${kg.unit}`}
        height={124}
        dots={pts.map((p) => ({ x: x(p.d), y: kg.to(p.w) }))}
        data={pts.map((p, i) => ({
          x: x(p.d),
          y: kg.to(p.ema),
          label: i === 0 ? shortDate(p.d) : i === pts.length - 1 ? 'now' : undefined,
        }))}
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
      <Columns
        label={`${of} each day for two weeks, target ${goal}`}
        height={100}
        color={of === 'protein' ? 'blue' : 'ink'}
        goal={goal}
        data={days.map((d, i) => ({
          label: i % 2 ? shortDate(d.d).split(' ')[0] : '',
          value: d.v,
        }))}
      />
    </Frame>
  )
}

function RunChart() {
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
      <Columns
        label="Kilometres run in each of the last eight weeks"
        height={100}
        data={weeks.map((w, i) => ({
          label: i === 7 ? 'now' : shortDate(w.from).split(' ')[0],
          value: w.km,
          on: i === 7,
        }))}
      />
    </Frame>
  )
}
