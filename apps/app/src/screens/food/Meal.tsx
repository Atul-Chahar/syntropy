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
  frequentIds,
  INGREDIENTS,
  type Ingredient,
  itemFromFood,
  itemMacros,
  MAIN_SLOTS,
  type Meal,
  type MealItem,
  type MealSlot,
  mealTotals,
  nice,
  partFrom,
  partMacros,
  partsOf,
  setPart,
  withParts,
} from '@syntropy/nutrition'
import {
  Button,
  Chips,
  Empty,
  Field,
  Icon,
  Num,
  Page,
  Panel,
  Section,
  Seg,
  Sheet,
  Stepper,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { hhmm, relDay, today } from '@/lib/dates'
import { addTo, commitMeal, savedTo, slotName, slotNow } from '@/lib/meals'
import { success, tap } from '@/platform/haptics'
import { deletePhoto, loadPhoto } from '@/platform/storage'
import { toast, useNutrition, useProfile, useUi } from '@/stores'
import s from './Meal.module.css'

const SLOTS: MealSlot[] = [...MAIN_SLOTS, 'extra']

/**
 * What is about to be saved, or what was saved: every dish with its ingredients, each amount one
 * tap from being right.
 */
export function MealScreen() {
  const id = useSearchParams().get('id')
  const logged = useNutrition((n) => (id ? n.meals.find((m) => m.id === id) : undefined))
  const draft = useNutrition((n) => n.draft)
  const router = useRouter()
  if (id ? !logged : !draft)
    return (
      <Page title="Meal" back={() => router.push('/food/')}>
        <Empty
          title="Nothing to check"
          action={
            <Button
              kind="solid"
              icon="mic"
              onClick={() => useUi.getState().set({ talk: { mode: 'voice', hint: 'food' } })}
            >
              Say what you ate
            </Button>
          }
        >
          Say it, photograph it or look it up, and it shows here before anything is saved.
        </Empty>
      </Page>
    )
  return <Editor key={id ?? 'draft'} logged={logged} />
}

function Editor({ logged }: { logged?: Meal }) {
  const router = useRouter()
  const store = useNutrition()
  const draft = logged ? null : store.draft
  const cuisine = useProfile((p) => p.cuisine)
  const [items, setItems] = useState<MealItem[]>(logged?.items ?? draft?.items ?? [])
  const [asks] = useState<Record<string, Ask>>(draft?.asks ?? {})
  const [picked, setPicked] = useState<Record<string, number>>({})
  /** The dishes as they were first understood, so that an answer can be changed. */
  const [base] = useState<Record<string, MealItem>>(() =>
    Object.fromEntries(items.map((i) => [i.id, i])),
  )
  const [slot, setSlot] = useState<MealSlot>(logged?.slot ?? draft?.slot ?? slotNow())
  const [date, setDate] = useState(logged?.date ?? draft?.date ?? today())
  const [time, setTime] = useState(logged?.time ?? draft?.time ?? hhmm())
  const [when, setWhen] = useState(false)
  const [open, setOpen] = useState<string | null>(null)
  const [photo, setPhoto] = useState<string | null>(null)
  const photoId = logged?.photoId ?? draft?.photoId
  useEffect(() => {
    if (photoId) void loadPhoto(photoId).then(setPhoto)
  }, [photoId])

  const t = mealTotals({ items })
  const put = (id: string, f: (i: MealItem) => MealItem | null) =>
    setItems((xs) =>
      xs.flatMap((x) => {
        if (x.id !== id) return [x]
        const n = f(x)
        return n && n.qty > 0 ? [n] : []
      }),
    )
  const answer = (id: string, n: number, o: AskOption) => {
    tap()
    setPicked((p) => ({ ...p, [id]: n }))
    put(id, (x) => {
      // A new recipe replaces the dish; an amount changes the dish as it is now.
      const from = o.text
        ? base[id]
        : picked[id] == null
          ? x
          : withoutAnswer(x, asks[id], picked[id])
      return { ...answerAsk({ item: from }, o).item, addedLater: x.addedLater }
    })
  }
  const later = (foodId: string) => {
    tap()
    setItems((xs) => {
      const had = xs.find((x) => x.foodId === foodId)
      return had
        ? xs.map((x) => (x === had ? { ...x, qty: x.qty + 1, addedLater: true } : x))
        : [...xs, itemFromFood(FOOD_BY_ID[foodId], 1, 'manual', { addedLater: true })]
    })
  }

  const save = () => {
    if (!items.length) return
    if (logged) {
      store.updateMeal(logged.id, { items, slot, date, time })
      toast('Changes saved')
    } else {
      commitMeal({ slot, date, time, items, title: draft?.title, photoId: draft?.photoId })
      toast(savedTo(slot))
    }
    success()
    router.replace(date === today() ? '/food/' : `/food/?d=${date}`)
  }
  const remove = () => {
    if (!logged) return
    store.removeMeal(logged.id)
    toast('Meal deleted', {
      icon: 'trash',
      action: {
        label: 'Undo',
        run: () => useNutrition.setState((n) => ({ meals: [...n.meals, logged] })),
      },
    })
    router.replace('/food/')
  }
  /** Leaving for a moment to add something: hold on to everything as it is now. */
  const keep = () =>
    draft &&
    store.setDraft({
      ...draft,
      items,
      slot,
      date,
      time,
      missed: [],
      asks: Object.fromEntries(Object.entries(asks).filter(([id]) => picked[id] == null)),
    })
  const again = () => {
    useUi.getState().set({ talk: { mode: 'voice', hint: 'food' } })
  }

  const dishes = items.filter((i) => i.parts?.length)
  const plain = items.filter((i) => !i.parts?.length)
  const usual = useMemo(
    () =>
      [...new Set([...store.recent, ...frequentIds(cuisine)])]
        .filter((x) => FOOD_BY_ID[x])
        .slice(0, 6),
    [store.recent, cuisine],
  )
  const openItem = items.find((i) => i.id === open)
  const day = date === today() ? '' : `, ${relDay(date)}`

  const question = (id: string, inside: boolean) => {
    const a = asks[id]
    if (!a) return null
    const item = items.find((i) => i.id === id)
    return (
      <div className={s.ask} data-in={inside}>
        <div className={s.q}>
          <CoachFace size={inside ? 32 : 40} mood={picked[id] == null ? 'think' : 'happy'} />
          <h3 className="k-head" style={inside ? { fontSize: 16 } : undefined}>
            {a.q}
          </h3>
          {!inside && item ? (
            <span className="k-2">
              {picked[id] == null ? 'about ' : ''}
              {Math.round(itemMacros(item).kcal)}
            </span>
          ) : null}
        </div>
        <Chips
          raised
          label={a.q}
          options={a.options.map((o, n) => ({ value: String(n), label: o.label }))}
          value={picked[id] == null ? null : String(picked[id])}
          onToggle={(v) => answer(id, Number(v), a.options[Number(v)])}
        />
      </div>
    )
  }

  return (
    <Page
      bare
      foot={
        <Button kind="solid" size="l" block disabled={!items.length} onClick={save}>
          {logged ? 'Save changes' : addTo(slot)}
        </Button>
      }
    >
      <div className={s.top}>
        <Button
          kind="plain"
          icon="chevronLeft"
          style={{ paddingLeft: 0, marginLeft: -6 }}
          onClick={() => {
            router.back()
            if (draft?.said) again()
          }}
        >
          {draft?.said ? 'Say it again' : 'Back'}
        </Button>
        <Button size="s" onClick={() => setWhen(true)} aria-label="Change when you ate this">
          {slotName(slot)}, {time}
          {day}
        </Button>
      </div>

      <div className={s.sum}>
        <div>
          <h1 className={s.kcal} style={{ margin: 0, fontWeight: 430, fontSize: 16 }}>
            <Num value={Math.round(t.kcal)} size={54} />
            <span className="k-2">kcal</span>
          </h1>
          <p className={s.macros}>
            <span>
              <Num value={Math.round(t.protein)} style={{ color: 'var(--k-blue)', fontSize: 17 }} />{' '}
              g protein
            </span>
            <span>
              <Num
                value={Math.round(t.carbs)}
                style={{ color: 'var(--k-yellow-text)', fontSize: 17 }}
              />{' '}
              g carbs
            </span>
            <span>
              <Num value={Math.round(t.fat)} style={{ color: 'var(--k-red)', fontSize: 17 }} /> g
              fat
            </span>
          </p>
        </div>
        {photo ? (
          // biome-ignore lint/performance/noImgElement: a local photo
          <img src={photo} alt="Your meal" className={s.photo} />
        ) : null}
      </div>

      {dishes.map((d) => {
        const recipe = asks[d.id]?.options.some((o) => o.text)
        return (
          <div key={d.id} style={{ display: 'contents' }}>
            {recipe && picked[d.id] == null ? null : (
              <Panel className={s.panel}>
                <button type="button" className={s.head} onClick={() => setOpen(d.id)}>
                  <b className="k-head">{d.name}</b>
                  <span>
                    {Math.round(itemMacros(d).kcal)} kcal
                    <Icon name="chevronRight" size={18} stroke={2.2} />
                  </span>
                </button>
                {partsOf(d).map((p) => (
                  <PartRow
                    key={p.id}
                    part={p}
                    onChange={(g) => put(d.id, (x) => setGrams(x, p.id, g))}
                  />
                ))}
                {recipe ? null : question(d.id, true)}
              </Panel>
            )}
            {recipe ? <Panel>{question(d.id, false)}</Panel> : null}
          </div>
        )
      })}

      {plain.length ? (
        <Panel style={{ paddingTop: 8, paddingBottom: 8 }}>
          {plain.map((i) => {
            const step = i.foodId ? (FOOD_BY_ID[i.foodId]?.step ?? 0.5) : 0.5
            return (
              <div key={i.id} className={s.row}>
                <button type="button" className={s.name} onClick={() => setOpen(i.id)}>
                  <b>{i.name}</b>
                  <span>
                    {Math.round(itemMacros(i).kcal)} kcal, {portionText(i)}
                  </span>
                </button>
                <Stepper
                  label={i.name.toLowerCase()}
                  value={i.qty}
                  step={step}
                  max={99}
                  display={nice(i.qty)}
                  onChange={(q) => put(i.id, (x) => ({ ...x, qty: q }))}
                />
              </div>
            )
          })}
          {plain.map((i) =>
            asks[i.id] ? <div key={`q${i.id}`}>{question(i.id, true)}</div> : null,
          )}
        </Panel>
      ) : null}

      {draft?.missed?.length ? (
        <Panel className={s.ask}>
          <div className={s.q}>
            <CoachFace size={40} mood="think" />
            <p>I did not get “{draft.missed.join(' ')}”. Look it up and I will add it here.</p>
          </div>
          <Button
            icon="search"
            href={`/meal/add/?draft=1&q=${encodeURIComponent(draft.missed.join(' '))}`}
            onClick={() => keep()}
          >
            Find it
          </Button>
        </Panel>
      ) : null}

      {logged ? (
        <Section title="Had more of it?">
          <Chips
            label="Add to this meal"
            options={usual.map((x) => ({
              value: x,
              label: FOOD_BY_ID[x].name,
              icon: 'plus' as const,
            }))}
            value={null}
            onToggle={later}
          />
        </Section>
      ) : (
        <div className={s.more}>
          <Button kind="surface" icon="search" href="/meal/add/?draft=1" onClick={keep}>
            Add more
          </Button>
          <Button
            kind="surface"
            icon="trash"
            onClick={() => {
              const kept = draft
              store.setDraft(null)
              if (photoId) void deletePhoto(photoId)
              router.replace('/food/')
              toast('Discarded', {
                action: {
                  label: 'Undo',
                  run: () => {
                    useNutrition.getState().setDraft(kept && { ...kept, photoId: undefined })
                    router.push('/meal/review/')
                  },
                },
              })
            }}
          >
            Discard
          </Button>
        </div>
      )}
      {logged ? (
        <Button kind="danger" icon="trash" onClick={remove}>
          Delete this meal
        </Button>
      ) : null}

      <Sheet open={when} onClose={() => setWhen(false)} title="When was this?">
        <Chips
          raised
          label="Meal"
          options={SLOTS.map((x) => ({ value: x, label: slotName(x) }))}
          value={slot}
          onToggle={setSlot}
        />
        <div className={s.more}>
          <Field
            raised
            label="Day"
            type="date"
            value={date}
            max={today()}
            onChange={(e) => e.target.value && setDate(e.target.value)}
          />
          <Field
            raised
            label="Time"
            type="time"
            value={time}
            onChange={(e) => e.target.value && setTime(e.target.value)}
          />
        </div>
        <Button kind="solid" size="l" block onClick={() => setWhen(false)}>
          Done
        </Button>
      </Sheet>
      <DishSheet
        item={openItem}
        onClose={() => setOpen(null)}
        onChange={(f) => openItem && put(openItem.id, f)}
      />
    </Page>
  )
}

/** "40 g each", "1 katori, 150 g": what the counter next to it counts. */
function portionText(i: MealItem): string {
  const g = i.unitLabel?.match(/(\d+(?:\.\d+)?) ?(g|ml)/)
  if (!g) return i.unit === 'pc' ? 'each' : i.unit
  if (i.unit === 'pc') return `${g[1]} ${g[2]} each`
  return `${formatQty(i.qty, i.unit)}, ${Math.round(Number(g[1]) * i.qty)} ${g[2]}`
}

/** Ingredients are stored for the amount first described; edits first bring them up to date. */
const setGrams = (x: MealItem, partId: string, g: number) =>
  setPart({ ...x, parts: partsOf(x) }, partId, g)

/** Takes back the amount an earlier answer added, before the next answer adds its own. */
function withoutAnswer(x: MealItem, a: Ask, n: number): MealItem {
  const was = a.options[n]?.part
  if (!was || a.options.every((o) => o.part?.name === was.name)) return x
  const name = answerAsk({ item: x }, { label: '', part: { ...was, grams: 1 } }).item.parts?.at(-1)
  return withParts(
    x,
    (x.parts ?? []).filter((p) => p.name !== name?.name && (!p.ingId || p.ingId !== name?.ingId)),
  )
}

function PartRow({ part, onChange }: { part: FoodPart; onChange: (grams: number) => void }) {
  // The unit stays put while the amount changes, so spoons do not turn into grams mid-tap.
  const [unit] = useState(() => amountOf(part))
  const a = { ...unit, n: part.grams / unit.each }
  const kcal = Math.round(partMacros(part).kcal)
  if (!part.per100.kcal)
    return (
      <div className={s.row} style={{ minHeight: 48 }}>
        <b style={{ fontWeight: 580 }}>{part.name}</b>
        <span className="k-small k-2">no calories</span>
      </div>
    )
  return (
    <div className={s.row}>
      <span className={s.name}>
        <b>{part.name}</b>
        <span>
          {kcal} kcal, {a.unit === 'g' ? 'in grams' : amountHint(a)}
        </span>
      </span>
      <Stepper
        label={part.name.toLowerCase()}
        value={Math.round(a.n * 100) / 100}
        step={a.step}
        max={a.unit === 'g' ? 1500 : 30}
        display={a.unit === 'g' ? amountText(a).replace(' g', '') : nice(a.n)}
        onChange={(n) => onChange(n * a.each)}
      />
    </div>
  )
}

/** Everything else you can do to one dish. */
function DishSheet({
  item,
  onClose,
  onChange,
}: {
  item?: MealItem
  onClose: () => void
  onChange: (f: (i: MealItem) => MealItem | null) => void
}) {
  const [q, setQ] = useState('')
  const found = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (t.length < 2) return [] as Ingredient[]
    return INGREDIENTS.filter((i) =>
      [i.name, ...i.aliases].some((n) => n.toLowerCase().includes(t)),
    )
      .sort((a, b) => a.name.length - b.name.length)
      .slice(0, 5)
  }, [q])
  const portion = item ? (item.baseQty ?? item.qty) : 1
  const share = item ? String(Math.round((item.qty / portion) * 100) / 100) : '1'
  return (
    <Sheet
      open={!!item}
      onClose={() => {
        setQ('')
        onClose()
      }}
      title={item?.name ?? ''}
    >
      {item ? (
        <>
          <Seg
            label="How much of it you ate"
            options={[
              { value: '0.5', label: 'Half' },
              { value: '1', label: formatQty(portion, item.unit) },
              { value: '1.5', label: '1½ times' },
              { value: '2', label: 'Twice' },
            ]}
            value={share}
            onChange={(v) =>
              onChange((x) => ({ ...x, baseQty: portion, qty: portion * Number(v) }))
            }
          />
          <Field
            raised
            label="Name"
            defaultValue={item.name}
            onBlur={(e) => {
              const n = e.target.value.trim()
              if (n) onChange((x) => ({ ...x, name: n }))
            }}
          />
          <div>
            <Field
              raised
              label="Add an ingredient"
              placeholder="Oil, cheese, onion"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <div className={s.results}>
              {found.map((i) => {
                const p = partFrom(i, i.usual)
                return (
                  <button
                    key={i.id}
                    type="button"
                    className={`${s.row} ${s.name}`}
                    onClick={() => {
                      tap()
                      setQ('')
                      onChange((x) =>
                        withParts(x, [
                          ...partsOf(x, x.foodId ? FOOD_BY_ID[x.foodId] : undefined),
                          p,
                        ]),
                      )
                      onClose()
                    }}
                  >
                    <span style={{ flex: 1 }}>
                      <b style={{ color: 'var(--k-ink)' }}>{i.name}</b>
                      <span>
                        {amountText(amountOf(p))}, {Math.round(partMacros(p).kcal)} kcal
                      </span>
                    </span>
                    <Icon name="plus" size={20} stroke={2.2} />
                  </button>
                )
              })}
            </div>
          </div>
          <Button
            kind="danger"
            icon="trash"
            onClick={() => {
              onChange(() => null)
              onClose()
            }}
          >
            Take it out
          </Button>
        </>
      ) : null}
    </Sheet>
  )
}
