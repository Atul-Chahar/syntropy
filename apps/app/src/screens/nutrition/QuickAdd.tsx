'use client'

import { parseFoodText, parseFoodTextLocally } from '@syntropy/ai'
import {
  byCuisine,
  FOOD_BY_ID,
  FOODS,
  type Food,
  type FoodCategory,
  frequentIds,
  itemFromFood,
  type MealItem,
  type MealSlot,
  SLOT_LABEL,
  searchFoods,
  slotForHour,
} from '@syntropy/nutrition'
import { BottomSheet, Icon, IconButton, PillButton, Screen, TextField } from '@syntropy/ui'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useMemo, useState } from 'react'
import { ModalHeader } from '@/components/BottomBar'
import { aiToast, gemini, withAi } from '@/lib/ai'
import { today } from '@/lib/dates'
import { fmtFoodLabel, useUnits } from '@/lib/units'
import { success, tap } from '@/platform/haptics'
import { toast, useNutrition, useProfile, useSettings } from '@/stores'

type Tab = 'frequent' | 'all' | 'indian' | 'global' | 'recent' | 'mine'
type Cat = 'all' | 'veg' | 'grain' | 'curry' | 'protein' | 'snacks' | 'fruitdairy' | 'drink'

const CATS: { key: Cat; label: string; cats: FoodCategory[] | null }[] = [
  { key: 'all', label: 'All types', cats: null },
  { key: 'veg', label: 'Veg & salad', cats: ['veg', 'sabzi'] },
  { key: 'grain', label: 'Rice & bread', cats: ['bread', 'rice'] },
  { key: 'curry', label: 'Dal & curry', cats: ['dal', 'south', 'mideast'] },
  { key: 'protein', label: 'Eggs & meat', cats: ['egg', 'nonveg', 'meat', 'protein'] },
  {
    key: 'snacks',
    label: 'Meals & snacks',
    cats: ['snack', 'sweet', 'breakfast', 'fastfood', 'chinese', 'asian', 'meal'],
  },
  { key: 'fruitdairy', label: 'Fruit & dairy', cats: ['fruit', 'dairy'] },
  { key: 'drink', label: 'Drinks', cats: ['drink'] },
]

export function QuickAddScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const slot = (q.get('slot') as MealSlot) || slotForHour(new Date().getHours())
  const date = q.get('d') ?? today()
  const meals = useNutrition((s) => s.meals)
  const recent = useNutrition((s) => s.recent)
  const custom = useNutrition((s) => s.customFoods)
  const addItems = useNutrition((s) => s.addItems)
  const models = useSettings((s) => s.models)
  const cuisine = useProfile((p) => p.cuisine)
  const units = useUnits()
  const [text, setText] = useState('')
  const [tab, setTab] = useState<Tab>('frequent')
  const [cat, setCat] = useState<Cat>('all')
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [parsed, setParsed] = useState<MealItem[]>([])
  const [busy, setBusy] = useState(false)
  const [createOpen, setCreateOpen] = useState(false)

  const byId = useMemo(
    () => ({ ...FOOD_BY_ID, ...Object.fromEntries(custom.map((f) => [f.id, f])) }),
    [custom],
  )
  const list: Food[] = useMemo(() => {
    if (text.trim().length >= 2)
      return byCuisine(searchFoods(text, [...custom, ...FOODS], 40), cuisine).slice(0, 40)
    const frequent = frequentIds(cuisine)
    if (tab === 'frequent') return frequent.map((id) => byId[id]).filter(Boolean)
    if (tab === 'recent')
      return (recent.length ? recent : frequent).map((id) => byId[id]).filter(Boolean)
    if (tab === 'mine') return custom
    const base =
      tab === 'all'
        ? [...custom, ...byCuisine(FOODS, cuisine)]
        : FOODS.filter((f) => f.cuisine === tab)
    const allowed = CATS.find((c) => c.key === cat)?.cats
    return allowed ? base.filter((f) => allowed.includes(f.category)) : base
  }, [text, tab, cat, recent, custom, byId, cuisine])

  const existing =
    slot === 'extra' ? undefined : meals.find((m) => m.date === date && m.slot === slot)
  const set = (id: string, n: number) => {
    tap()
    setCounts((c) => ({ ...c, [id]: Math.max(0, Math.min(20, Math.round(n * 100) / 100)) }))
  }

  const chosen = Object.entries(counts).filter(([, n]) => n > 0)
  const items: MealItem[] = [
    ...chosen.map(([id, n]) => itemFromFood(byId[id], n, 'manual')),
    ...parsed,
  ]
  const kcal = items.reduce((a, i) => a + i.per.kcal * i.qty, 0)
  const portions = chosen.reduce((a, [, n]) => a + n, 0) + parsed.reduce((a, i) => a + i.qty, 0)

  const parse = async () => {
    const t = text.trim()
    if (!t) return
    setBusy(true)
    const r = await withAi(() => parseFoodText(gemini, { model: models.text, text: t, cuisine }))
    let found: MealItem[] = r.ok ? r.value : []
    if (!r.ok) {
      found = parseFoodTextLocally(t)
      if (!found.length) aiToast(r.message)
    }
    setBusy(false)
    if (!found.length)
      return toast(
        `Could not find foods in that sentence. Try “${cuisine === 'global' ? '2 eggs and a slice of toast' : '2 roti and a katori dal'}”.`,
        {
          icon: 'sparkle',
        },
      )
    // Table foods go into the steppers; anything else stays as its own row.
    const next = { ...counts }
    const rest: MealItem[] = []
    for (const it of found) {
      if (it.foodId && byId[it.foodId])
        next[it.foodId] = Math.round(((next[it.foodId] ?? 0) + it.qty) * 100) / 100
      else rest.push(it)
    }
    setCounts(next)
    setParsed((p) => [...p, ...rest])
    setText('')
    success()
  }

  const save = () => {
    if (!items.length) return
    addItems(date, slot, items, !!existing)
    success()
    toast(`Added to ${SLOT_LABEL[slot].toLowerCase()}`)
    router.back()
  }

  return (
    <Screen
      orbs={[
        { tone: 'ember', strength: 0.3, size: 540, right: -240, top: -120 },
        { tone: 'sage', strength: 0.3, size: 520, left: -260, bottom: -220 },
      ]}
    >
      <ModalHeader
        left={<IconButton icon="close" label="Close" onClick={() => router.back()} />}
        title={`Add to ${SLOT_LABEL[slot].toLowerCase()}`}
        right={<IconButton icon="camera" label="Scan instead" href={`/scan/?slot=${slot}`} />}
      />
      <form
        onSubmit={(e) => {
          e.preventDefault()
          void parse()
        }}
        style={{ margin: 0 }}
      >
        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 10,
            minHeight: 58,
            padding: '0 8px 0 16px',
            borderRadius: 22,
            background: 'rgba(255,199,176,0.06)',
            border: '1px solid rgba(255,199,176,0.25)',
          }}
        >
          <Icon
            name={text.trim().length >= 2 ? 'search' : 'sparkle'}
            size={18}
            style={{ color: '#FFC7B0', animation: busy ? 'sy-pulse 1s infinite' : undefined }}
          />
          <span className="sy-sr-only">Search foods or describe what you ate</span>
          <input
            type="text"
            enterKeyHint="done"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder={
              cuisine === 'global'
                ? 'Search foods or “a slice of pizza and a latte”'
                : 'Search foods or “2 more roti and a katori of dahi”'
            }
            style={{
              flexGrow: 1,
              minWidth: 0,
              height: 44,
              border: 0,
              outline: 'none',
              background: 'transparent',
              font: 'inherit',
              fontSize: 14.5,
              color: '#F3F1EC',
            }}
          />
          {text.trim() ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
              <IconButton
                icon="close"
                label="Clear search"
                size={36}
                iconSize={16}
                variant="plain"
                onClick={() => setText('')}
                style={{ color: 'rgba(243,241,236,0.65)' }}
              />
              <IconButton
                icon="arrowUp"
                label="Understand this sentence"
                size={42}
                iconSize={18}
                variant="bone"
                onClick={() => void parse()}
                disabled={busy}
              />
            </div>
          ) : (
            <IconButton
              icon="mic"
              label="Speak instead"
              size={42}
              iconSize={18}
              variant="plain"
              style={{ background: 'rgba(255,255,255,0.08)' }}
              onClick={() =>
                toast('Tap the mic on your keyboard and say what you ate.', { icon: 'mic' })
              }
            />
          )}
        </label>
      </form>
      <div
        className="hide-scroll"
        style={{ display: 'flex', gap: 8, overflowX: 'auto', margin: '0 -20px', padding: '0 20px' }}
      >
        {(
          [
            ['frequent', 'Frequent'],
            ['all', 'All'],
            ...(cuisine === 'global'
              ? [
                  ['global', 'Global'],
                  ['indian', 'Indian'],
                ]
              : [
                  ['indian', 'Indian'],
                  ['global', 'Global'],
                ]),
            ['recent', 'Recent'],
            ['mine', 'My foods'],
          ] as [Tab, string][]
        ).map(([k, label]) => {
          const on = tab === k && text.trim().length < 2
          return (
            <button
              key={k}
              type="button"
              aria-pressed={on}
              onClick={() => {
                setTab(k)
                setCat('all')
                setText('')
              }}
              style={{
                height: 36,
                padding: '0 14px',
                borderRadius: 18,
                display: 'flex',
                alignItems: 'center',
                font: 'inherit',
                fontSize: 13,
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                background: on ? '#F3F1EC' : 'transparent',
                color: on ? '#0B0F0D' : 'rgba(243,241,236,0.75)',
                fontWeight: on ? 500 : 400,
                border: on ? '1px solid #F3F1EC' : '1px solid rgba(255,255,255,0.1)',
              }}
            >
              {label}
            </button>
          )
        })}
      </div>
      {text.trim().length < 2 && (tab === 'all' || tab === 'indian' || tab === 'global') ? (
        <div
          className="hide-scroll"
          style={{
            display: 'flex',
            gap: 6,
            overflowX: 'auto',
            margin: '0 -20px',
            padding: '0 20px',
          }}
        >
          {CATS.map((c) => {
            const on = cat === c.key
            return (
              <button
                key={c.key}
                type="button"
                aria-pressed={on}
                onClick={() => setCat(c.key)}
                style={{
                  height: 30,
                  padding: '0 11px',
                  borderRadius: 15,
                  display: 'flex',
                  alignItems: 'center',
                  font: 'inherit',
                  fontSize: 12,
                  whiteSpace: 'nowrap',
                  cursor: 'pointer',
                  background: on ? 'rgba(255,199,176,0.16)' : 'rgba(255,255,255,0.04)',
                  color: on ? '#FFD6C4' : 'rgba(243,241,236,0.65)',
                  border: on
                    ? '1px solid rgba(255,199,176,0.4)'
                    : '1px solid rgba(255,255,255,0.08)',
                }}
              >
                {c.label}
              </button>
            )
          })}
        </div>
      ) : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 6, paddingBottom: 130 }}>
        <AnimatePresence initial={false}>
          {parsed.map((it) => (
            <motion.div
              key={it.id}
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto',
                alignItems: 'center',
                gap: 10,
                height: 60,
                padding: '0 8px 0 16px',
                borderRadius: 20,
                background: 'rgba(255,199,176,0.08)',
                border: '1px solid rgba(255,199,176,0.3)',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <span style={{ fontSize: 15 }}>{it.name}</span>
                <span className="sy-mono" style={{ fontSize: 11, color: 'rgba(243,241,236,0.55)' }}>
                  {it.qty} {it.unit} · {Math.round(it.per.kcal * it.qty)} kcal · Gemini
                </span>
              </div>
              <IconButton
                icon="close"
                label={`Remove ${it.name}`}
                variant="plain"
                onClick={() => setParsed((p) => p.filter((x) => x.id !== it.id))}
              />
            </motion.div>
          ))}
        </AnimatePresence>
        {list.map((f) => {
          const n = counts[f.id] ?? 0
          return (
            <div
              key={f.id}
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto',
                alignItems: 'center',
                gap: 10,
                height: 60,
                padding: '0 8px 0 16px',
                borderRadius: 20,
                background: n ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.03)',
                border: `1px solid ${n ? 'rgba(255,199,176,0.3)' : 'rgba(255,255,255,0.07)'}`,
                transition: 'background 250ms, border-color 250ms',
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
                <span
                  style={{
                    fontSize: 15,
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {f.name}
                </span>
                <span
                  className="sy-mono"
                  style={{
                    fontSize: 11,
                    color: 'rgba(243,241,236,0.55)',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {fmtFoodLabel(f.unitLabel, units)} · {f.kcal} kcal
                </span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 2 }}>
                <IconButton
                  icon="minus"
                  label={`One less ${f.name}`}
                  variant="plain"
                  onClick={() => set(f.id, n - (n % 1 ? n % 1 : 1))}
                  style={{ opacity: n ? 1 : 0.35 }}
                  disabled={!n}
                />
                <span
                  className="sy-dot"
                  style={{ minWidth: 26, textAlign: 'center', fontSize: 20 }}
                >
                  {n === 0.5 ? '½' : n}
                </span>
                <IconButton
                  icon="plus"
                  label={`One more ${f.name}`}
                  variant="plain"
                  onClick={() => set(f.id, Math.floor(n) + 1)}
                  style={{ background: 'rgba(255,255,255,0.08)' }}
                />
              </div>
            </div>
          )
        })}
        {tab === 'mine' && text.trim().length < 2 ? (
          <PillButton
            variant="outline"
            icon="plus"
            height={52}
            block
            onClick={() => setCreateOpen(true)}
            style={{ borderStyle: 'dashed' }}
          >
            Create a food
          </PillButton>
        ) : null}
        {text.trim().length >= 2 ? (
          <PillButton
            variant="glass"
            icon="sparkle"
            height={48}
            block
            disabled={busy}
            onClick={() => void parse()}
          >
            {busy ? 'Estimating with Gemini…' : `Ask Gemini to estimate “${text.trim()}”`}
          </PillButton>
        ) : null}
        {list.length === 0 && tab !== 'mine' && text.trim().length < 2 ? (
          <p style={{ textAlign: 'center', color: 'rgba(243,241,236,0.55)', fontSize: 13 }}>
            No foods in this category.
          </p>
        ) : null}
      </div>

      <div
        style={{
          position: 'fixed',
          left: 0,
          right: 0,
          bottom: 0,
          height: 220,
          background:
            'linear-gradient(180deg, rgba(11,15,13,0) 0%, rgba(11,15,13,0.9) 45%, #0B0F0D 100%)',
          pointerEvents: 'none',
          zIndex: 20,
        }}
      />
      <div
        className="sy-glass-dark"
        style={{
          position: 'fixed',
          left: 16,
          right: 16,
          bottom: 'calc(26px + var(--sy-safe-bottom))',
          maxWidth: 460,
          margin: '0 auto',
          display: 'flex',
          alignItems: 'center',
          gap: 10,
          padding: '10px 10px 10px 20px',
          borderRadius: 36,
          zIndex: 30,
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 2, flexGrow: 1 }}>
          <span style={{ fontSize: 13, color: 'rgba(243,241,236,0.66)' }}>
            {items.length
              ? `${items.length} ${items.length === 1 ? 'food' : 'foods'} · ${portions} ${portions === 1 ? 'portion' : 'portions'}`
              : 'Nothing selected'}
          </span>
          <span style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
            <span className="sy-dot" style={{ fontSize: 26, lineHeight: 1 }}>
              {Math.round(kcal).toLocaleString('en-IN')}
            </span>
            <span style={{ fontSize: 12, color: 'rgba(243,241,236,0.6)' }}>kcal</span>
          </span>
        </div>
        <PillButton icon="check" height={52} fontSize={15} onClick={save} disabled={!items.length}>
          Add to {SLOT_LABEL[slot].toLowerCase()}
        </PillButton>
      </div>
      <CreateFoodSheet
        open={createOpen}
        onClose={() => setCreateOpen(false)}
        onCreated={(f) => set(f.id, 1)}
      />
    </Screen>
  )
}

function CreateFoodSheet({
  open,
  onClose,
  onCreated,
}: {
  open: boolean
  onClose: () => void
  onCreated: (f: Food) => void
}) {
  const addCustomFood = useNutrition((s) => s.addCustomFood)
  const [v, setV] = useState({
    name: '',
    unitLabel: '1 serving',
    kcal: '',
    protein: '',
    carbs: '',
    fat: '',
  })
  const num = (s: string) => Math.max(0, Number(s) || 0)
  const ok = v.name.trim().length > 1 && num(v.kcal) > 0
  return (
    <BottomSheet open={open} onClose={onClose} title="Create a food">
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <TextField
          label="Name"
          value={v.name}
          placeholder="Mum's rajma"
          onChange={(e) => setV({ ...v, name: e.target.value })}
        />
        <TextField
          label="One serving is"
          value={v.unitLabel}
          onChange={(e) => setV({ ...v, unitLabel: e.target.value })}
        />
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
          <TextField
            label="Calories"
            inputMode="decimal"
            suffix="kcal"
            value={v.kcal}
            onChange={(e) => setV({ ...v, kcal: e.target.value })}
          />
          <TextField
            label="Protein"
            inputMode="decimal"
            suffix="g"
            value={v.protein}
            onChange={(e) => setV({ ...v, protein: e.target.value })}
          />
          <TextField
            label="Carbs"
            inputMode="decimal"
            suffix="g"
            value={v.carbs}
            onChange={(e) => setV({ ...v, carbs: e.target.value })}
          />
          <TextField
            label="Fat"
            inputMode="decimal"
            suffix="g"
            value={v.fat}
            onChange={(e) => setV({ ...v, fat: e.target.value })}
          />
        </div>
        <PillButton
          block
          disabled={!ok}
          onClick={() => {
            const f = addCustomFood({
              name: v.name.trim(),
              cuisine: useProfile.getState().cuisine === 'global' ? 'global' : 'indian',
              category: 'snack',
              unit: 'serving',
              unitLabel: v.unitLabel || '1 serving',
              gramsPerUnit: 100,
              kcal: num(v.kcal),
              protein: num(v.protein),
              carbs: num(v.carbs),
              fat: num(v.fat),
            })
            onCreated(f)
            setV({ name: '', unitLabel: '1 serving', kcal: '', protein: '', carbs: '', fat: '' })
            onClose()
          }}
        >
          Save food
        </PillButton>
      </div>
    </BottomSheet>
  )
}
