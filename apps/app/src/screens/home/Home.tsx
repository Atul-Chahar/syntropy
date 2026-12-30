'use client'

import {
  Callout,
  type CardTone,
  Gauge,
  GlassCard,
  Icon,
  IconButton,
  MacroRow,
  MetricNumber,
  Screen,
  SegmentBar,
  Segmented,
} from '@syntropy/ui'
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { Avatar } from '@/components/Avatar'
import { ContinueWithChatGPT } from '@/components/ChatGPT'
import { PhotoPrompt } from '@/components/PhotoPrompt'
import { addDays, fmt, greeting, kickerDate, today } from '@/lib/dates'
import { proteinIdea } from '@/lib/protein'
import { readinessOf, useToday, windowAverages } from '@/lib/summary'
import { isDemoBuild } from '@/platform/native'
import { firstName, useGoal, useNutrition, useProfile, useSettings, useTraining } from '@/stores'

type Range = 'today' | 'd7' | 'd30' | 'd90'

export function HomeScreen() {
  const name = useProfile((p) => p.name)
  const diet = useProfile((p) => p.diet)
  const cuisine = useProfile((p) => p.cuisine)
  const S = useTraining((s) => s.S)
  const meals = useNutrition((s) => s.meals)
  const checkins = useGoal((g) => g.checkins)
  const snoozedCheckinUntil = useGoal((g) => g.snoozedCheckinUntil)
  const dismissPendingCheckin = useGoal((g) => g.dismissPendingCheckin)
  const hasLogs = meals.length > 0 || S.workouts.length > 0 || S.bodyweight.length >= 2
  const checkinVisible = !snoozedCheckinUntil || today() >= snoozedCheckinUntil
  const pending = checkinVisible
    ? (checkins.find((c) => c.status === 'pending') ??
      (hasLogs && new Date().getDay() === 0 && !checkins.some((c) => c.date === today())
        ? { headline: 'Review the week and adjust your targets' }
        : undefined))
    : undefined
  const t = useToday()
  const [range, setRange] = useState<Range>('today')

  const readiness = useMemo(() => readinessOf(S), [S])

  const view = useMemo(() => {
    if (range === 'today') {
      const net = t.eaten.kcal - t.out.total
      const left = Math.max(0, t.dt.kcal - t.eaten.kcal)
      return {
        net,
        label: 'kcal net balance',
        inV: fmt(Math.round(t.eaten.kcal)),
        outV: fmt(t.out.total),
        inSub: `${t.meals.length} ${t.meals.length === 1 ? 'meal' : 'meals'} · ${fmt(Math.round(left))} kcal left`,
        outSub: `BMR ${fmt(t.out.bmr)} + ${fmt(t.out.daily + t.out.training)} active`,
      }
    }
    const days = range === 'd7' ? 7 : range === 'd30' ? 30 : 90
    const w = windowAverages(S, meals, t.body, days)
    return {
      net: w.avgIn - w.avgOut,
      label: 'avg kcal / day',
      inV: fmt(Math.round(w.avgIn)),
      outV: fmt(Math.round(w.avgOut)),
      inSub: `daily average · ${w.logged} days logged`,
      outSub: 'daily average',
    }
  }, [range, t, S, meals])

  const ready = useSettings((s) => s.hasKey || s.hasChatGPT) || isDemoBuild
  const left = Math.max(0, t.dt.kcal - t.eaten.kcal)
  const proteinLeft = Math.max(0, t.dt.protein - t.eaten.protein)
  const insight = t.training
    ? `Training day: ${fmt(t.dt.kcal)} kcal target. ${proteinLeft > 5 ? `${Math.round(proteinLeft)} g protein to go — ${proteinIdea(diet, cuisine)}.` : 'Protein is covered. Nicely done.'}`
    : `Rest day: a little lower on carbs. ${proteinLeft > 5 ? `${Math.round(proteinLeft)} g protein still to go.` : 'Protein is covered.'}`

  return (
    <Screen tabBar>
      <header style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          <div
            className="sy-mono"
            style={{ fontSize: 11, letterSpacing: '0.06em', color: 'var(--sy-ink-soft)' }}
          >
            {kickerDate()}
          </div>
          <h1 style={{ margin: 0, fontSize: 26, fontWeight: 400, letterSpacing: '-0.035em' }}>
            {greeting()}, {firstName(name)}
          </h1>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          <IconButton icon="sparkle" label="Coach" href="/coach/" style={{ color: '#FFD98A' }} />
          <Link
            href="/settings/"
            aria-label="Profile and settings"
            style={{ borderRadius: 'var(--sq-22)' }}
          >
            <Avatar size={44} />
          </Link>
        </div>
      </header>

      <Segmented
        label="Time range"
        value={range}
        onChange={setRange}
        options={[
          { value: 'today', label: 'Today' },
          { value: 'd7', label: '7D' },
          { value: 'd30', label: '30D' },
          { value: 'd90', label: '90D' },
        ]}
      />

      {ready ? null : (
        <GlassCard
          tone="brown"
          as="section"
          aria-label="Connect ChatGPT"
          padding={18}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <span style={{ fontSize: 17, letterSpacing: '-0.02em' }}>Turn on your coach</span>
          <span style={{ fontSize: 13.5, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
            Use your own ChatGPT plan to read meals and photos, answer questions and build plans.
          </span>
          <ContinueWithChatGPT />
        </GlassCard>
      )}

      {pending ? (
        <div
          className="sy-tone sy-tone--brown"
          style={{
            borderRadius: 'var(--sq-22)',
            borderColor: 'rgba(255,217,138,0.3)',
            padding: '10px 4px 10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: 8,
          }}
        >
          <Link
            href="/coach/checkin/"
            style={{ display: 'flex', alignItems: 'center', gap: 12, flex: 1, minWidth: 0 }}
          >
            <span
              style={{
                width: 36,
                height: 36,
                borderRadius: 'var(--sq-12)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'var(--sy-fab)',
                color: '#FFFFFF',
                flexShrink: 0,
              }}
            >
              <Icon name="sparkle" size={18} />
            </span>
            <span style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
              <span style={{ fontSize: 14.5, fontWeight: 500 }}>Your weekly check-in is ready</span>
              <span
                style={{
                  fontSize: 12,
                  color: 'var(--sy-ink-soft)',
                  whiteSpace: 'nowrap',
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                }}
              >
                {pending.headline}
              </span>
            </span>
          </Link>
          <IconButton
            icon="close"
            label="Dismiss check-in"
            iconSize={16}
            variant="plain"
            onClick={() => dismissPendingCheckin(addDays(today(), 7))}
            style={{ color: 'var(--sy-text-55)', flexShrink: 0 }}
          />
        </div>
      ) : null}

      <PhotoPrompt />

      <GlassCard tone="orange" as="section" aria-label="Energy balance" padding="20px 20px 18px">
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: 8,
              fontSize: 14,
              color: 'var(--sy-ink-mid)',
            }}
          >
            <Icon name="sparkle" size={14} style={{ color: '#FFD98A' }} />
            <span>Homeostasis</span>
          </div>
          <IconButton
            icon="arrowUpRight"
            label="Open trends"
            href="/progress/"
            size={40}
            iconSize={16}
            variant="bone"
          />
        </div>
        <Gauge net={view.net} label={view.label} />
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(2, minmax(0,1fr))',
            marginTop: 18,
            borderTop: '1px solid rgba(255,255,255,0.08)',
            paddingTop: 14,
          }}
        >
          <Link
            href="/food/"
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
              paddingRight: 12,
              borderRight: '1px solid rgba(255,255,255,0.08)',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: 'var(--sy-ink-soft)',
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 4, background: '#9FC46E' }} />
              Energy in
            </div>
            <div style={{ fontSize: 24, fontWeight: 300, letterSpacing: '-0.03em' }}>
              {view.inV}
            </div>
            <div style={{ fontSize: 11, color: 'var(--sy-ink-dim)' }}>{view.inSub}</div>
          </Link>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, paddingLeft: 16 }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: 12,
                color: 'var(--sy-ink-soft)',
              }}
            >
              <span style={{ width: 7, height: 7, borderRadius: 4, background: '#F0560F' }} />
              Energy out
            </div>
            <div style={{ fontSize: 24, fontWeight: 300, letterSpacing: '-0.03em' }}>
              {view.outV}
            </div>
            <div style={{ fontSize: 11, color: 'var(--sy-ink-dim)' }}>{view.outSub}</div>
          </div>
        </div>
      </GlassCard>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 10 }}>
        <Tile href="/recovery/" label="Readiness" tone="crimson" value={readiness} unit="/100">
          <SegmentBar segments={10} filled={Math.round(readiness / 10)} color="#9FC46E" />
        </Tile>
        <Tile href="/food/" label="Fuel left" tone="green" value={Math.round(left)} unit="kcal">
          <SegmentBar
            segments={7}
            filled={Math.max(
              0,
              Math.min(7, Math.round((t.eaten.kcal / Math.max(1, t.dt.kcal)) * 7)),
            )}
            color="#FFD98A"
            from={0.5}
          />
        </Tile>
        <Tile
          href="/food/"
          label="Water"
          tone="blue"
          value={t.water / 1000}
          decimals={2}
          unit={`/${(t.dt.waterMl / 1000).toFixed(1)} L`}
        >
          <SegmentBar
            segments={7}
            filled={Math.min(7, Math.round((t.water / Math.max(1, t.dt.waterMl)) * 7))}
            color="#4FA9D6"
            from={0.5}
            step={0.1}
          />
        </Tile>
      </div>

      <GlassCard
        as="section"
        aria-label="Fuel today"
        radius={28}
        padding={18}
        style={{ display: 'flex', flexDirection: 'column', gap: 16 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <Link href="/food/" style={{ fontSize: 15, fontWeight: 500 }}>
            Fuel today
          </Link>
          <div className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-dim)' }}>
            {t.training ? 'ADJUSTED FOR TRAINING' : 'REST DAY'}
          </div>
        </div>
        <MacroRow name="Protein" value={t.eaten.protein} target={t.dt.protein} color="#9FC46E" />
        <MacroRow name="Carbohydrates" value={t.eaten.carbs} target={t.dt.carbs} color="#FFD98A" />
        <Callout>{insight}</Callout>
        <MacroRow name="Fat" value={t.eaten.fat} target={t.dt.fat} color="#F2703A" />
      </GlassCard>
    </Screen>
  )
}

function Tile({
  href,
  tone,
  label,
  value,
  unit,
  decimals = 0,
  children,
}: {
  href: string
  tone: CardTone
  label: string
  value: number
  unit: string
  decimals?: number
  children: React.ReactNode
}) {
  return (
    <GlassCard
      tone={tone}
      rim={12}
      href={href}
      radius={24}
      padding="14px 12px"
      style={{ display: 'flex', flexDirection: 'column', gap: 9, height: 118 }}
    >
      <div style={{ fontSize: 12, color: 'var(--sy-ink-mid)' }}>{label}</div>
      <div
        style={{
          display: 'flex',
          alignItems: 'baseline',
          flexWrap: 'wrap',
          columnGap: 3,
          minWidth: 0,
          containerType: 'inline-size',
        }}
      >
        <MetricNumber value={value} size={30} decimals={decimals} fit={1} />
        <span style={{ fontSize: 11, color: 'var(--sy-ink-dim)' }}>{unit}</span>
      </div>
      <div style={{ marginTop: 'auto' }}>{children}</div>
    </GlassCard>
  )
}
