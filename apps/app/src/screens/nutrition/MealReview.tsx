'use client'

import {
  type Ask,
  type AskOption,
  amountHint,
  amountOf,
  amountText,
  answerAsk,
  FOOD_BY_ID,
  type FoodPart,
  formatQty,
  INGREDIENTS,
  type Ingredient,
  itemFromFood,
  itemMacros,
  type Meal,
  type MealItem,
  type MealSlot,
  macroSplit,
  mealTotals,
  nice,
  partFrom,
  partMacros,
  partsOf,
  SLOT_LABEL,
  setPart,
  withParts,
} from '@syntropy/nutrition'
import {
  BottomSheet,
  GlassCard,
  Icon,
  IconButton,
  PillButton,
  PillStepper,
  Screen,
  TextField,
} from '@syntropy/ui'
import { AnimatePresence, motion } from 'motion/react'
import Link from 'next/link'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { BottomBar, ModalHeader } from '@/components/BottomBar'
import { MealThumb } from '@/components/ThaliArt'
import { fmt, hhmm, relDay, today } from '@/lib/dates'
import { commitMeal } from '@/lib/meals'
import { success, tap } from '@/platform/haptics'
import { deletePhoto, loadPhoto } from '@/platform/storage'
import { toast, useNutrition } from '@/stores'

const DOTS = [
  '#E2B06A',
  '#F2BE55',
  '#FFFFFF',
  '#8DAF5C',
  '#CFE3F2',
  '#FFD98A',
  '#9FC46E',
  '#F2703A',
  '#4FA9D6',
]
const QUICK: [string, number, string][] = [
  ['roti', 1, '1 roti'],
  ['dahi', 1, '1 katori dahi'],
  ['rice', 0.5, '½ rice'],
]
const SLOTS: MealSlot[] = ['breakfast', 'lunch', 'snack', 'dinner', 'extra']

/**
 * Meal.dc.html. Two modes: reviewing a fresh scan (the draft; nothing saved until "Log to …")
 * and editing a logged meal (?id=). A dish that was described or photographed lists its ingredients,
 * each amount one tap from being right, and asks about what was left out (usually the cooking fat). "Ate more later?" adds to the same meal and tags it.
 */
export function MealReviewScreen() {
  const router = useRouter()
  const id = useSearchParams().get('id')
  const store = useNutrition()
  const logged = id ? store.meals.find((m) => m.id === id) : undefined
  const draft = store.draft
  const editing = !!logged

  const [items, setItems] = useState<MealItem[]>(() =>
    logged ? logged.items : (draft?.items ?? []),
  )
  const [slot, setSlot] = useState<MealSlot>(logged?.slot ?? draft?.slot ?? 'lunch')
  const [date, setDate] = useState(logged?.date ?? draft?.date ?? today())
  const [time, setTime] = useState(logged?.time ?? draft?.time ?? hhmm())
  const [asks] = useState<Record<string, Ask>>(draft?.asks ?? {})
  const [picked, setPicked] = useState<Record<string, number>>({})
  /** The dishes as first understood, so that an answer can be changed. */
  const [first] = useState<Record<string, MealItem>>(() =>
    Object.fromEntries(items.map((i) => [i.id, i])),
  )
  const [adding, setAdding] = useState<string | null>(null)
  const [slotOpen, setSlotOpen] = useState(false)
  const [photo, setPhoto] = useState<string | null>(null)
  const photoId = logged?.photoId ?? draft?.photoId
  const title = logged?.title ?? draft?.title ?? SLOT_LABEL[slot]

  useEffect(() => {
    if (photoId) void loadPhoto(photoId).then(setPhoto)
  }, [photoId])

  const tot = mealTotals({ items })
  const split = macroSplit(tot)
  const kicker = `${SLOT_LABEL[slot].toUpperCase()}${title && title !== SLOT_LABEL[slot] ? ` ${title.toUpperCase()}` : ''} · ${date === today() ? '' : `${relDay(date).toUpperCase()} `}${time}`

  const setQty = (itemId: string, qty: number) => {
    setItems((xs) =>
      xs
        .map((x) => (x.id === itemId ? { ...x, qty } : x))
        .filter((x) => x.qty > 0 || x.source === 'photo'),
    )
  }
  const change = (itemId: string, f: (i: MealItem) => MealItem) =>
    setItems((xs) => xs.map((x) => (x.id === itemId ? f(x) : x)))
  const answer = (itemId: string, n: number, o: AskOption) => {
    tap()
    const was = picked[itemId]
    setPicked((p) => ({ ...p, [itemId]: n }))
    change(itemId, (x) => {
      // A new recipe replaces the dish; an amount changes the dish as it is now.
      const from = o.text ? first[itemId] : was == null ? x : withoutAnswer(x, asks[itemId], was)
      return { ...answerAsk({ item: from }, o).item, addedLater: x.addedLater }
    })
  }
  /** Leaving for a moment to look something up: hold on to everything as it is now. */
  const keep = () => {
    if (draft)
      store.setDraft({
        ...draft,
        items,
        slot,
        date,
        time,
        missed: [],
        asks: Object.fromEntries(Object.entries(asks).filter(([k]) => picked[k] == null)),
      })
  }
  const addLater = (foodId: string, qty: number) => {
    tap()
    setItems((xs) => {
      const hit = xs.find((x) => x.foodId === foodId)
      if (hit) return xs.map((x) => (x === hit ? { ...x, qty: x.qty + qty, addedLater: true } : x))
      return [...xs, itemFromFood(FOOD_BY_ID[foodId], qty, 'manual', { addedLater: true })]
    })
  }

  const save = () => {
    const kept = items.filter((i) => i.qty > 0)
    if (!kept.length) return
    if (editing && logged) {
      store.updateMeal(logged.id, { items: kept, slot, date, time })
      toast('Meal updated')
    } else {
      commitMeal({ slot, date, time, items: kept, title: draft?.title, photoId: draft?.photoId })
      toast(`Logged to ${SLOT_LABEL[slot].toLowerCase()}`)
    }
    success()
    router.replace(date === today() ? '/food/' : `/food/?d=${date}`)
  }

  const remove = () => {
    if (!logged) return
    store.removeMeal(logged.id)
    if (logged.photoId) void deletePhoto(logged.photoId)
    toast('Meal deleted', { icon: 'trash' })
    router.replace('/food/')
  }

  const addedLabel = (it: MealItem) => {
    const extra = it.baseQty != null ? it.qty - it.baseQty : it.addedLater ? it.qty : 0
    return extra > 0 ? `+${extra === 0.5 ? '½' : extra} added` : null
  }

  const dishes = items.filter((i) => i.parts?.length)
  const plain = items.filter((i) => !i.parts?.length)
  const addingTo = items.find((i) => i.id === adding)

  const dots = useMemo(() => new Map(items.map((it, i) => [it.id, DOTS[i % DOTS.length]])), [items])

  if (!editing && !draft) {
    return (
      <Screen>
        <ModalHeader
          left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
          title="Review meal"
        />
        <GlassCard padding={20}>
          <p style={{ margin: 0, color: 'var(--sy-ink-mid)' }}>
            Nothing to review. Say what you ate or scan a plate first.
          </p>
        </GlassCard>
        <PillButton href="/meal/add/?speak=1" icon="mic">
          Say what you ate
        </PillButton>
        <PillButton href="/scan/" icon="scan" variant="glass">
          Scan a plate
        </PillButton>
      </Screen>
    )
  }

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
        title={editing ? 'Meal' : 'Review meal'}
        right={
          <button
            type="button"
            aria-label={`Meal slot: ${SLOT_LABEL[slot]}`}
            onClick={() => setSlotOpen(true)}
            className="sy-glass"
            style={{
              height: 44,
              padding: '0 12px 0 16px',
              borderRadius: 22,
              display: 'flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 14,
              font: 'inherit',
              color: '#FFFFFF',
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            {SLOT_LABEL[slot]}
            <Icon name="chevronDown" size={16} />
          </button>
        }
      />
      <div style={{ display: 'flex', gap: 16, alignItems: 'center' }}>
        <MealThumb src={photo} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4, flexGrow: 1, minWidth: 0 }}>
          <div
            className="sy-mono"
            style={{
              fontSize: 10.5,
              color: 'var(--sy-ink-soft)',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {kicker}
          </div>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 6 }}>
            <span className="sy-dot" style={{ fontSize: 50, lineHeight: 0.95 }}>
              {fmt(Math.round(tot.kcal))}
            </span>
            <span style={{ fontSize: 14, color: 'var(--sy-ink-soft)' }}>kcal</span>
          </div>
          <div className="sy-mono" style={{ fontSize: 11.5, color: 'var(--sy-ink-mid)' }}>
            P {Math.round(tot.protein)} g · C {Math.round(tot.carbs)} g · F {Math.round(tot.fat)} g
          </div>
        </div>
      </div>
      <div aria-hidden="true" style={{ display: 'flex', gap: 4, height: 8 }}>
        {[
          [split.protein, '#9FC46E'],
          [split.carbs, '#FFD98A'],
          [split.fat, '#F2703A'],
        ].map(([w, c]) => (
          <motion.div
            key={c as string}
            animate={{ width: `calc(${((w as number) * 100).toFixed(1)}% - 3px)` }}
            transition={{ type: 'spring', stiffness: 120, damping: 20 }}
            style={{ height: 8, borderRadius: 4, background: c as string }}
          />
        ))}
      </div>

      {dishes.map((d) => {
        const ask = asks[d.id]
        // Until a recipe is chosen the ingredients are a guess, so the question stands alone.
        const open = !ask?.options.some((o) => o.text) || picked[d.id] != null
        return (
          <GlassCard
            key={d.id}
            as="section"
            aria-label={d.name}
            radius={28}
            padding="14px 14px 14px 16px"
            style={{ display: 'flex', flexDirection: 'column', gap: 4 }}
          >
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'minmax(0,1fr) auto',
                alignItems: 'center',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                <span style={{ fontSize: 17, letterSpacing: '-0.02em' }}>{d.name}</span>
                <span className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
                  {Math.round(itemMacros(d).kcal)} kcal · P {Math.round(itemMacros(d).protein)} g
                </span>
              </div>
              <PillStepper
                label={`portion of ${d.name}`}
                value={d.qty}
                step={d.unit === 'pc' ? 1 : 0.5}
                min={0}
                max={20}
                onChange={(v) => setQty(d.id, v)}
                display={formatQty(d.qty, d.unit)}
              />
            </div>
            {open
              ? partsOf(d).map((p) => (
                  <PartRow
                    key={p.id}
                    part={p}
                    onChange={(g) =>
                      change(d.id, (x) => setPart({ ...x, parts: partsOf(x) }, p.id, g))
                    }
                  />
                ))
              : null}
            {ask ? (
              <div
                role="group"
                aria-label={ask.q}
                style={{ display: 'flex', flexDirection: 'column', gap: 9, paddingTop: 10 }}
              >
                <span style={{ fontSize: 14, color: '#FFE9BD' }}>{ask.q}</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {ask.options.map((o, n) => {
                    const on = picked[d.id] === n
                    return (
                      <button
                        key={o.label}
                        type="button"
                        aria-pressed={on}
                        onClick={() => answer(d.id, n, o)}
                        style={{
                          minHeight: 44,
                          padding: '0 15px',
                          borderRadius: 22,
                          font: 'inherit',
                          fontSize: 13.5,
                          cursor: 'pointer',
                          background: on ? '#FFFFFF' : 'rgba(255,217,138,0.08)',
                          color: on ? '#0A0A0A' : '#FFE9BD',
                          border: `1px solid ${on ? '#FFFFFF' : 'rgba(255,217,138,0.28)'}`,
                        }}
                      >
                        {o.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            ) : null}
            {open ? (
              <button
                type="button"
                onClick={() => setAdding(d.id)}
                style={{
                  alignSelf: 'flex-start',
                  minHeight: 44,
                  padding: 0,
                  border: 0,
                  background: 'transparent',
                  font: 'inherit',
                  fontSize: 13.5,
                  color: '#FFD98A',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  cursor: 'pointer',
                }}
              >
                <Icon name="plus" size={15} />
                Add an ingredient
              </button>
            ) : null}
          </GlassCard>
        )
      })}

      {draft?.missed?.length ? (
        <GlassCard
          radius={24}
          padding={16}
          style={{ display: 'flex', alignItems: 'center', gap: 12, fontSize: 14 }}
        >
          <span style={{ flexGrow: 1, lineHeight: 1.45 }}>
            I did not get “{draft.missed.join(' ')}”.
          </span>
          <PillButton
            variant="outline"
            height={44}
            icon="search"
            iconSize={15}
            onClick={() => {
              keep()
              router.push(
                `/meal/add/?draft=1&slot=${slot}&d=${date}&q=${encodeURIComponent(draft.missed?.join(' ') ?? '')}`,
              )
            }}
          >
            Find it
          </PillButton>
        </GlassCard>
      ) : null}

      {plain.length ? (
        <GlassCard as="section" aria-label="Foods" radius={28} padding="2px 14px 2px 16px">
          <AnimatePresence initial={false}>
            {plain.map((it) => {
              const tag = addedLabel(it)
              const kcal = Math.round(itemMacros(it).kcal)
              const step = FOOD_BY_ID[it.foodId ?? '']?.step ?? (it.unit === 'katori' ? 0.5 : 1)
              return (
                <motion.div
                  key={it.id}
                  layout
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: 58 }}
                  exit={{ opacity: 0, height: 0 }}
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'minmax(0,1fr) auto',
                    alignItems: 'center',
                    gap: 10,
                    borderBottom: '1px solid rgba(255,255,255,0.07)',
                    overflow: 'hidden',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                      <span
                        style={{
                          width: 8,
                          height: 8,
                          borderRadius: 4,
                          background: dots.get(it.id),
                          flexShrink: 0,
                        }}
                      />
                      <span
                        style={{
                          fontSize: 15,
                          letterSpacing: '-0.01em',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis',
                        }}
                      >
                        {it.name}
                      </span>
                      {tag ? (
                        <span
                          style={{
                            height: 20,
                            padding: '0 7px',
                            borderRadius: 10,
                            display: 'flex',
                            alignItems: 'center',
                            fontSize: 10.5,
                            background: 'rgba(255,217,138,0.14)',
                            color: '#FFE9BD',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {tag}
                        </span>
                      ) : null}
                    </div>
                    <span
                      className="sy-mono"
                      style={{ fontSize: 11, color: 'var(--sy-ink-soft)', paddingLeft: 16 }}
                    >
                      {kcal} kcal
                    </span>
                  </div>
                  <PillStepper
                    label={it.name}
                    value={it.qty}
                    step={step}
                    min={0}
                    max={20}
                    onChange={(v) => setQty(it.id, v)}
                    display={formatQty(it.qty, it.unit)}
                  />
                </motion.div>
              )
            })}
          </AnimatePresence>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              height: 40,
              fontSize: 11.5,
              color: 'var(--sy-ink-soft)',
            }}
          >
            <span>Portions in pieces, bowls, cups and katoris (150 g)</span>
          </div>
        </GlassCard>
      ) : null}

      <section
        aria-label="Add more to this meal"
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'baseline',
            padding: '0 4px',
          }}
        >
          <span style={{ fontSize: 15 }}>{editing ? 'Ate more later?' : 'Anything else?'}</span>
          <Link
            href={`/meal/add/?slot=${slot}&d=${date}${editing ? '' : '&draft=1'}`}
            onClick={keep}
            style={{ fontSize: 13, color: '#FFD98A' }}
          >
            Search foods
          </Link>
        </div>
        <div className="hide-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
          {QUICK.map(([fid, q, label]) => (
            <button
              key={fid}
              type="button"
              onClick={() => addLater(fid, q)}
              style={{
                height: 44,
                padding: '0 14px',
                borderRadius: 22,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                fontSize: 13.5,
                font: 'inherit',
                whiteSpace: 'nowrap',
                cursor: 'pointer',
                background: 'rgba(255,217,138,0.08)',
                border: '1px solid rgba(255,217,138,0.28)',
                color: '#FFE9BD',
              }}
            >
              <Icon name="plus" size={15} />
              {label}
            </button>
          ))}
        </div>
      </section>
      {editing ? (
        <PillButton
          variant="ghost"
          icon="trash"
          height={44}
          onClick={remove}
          style={{ alignSelf: 'center', color: 'var(--sy-ink-soft)' }}
        >
          Delete this meal
        </PillButton>
      ) : null}
      <div style={{ height: 96 }} />

      <BottomBar gap={10}>
        {editing ? null : (
          <PillButton
            variant="glass"
            fontSize={15}
            icon={draft?.said ? 'mic' : undefined}
            href={draft?.said ? `/meal/add/?speak=1&slot=${slot}&d=${date}` : `/scan/?slot=${slot}`}
            style={{ padding: '0 22px' }}
          >
            {draft?.said ? 'Again' : 'Retake'}
          </PillButton>
        )}
        <PillButton icon="check" block onClick={save} disabled={!items.some((i) => i.qty > 0)}>
          {editing ? 'Save meal' : `Log to ${SLOT_LABEL[slot].toLowerCase()}`}
        </PillButton>
      </BottomBar>

      <BottomSheet open={slotOpen} onClose={() => setSlotOpen(false)} title="Which meal?">
        <div style={{ display: 'grid', gap: 8 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <TextField
              label="Day"
              type="date"
              value={date}
              max={today()}
              onChange={(e) => e.target.value && setDate(e.target.value)}
            />
            <TextField
              label="Time"
              type="time"
              value={time}
              onChange={(e) => e.target.value && setTime(e.target.value)}
            />
          </div>
          {SLOTS.map((s) => (
            <PillButton
              key={s}
              variant={s === slot ? 'primary' : 'glass'}
              height={52}
              block
              onClick={() => {
                setSlot(s)
                setSlotOpen(false)
              }}
            >
              {SLOT_LABEL[s]}
            </PillButton>
          ))}
        </div>
      </BottomSheet>
      <IngredientSheet
        name={addingTo?.name}
        onClose={() => setAdding(null)}
        onPick={(ing) => {
          if (addingTo)
            change(addingTo.id, (x) => withParts(x, [...partsOf(x), partFrom(ing, ing.usual)]))
          setAdding(null)
        }}
      />
    </Screen>
  )
}

/** Takes back the amount an earlier answer added, before the next answer adds its own. */
function withoutAnswer(x: MealItem, a: Ask, n: number): MealItem {
  const was = a.options[n]?.part
  if (!was || a.options.every((o) => o.part?.name === was.name)) return x
  const it = answerAsk({ item: x }, { label: '', part: { ...was, grams: 1 } }).item.parts?.at(-1)
  return withParts(
    x,
    (x.parts ?? []).filter((p) => p.name !== it?.name && (!p.ingId || p.ingId !== it?.ingId)),
  )
}

/** One ingredient, counted the way people measure it: eggs, spoons, katoris or grams. */
function PartRow({ part, onChange }: { part: FoodPart; onChange: (grams: number) => void }) {
  // The unit stays put while the amount changes, so spoons do not turn into grams mid-tap.
  const [unit] = useState(() => amountOf(part))
  const a = { ...unit, n: part.grams / unit.each }
  return (
    <div
      style={{
        display: 'grid',
        gridTemplateColumns: 'minmax(0,1fr) auto',
        alignItems: 'center',
        gap: 10,
        minHeight: 56,
        borderTop: '1px solid rgba(255,255,255,0.07)',
      }}
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, minWidth: 0 }}>
        <span style={{ fontSize: 14.5 }}>{part.name}</span>
        <span className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
          {part.per100.kcal ? `${Math.round(partMacros(part).kcal)} kcal` : 'no calories'}
          {a.unit === 'g' ? '' : ` · ${amountHint(a)}`}
        </span>
      </div>
      {part.per100.kcal ? (
        <PillStepper
          label={part.name.toLowerCase()}
          value={Math.round(a.n * 100) / 100}
          step={a.step}
          min={0}
          max={a.unit === 'g' ? 1500 : 30}
          display={a.unit === 'g' ? amountText(a) : nice(a.n)}
          onChange={(n) => onChange(n * a.each)}
        />
      ) : null}
    </div>
  )
}

function IngredientSheet({
  name,
  onClose,
  onPick,
}: {
  name?: string
  onClose: () => void
  onPick: (i: Ingredient) => void
}) {
  const [q, setQ] = useState('')
  const found = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2)
      return ['oil', 'ghee', 'butter', 'cheese', 'onion', 'sugar'].flatMap((n) => {
        const i = INGREDIENTS.find((x) => x.name.toLowerCase() === n || x.aliases.includes(n))
        return i ? [i] : []
      })
    return INGREDIENTS.filter((i) =>
      [i.name, ...i.aliases].some((n) => n.toLowerCase().includes(t)),
    )
      .sort((a, b) => a.name.length - b.name.length)
      .slice(0, 6)
  }, [q])
  return (
    <BottomSheet open={name != null} onClose={onClose} title={`Add to ${name ?? 'this dish'}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
        <TextField
          label="Ingredient"
          placeholder="Oil, cheese, onion"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        {found.map((i) => {
          const p = partFrom(i, i.usual)
          return (
            <button
              key={i.id}
              type="button"
              onClick={() => {
                tap()
                setQ('')
                onPick(i)
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                minHeight: 56,
                padding: '0 16px',
                borderRadius: 'var(--sq-18)',
                border: '1px solid rgba(255,255,255,0.08)',
                background: 'rgba(255,255,255,0.04)',
                color: '#FFFFFF',
                font: 'inherit',
                fontSize: 14.5,
                textAlign: 'left',
                cursor: 'pointer',
              }}
            >
              {i.name}
              <span className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
                {amountText(amountOf(p))} · {Math.round(partMacros(p).kcal)} kcal
              </span>
            </button>
          )
        })}
      </div>
    </BottomSheet>
  )
}

export type { Meal }
