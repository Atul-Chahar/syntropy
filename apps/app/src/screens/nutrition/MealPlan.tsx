'use client'

import { mealTotals, type PlannedMeal, SLOT_LABEL } from '@syntropy/nutrition'
import { Callout, GlassCard, Icon, IconButton, PillButton, Screen, Skeleton } from '@syntropy/ui'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ModalHeader } from '@/components/BottomBar'
import { fmt, parseIso, relDay, today } from '@/lib/dates'
import { dayKcal, draftPlanned, makeMealPlan } from '@/lib/mealPlan'
import { useToday } from '@/lib/summary'
import { useDictation } from '@/lib/useDictation'
import { success, tap } from '@/platform/haptics'
import { toast, useMealPlan } from '@/stores'

const IDEAS = ['More protein', 'Cheaper', 'Hostel mess food', 'Quick to cook', 'Less spicy']

/** A week of meals that fits the targets. Say what to change and it is planned again. */
export function MealPlanScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const plan = useMealPlan()
  const days = plan.days.filter((d) => d.date >= today())
  const [picked, setPicked] = useState<string | null>(null)
  const [wish, setWish] = useState('')
  const [busy, setBusy] = useState(false)
  const [trouble, setTrouble] = useState('')
  const day = days.find((d) => d.date === picked) ?? days[0]
  const { dt } = useToday(day?.date ?? today())

  const make = async (text = wish) => {
    if (busy) return
    setBusy(true)
    setTrouble('')
    const before = { days: plan.days, note: plan.note }
    const r = await makeMealPlan(text.trim(), days.length > 0)
    setBusy(false)
    if (!r.ok) return setTrouble(r.message)
    plan.set(r.value)
    setWish('')
    success()
    if (before.days.length)
      toast('Your meals are changed', {
        icon: 'check',
        action: { label: 'Undo', run: () => plan.set(before) },
      })
  }
  const mic = useDictation(wish, setWish, (t) => void make(t))

  // The coach hands over what was asked for in chat.
  const asked = useRef(false)
  useEffect(() => {
    const w = q.get('wish')
    if (!w || asked.current) return
    asked.current = true
    router.replace('/food/plan/')
    void make(w)
  })

  const log = (m: PlannedMeal) => {
    tap()
    draftPlanned(m, day?.date ?? today())
    router.push('/meal/review/')
  }
  const tot = day ? dayKcal(day) : null

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
        title="Meals this week"
      />
      {busy ? (
        <div
          role="status"
          aria-label="Planning your meals"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 14, color: 'var(--sy-ink-mid)' }}>
            Planning seven days around your targets. This can take a minute.
          </span>
          {[72, 130, 130, 130].map((h, i) => (
            <Skeleton key={i} height={h} radius={24} />
          ))}
        </div>
      ) : day && tot ? (
        <>
          <div
            role="group"
            aria-label="Day"
            style={{
              display: 'grid',
              gridTemplateColumns: `repeat(${days.length}, minmax(0,1fr))`,
              gap: 6,
            }}
          >
            {days.map((d) => {
              const on = d === day
              return (
                <button
                  key={d.date}
                  type="button"
                  aria-pressed={on}
                  aria-label={parseIso(d.date).toLocaleDateString('en-GB', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  })}
                  onClick={() => {
                    tap()
                    setPicked(d.date)
                  }}
                  style={{
                    height: 58,
                    padding: 0,
                    borderRadius: 'var(--sq-16)',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 3,
                    font: 'inherit',
                    cursor: 'pointer',
                    background: on ? '#FFFFFF' : 'rgba(255,255,255,0.05)',
                    color: on ? '#0A0A0A' : '#FFFFFF',
                    border: '1px solid rgba(255,255,255,0.1)',
                  }}
                >
                  <span className="sy-mono" style={{ fontSize: 10, opacity: 0.7 }}>
                    {parseIso(d.date).toLocaleDateString('en-GB', { weekday: 'narrow' })}
                  </span>
                  <span style={{ fontSize: 16 }}>{Number(d.date.slice(8))}</span>
                </button>
              )
            })}
          </div>
          <GlassCard
            tone="green"
            as="section"
            aria-label="The day in total"
            padding={18}
            style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
          >
            <span style={{ fontSize: 13, color: 'var(--sy-ink-mid)' }}>
              {relDay(day.date).replace(/^./, (c) => c.toUpperCase())}
            </span>
            <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
              <span className="sy-dot" style={{ fontSize: 44, lineHeight: 0.95 }}>
                {fmt(Math.round(tot.kcal))}
              </span>
              <span style={{ fontSize: 14, color: 'var(--sy-ink-mid)' }}>
                of {fmt(dt.kcal)} kcal
              </span>
            </div>
            <span style={{ fontSize: 13.5 }}>
              {Math.round(tot.protein)} of {dt.protein} g protein
            </span>
          </GlassCard>
          {day.meals.map((m) => (
            <GlassCard
              key={m.slot}
              as="section"
              aria-label={SLOT_LABEL[m.slot]}
              radius={26}
              padding="14px 14px 14px 16px"
              style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 10 }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                  <span style={{ fontSize: 12.5, color: 'var(--sy-ink-soft)' }}>
                    {SLOT_LABEL[m.slot]}
                  </span>
                  <span style={{ fontSize: 16, letterSpacing: '-0.02em' }}>{m.title}</span>
                </div>
                <span className="sy-mono" style={{ fontSize: 12, whiteSpace: 'nowrap' }}>
                  {Math.round(mealTotals(m).kcal)} kcal
                </span>
              </div>
              <p
                style={{
                  margin: 0,
                  fontSize: 13,
                  lineHeight: 1.5,
                  color: 'var(--sy-ink-mid)',
                }}
              >
                {m.items
                  .flatMap((i) =>
                    i.parts?.length
                      ? i.parts.map((p) => `${Math.round(p.grams)} g ${p.name.toLowerCase()}`)
                      : [`${i.qty} ${i.unit === 'pc' ? '' : `${i.unit} `}${i.name.toLowerCase()}`],
                  )
                  .join(', ')}
              </p>
              <div style={{ display: 'flex', gap: 8 }}>
                <PillButton variant="outline" height={44} fontSize={13.5} onClick={() => log(m)}>
                  Log this
                </PillButton>
                <PillButton
                  variant="ghost"
                  height={44}
                  fontSize={13.5}
                  onClick={() =>
                    void make(
                      `Something else for ${m.slot} on ${day.date} instead of ${m.title}. Keep everything else.`,
                    )
                  }
                >
                  Swap it
                </PillButton>
              </div>
            </GlassCard>
          ))}
        </>
      ) : (
        <GlassCard
          tone="green"
          padding={20}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 21, letterSpacing: '-0.03em' }}>Plan your week of eating</span>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
            Seven days that fit your calories, protein, diet and the foods you avoid. Tap a meal to
            log it when you eat it.
          </p>
        </GlassCard>
      )}

      {trouble ? <Callout tone="peach">{trouble}</Callout> : null}

      {busy ? null : (
        <section
          aria-label={day ? 'Change the plan' : 'What you would like'}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <div className="hide-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {IDEAS.map((i) => (
              <button
                key={i}
                type="button"
                onClick={() => setWish((w) => (w ? `${w}, ${i.toLowerCase()}` : i))}
                style={{
                  height: 44,
                  padding: '0 15px',
                  borderRadius: 22,
                  font: 'inherit',
                  fontSize: 13.5,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  background: 'rgba(255,217,138,0.08)',
                  border: '1px solid rgba(255,217,138,0.28)',
                  color: '#FFE9BD',
                }}
              >
                {i}
              </button>
            ))}
          </div>
          <form
            onSubmit={(e) => {
              e.preventDefault()
              void make()
            }}
            style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
          >
            <label
              className="sy-glass"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                minHeight: 56,
                padding: '0 6px 0 16px',
                borderRadius: 'var(--sq-22)',
              }}
            >
              <span className="sy-sr-only">What you would like</span>
              <input
                value={wish}
                onChange={(e) => setWish(e.target.value)}
                placeholder={
                  mic.on ? 'Listening…' : day ? 'What should change?' : 'Anything you would like?'
                }
                autoComplete="off"
                style={{
                  flexGrow: 1,
                  minWidth: 0,
                  height: 44,
                  border: 0,
                  outline: 'none',
                  background: 'transparent',
                  font: 'inherit',
                  fontSize: 15,
                  color: '#FFFFFF',
                }}
              />
              <IconButton
                icon={mic.on ? 'stop' : 'mic'}
                label={mic.on ? 'Stop listening' : 'Speak'}
                variant="plain"
                onClick={() => void mic.toggle()}
              />
            </label>
            <PillButton type="submit" block disabled={!!day && !wish.trim()}>
              {day ? 'Change my meals' : 'Plan my meals'}
            </PillButton>
          </form>
          {trouble ? (
            <Link
              href="/settings/ai/"
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                minHeight: 44,
                fontSize: 13.5,
                color: '#FFD98A',
              }}
            >
              <Icon name="key" size={15} />
              Open AI settings
            </Link>
          ) : null}
        </section>
      )}
    </Screen>
  )
}
