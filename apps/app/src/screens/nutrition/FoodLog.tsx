'use client'

import { MAIN_SLOTS, type MainSlot, type Meal, mealTotals, SLOT_LABEL } from '@syntropy/nutrition'
import {
  fitDotPx,
  GlassCard,
  Icon,
  IconButton,
  PillButton,
  ProgressBar,
  Ring,
  Screen,
} from '@syntropy/ui'
import { motion } from 'motion/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { Fragment, useMemo } from 'react'
import { Header } from '@/components/BottomBar'
import { addDays, fmt, kickerDate, today } from '@/lib/dates'
import { dayColor, useDayStats } from '@/lib/foodHistory'
import { draftPlanned } from '@/lib/mealPlan'
import { useToday } from '@/lib/summary'
import { mondayOf } from '@/lib/training'
import { tap } from '@/platform/haptics'
import { useMealPlan, useWater } from '@/stores'

function laterTag(m: Meal): string | null {
  const later = m.items
    .filter((i) => i.addedLater)
    .map((i) => ({ i, extra: i.baseQty != null ? i.qty - i.baseQty : i.qty }))
    .filter((x) => x.extra > 0)
  if (!later.length) return null
  return `${later
    .slice(0, 2)
    .map(({ i, extra }) => `+${extra === 0.5 ? '½' : extra} ${i.name.toLowerCase().split(' ')[0]}`)
    .join(', ')} later`
}

// When a meal slot has nothing logged, its usual start time places the extras around it.
const SLOT_START: Record<MainSlot, string> = {
  breakfast: '00:00',
  lunch: '11:00',
  snack: '16:00',
  dinner: '19:00',
}

/** The main meal an extra follows: the last one eaten (or due) at or before its time. */
function extraAfter(x: Meal, meals: Meal[]): MainSlot {
  let after: MainSlot = 'breakfast'
  for (const slot of MAIN_SLOTS) {
    const at = meals.find((m) => m.slot === slot)?.time ?? SLOT_START[slot]
    if (at <= x.time) after = slot
  }
  return after
}

/** One extra eaten between meals: time, what, kcal. Sits under the meal it followed. */
function ExtraRow({ m }: { m: Meal }) {
  const tot = mealTotals(m)
  return (
    <Link
      href={`/meal/?id=${m.id}`}
      style={{
        display: 'grid',
        gridTemplateColumns: 'auto minmax(0,1fr) auto',
        alignItems: 'center',
        gap: 10,
        minHeight: 44,
        margin: '0 4px 0 18px',
        padding: '0 14px',
        borderRadius: 'var(--sq-16)',
        background: 'rgba(255,255,255,0.035)',
        borderLeft: '2px solid rgba(255,217,138,0.35)',
      }}
    >
      <span className="sy-mono" style={{ fontSize: 10.5, color: 'var(--sy-ink-dim)' }}>
        {m.time}
      </span>
      <span
        style={{
          fontSize: 13,
          color: 'rgba(255,255,255,0.8)',
          whiteSpace: 'nowrap',
          overflow: 'hidden',
          textOverflow: 'ellipsis',
        }}
      >
        {summaryLine(m)}
      </span>
      <span style={{ fontSize: 13, fontWeight: 300 }}>{fmt(Math.round(tot.kcal))} kcal</span>
    </Link>
  )
}

function summaryLine(m: Meal): string {
  if (m.title && m.items.some((i) => i.source === 'photo')) return `${m.title} · scanned`
  return m.items
    .filter((i) => !i.addedLater)
    .map((i) => (i.qty !== 1 ? `${i.name} × ${i.qty === 0.5 ? '½' : i.qty}` : i.name))
    .join(', ')
}

export function FoodLogScreen() {
  const router = useRouter()
  const date = useSearchParams().get('d') ?? today()
  const t = useToday(date)
  const add = useWater((s) => s.add)
  const removeLast = useWater((s) => s.removeLast)
  const glassMl = useWater((s) => s.glassMl)
  const left = t.dt.kcal - t.eaten.kcal
  const glasses = Math.round(t.water / 250)
  const target = Math.max(8, Math.round(t.dt.waterMl / 250))
  const isToday = date === today()
  const planned = useMealPlan((m) => m.days).find((d) => d.date === date)
  const go = (d: string) => router.replace(d === today() ? '/food/' : `/food/?d=${d}`)

  return (
    <Screen tabBar>
      <Header
        kicker={`${kickerDate(date)} · ${t.training ? 'TRAINING DAY' : 'REST DAY'}`}
        title="Food"
        right={
          <PillButton
            variant="glass"
            height={44}
            icon="target"
            iconSize={16}
            fontSize={13.5}
            href="/goal/"
            style={{ padding: '0 16px' }}
          >
            Targets
          </PillButton>
        }
      />

      <GlassCard
        tone="green"
        as="section"
        aria-label="Calories today"
        padding={18}
        style={{ display: 'flex', gap: 18, alignItems: 'center' }}
      >
        <Ring
          size={128}
          stroke={9}
          value={t.eaten.kcal / Math.max(1, t.dt.kcal)}
          color="#FFD98A"
          glow
          label={`${Math.round(left)} kcal left`}
        >
          <span
            className="sy-dot"
            style={{ fontSize: fitDotPx(fmt(Math.abs(Math.round(left))), 36, 90), lineHeight: 1 }}
          >
            {fmt(Math.abs(Math.round(left)))}
          </span>
          <span style={{ fontSize: 11, color: 'var(--sy-ink-soft)', marginTop: 3 }}>
            {left >= 0 ? 'kcal left' : 'kcal over'}
          </span>
        </Ring>
        <div
          style={{ display: 'flex', flexDirection: 'column', gap: 11, flexGrow: 1, minWidth: 0 }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              fontSize: 12,
              color: 'var(--sy-ink-soft)',
            }}
          >
            <span>
              Eaten{' '}
              <span style={{ color: '#FFFFFF', fontSize: 14 }}>
                {fmt(Math.round(t.eaten.kcal))}
              </span>
            </span>
            <Link href="/goal/">
              Target <span style={{ color: '#FFFFFF', fontSize: 14 }}>{fmt(t.dt.kcal)}</span>
            </Link>
          </div>
          {[
            ['Protein', t.eaten.protein, t.dt.protein, '#9FC46E'],
            ['Carbs', t.eaten.carbs, t.dt.carbs, '#FFD98A'],
            ['Fat', t.eaten.fat, t.dt.fat, '#F2703A'],
          ].map(([n, v, g, c]) => (
            <div key={n as string} style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                <span style={{ color: 'var(--sy-ink-mid)' }}>{n}</span>
                <span className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
                  {Math.round(v as number)}/{g} g
                </span>
              </div>
              <ProgressBar value={(v as number) / (g as number)} color={c as string} height={5} />
            </div>
          ))}
        </div>
      </GlassCard>

      <GlassCard
        tone="blue"
        as="section"
        aria-label="Water"
        radius={28}
        padding="16px 16px 14px"
        style={{ display: 'flex', flexDirection: 'column', gap: 12, overflow: 'hidden' }}
      >
        <div
          style={{
            position: 'relative',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 15 }}>
            <Icon name="drop" size={17} style={{ color: '#4FA9D6' }} />
            Water
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span className="sy-dot" style={{ fontSize: 24, lineHeight: 1 }}>
              {(t.water / 1000).toFixed(2)}
            </span>
            <span style={{ fontSize: 12, color: 'var(--sy-ink-soft)' }}>
              / {(t.dt.waterMl / 1000).toFixed(1)} L
            </span>
          </div>
        </div>
        <div
          aria-hidden="true"
          style={{
            position: 'relative',
            display: 'grid',
            gridTemplateColumns: `repeat(${target}, minmax(0,1fr))`,
            gap: 4,
          }}
        >
          {Array.from({ length: target }, (_, i) => {
            const on = i < glasses
            return (
              <motion.span
                key={i}
                animate={{ scaleY: on ? 1 : 0.92 }}
                style={{
                  height: 26,
                  borderRadius: '6px 6px 9px 9px',
                  background: on
                    ? 'linear-gradient(180deg, rgba(79,169,214,0.55), #4FA9D6)'
                    : 'rgba(255,255,255,0.04)',
                  border: `1px solid ${on ? 'rgba(79,169,214,0.8)' : 'rgba(255,255,255,0.1)'}`,
                  transition: 'background 300ms',
                }}
              />
            )
          })}
        </div>
        <div style={{ position: 'relative', display: 'flex', gap: 8 }}>
          <IconButton
            icon="minus"
            label="Remove one glass"
            variant="outline"
            onClick={() => {
              tap()
              removeLast(date)
            }}
            disabled={!t.water}
          />
          <button
            type="button"
            onClick={() => {
              tap()
              add(glassMl, date)
            }}
            style={{
              flexGrow: 1,
              height: 44,
              borderRadius: 22,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 6,
              fontSize: 14,
              font: 'inherit',
              cursor: 'pointer',
              border: '1px solid rgba(79,169,214,0.4)',
              background: 'rgba(79,169,214,0.12)',
              color: '#BFE2F5',
            }}
          >
            <Icon name="plus" size={16} />
            {glassMl} ml glass
          </button>
        </div>
      </GlassCard>

      <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0,1fr) 54px 54px', gap: 8 }}>
        <PillButton
          icon="mic"
          height={54}
          href={`/meal/add/?speak=1&d=${date}${isToday ? '' : '&slot=lunch'}`}
        >
          Say what you ate
        </PillButton>
        <IconButton icon="camera" label="Photograph a meal" size={54} href={`/scan/?d=${date}`} />
        <IconButton icon="calendar" label="Meals for the week" size={54} href="/food/plan/" />
      </div>

      <section aria-label="Meals" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        {MAIN_SLOTS.map((slot) => {
          const m = t.meals.find((x) => x.slot === slot)
          const extras = t.meals
            .filter((x) => x.slot === 'extra' && extraAfter(x, t.meals) === slot)
            .sort((a, b) => (a.time < b.time ? -1 : 1))
          const tot = m ? mealTotals(m) : null
          const tag = m ? laterTag(m) : null
          const plan = m ? undefined : planned?.meals.find((x) => x.slot === slot)
          return (
            <Fragment key={slot}>
              <div
                className="sy-glass"
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'minmax(0,1fr) auto 44px',
                  alignItems: 'center',
                  gap: 8,
                  minHeight: 62,
                  padding: '8px 6px 8px 16px',
                  borderRadius: 'var(--sq-22)',
                }}
              >
                <Link
                  href={
                    m
                      ? `/meal/?id=${m.id}`
                      : plan
                        ? '/meal/review/'
                        : `/meal/add/?slot=${slot}&d=${date}`
                  }
                  onClick={() => plan && draftPlanned(plan, date)}
                  style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}
                >
                  <span style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                    <span style={{ fontSize: 15 }}>{SLOT_LABEL[slot]}</span>
                    {m ? (
                      <span
                        className="sy-mono"
                        style={{ fontSize: 10.5, color: 'var(--sy-ink-dim)' }}
                      >
                        {m.time}
                      </span>
                    ) : null}
                    {tag ? (
                      <span
                        style={{
                          height: 20,
                          lineHeight: '20px',
                          padding: '0 7px',
                          borderRadius: 10,
                          display: 'inline-block',
                          fontSize: 10.5,
                          background: 'rgba(255,217,138,0.14)',
                          color: '#FFE9BD',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                          minWidth: 0,
                        }}
                      >
                        {tag}
                      </span>
                    ) : null}
                  </span>
                  <span
                    style={{
                      fontSize: 12,
                      color: 'var(--sy-ink-soft)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                    }}
                  >
                    {m ? summaryLine(m) : plan ? `Planned: ${plan.title}` : 'Nothing logged yet'}
                  </span>
                </Link>
                {tot ? (
                  <span
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-end',
                      gap: 2,
                    }}
                  >
                    <span style={{ fontSize: 16, fontWeight: 300, letterSpacing: '-0.02em' }}>
                      {fmt(Math.round(tot.kcal))}
                    </span>
                    <span className="sy-mono" style={{ fontSize: 9.5, color: 'var(--sy-ink-dim)' }}>
                      P {Math.round(tot.protein)} · C {Math.round(tot.carbs)} · F{' '}
                      {Math.round(tot.fat)}
                    </span>
                  </span>
                ) : (
                  <span />
                )}
                <IconButton
                  icon="plus"
                  label={`Add food to ${slot}`}
                  href={`/meal/add/?slot=${slot}&d=${date}`}
                  variant="plain"
                  style={{ background: 'rgba(255,255,255,0.07)' }}
                  iconSize={18}
                />
              </div>
              {extras.map((x) => (
                <ExtraRow key={x.id} m={x} />
              ))}
            </Fragment>
          )
        })}
        <Link
          href={`/meal/add/?slot=extra&d=${date}`}
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 8,
            minHeight: 48,
            borderRadius: 'var(--sq-22)',
            border: '1px dashed rgba(255,255,255,0.16)',
            fontSize: 13.5,
            color: 'var(--sy-ink-mid)',
          }}
        >
          <Icon name="plus" size={16} />
          Add an extra between meals
        </Link>
      </section>
      <WeekCard date={date} />
      <div style={{ display: 'flex', justifyContent: 'center', gap: 8 }}>
        <PillButton
          variant="ghost"
          height={44}
          fontSize={13}
          icon="chevronLeft"
          onClick={() => go(addDays(date, -1))}
        >
          Previous day
        </PillButton>
        {isToday ? null : (
          <PillButton
            variant="ghost"
            height={44}
            fontSize={13}
            icon="chevronRight"
            iconAfter
            onClick={() => go(addDays(date, 1))}
          >
            Next day
          </PillButton>
        )}
      </div>
      {t.meals.length === 0 ? (
        <p
          style={{
            margin: '4px 6px 0',
            fontSize: 13,
            color: 'var(--sy-ink-soft)',
            textAlign: 'center',
          }}
        >
          Tap the ember button to scan a plate, or + to add by name.
        </p>
      ) : null}
    </Screen>
  )
}

function WeekCard({ date }: { date: string }) {
  const mon = mondayOf(date)
  const dates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDays(mon, i)), [mon])
  const stats = useDayStats(dates)
  const max = Math.max(...stats.map((d) => Math.max(d.kcal, d.target)), 1)
  const logged = stats.filter((d) => d.meals)
  const avg = logged.length ? logged.reduce((a, d) => a + d.kcal, 0) / logged.length : 0
  return (
    <GlassCard
      href="/food/history/"
      radius={24}
      padding="14px 16px"
      style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
        <span style={{ fontSize: 15 }}>This week</span>
        <span className="sy-mono" style={{ fontSize: 10.5, color: 'var(--sy-ink-soft)' }}>
          AVG {fmt(Math.round(avg))} KCAL · HISTORY ›
        </span>
      </div>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(7, minmax(0,1fr))',
          gap: 8,
          alignItems: 'end',
          height: 64,
        }}
      >
        {stats.map((d, i) => (
          <span
            key={d.date}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 4,
              height: '100%',
              justifyContent: 'flex-end',
            }}
          >
            <span
              style={{
                position: 'relative',
                width: '100%',
                height: 46,
                display: 'flex',
                alignItems: 'flex-end',
              }}
            >
              <span
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: 0,
                  right: 0,
                  bottom: (d.target / max) * 46,
                  borderTop: '1px dashed rgba(255,255,255,0.25)',
                }}
              />
              <span
                style={{
                  width: '100%',
                  height: Math.max(3, (d.kcal / max) * 46),
                  borderRadius: 5,
                  background: d.meals ? dayColor(d).bg : 'rgba(255,255,255,0.06)',
                }}
              />
            </span>
            <span
              className="sy-mono"
              style={{
                fontSize: 9.5,
                color: d.date === date ? '#FFD98A' : 'var(--sy-ink-dim)',
              }}
            >
              {'MTWTFSS'[i]}
            </span>
          </span>
        ))}
      </div>
    </GlassCard>
  )
}
