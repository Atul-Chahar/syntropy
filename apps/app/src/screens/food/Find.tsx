'use client'

import {
  byCuisine,
  FOOD_BY_ID,
  FOODS,
  type Food,
  type FoodCategory,
  frequentIds,
  itemFromFood,
  itemMacros,
  type MealSlot,
  nice,
  searchFoods,
} from '@syntropy/nutrition'
import {
  Button,
  Chips,
  Empty,
  Field,
  Icon,
  List,
  Page,
  RoundButton,
  Row,
  Sheet,
  Stepper,
} from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import { useDeferredValue, useMemo, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { hhmm, today } from '@/lib/dates'
import { addTo, commitMeal, savedTo, slotNow } from '@/lib/meals'
import { fmtFoodLabel, useUnits } from '@/lib/units'
import { success, tap } from '@/platform/haptics'
import { toast, useNutrition, useProfile, useUi } from '@/stores'
import s from './Food.module.css'

type Tab = 'often' | 'recent' | 'indian' | 'global' | 'all' | 'mine'
type Cat = 'veg' | 'grain' | 'curry' | 'protein' | 'snacks' | 'fruit' | 'drink'
const CATS: { value: Cat; label: string; cats: FoodCategory[] }[] = [
  { value: 'grain', label: 'Rice and bread', cats: ['bread', 'rice'] },
  { value: 'curry', label: 'Dal and curry', cats: ['dal', 'south', 'mideast'] },
  { value: 'veg', label: 'Vegetables', cats: ['veg', 'sabzi'] },
  { value: 'protein', label: 'Eggs and meat', cats: ['egg', 'nonveg', 'meat', 'protein'] },
  { value: 'fruit', label: 'Fruit and dairy', cats: ['fruit', 'dairy'] },
  {
    value: 'snacks',
    label: 'Meals and snacks',
    cats: ['snack', 'sweet', 'breakfast', 'fastfood', 'chinese', 'asian', 'meal'],
  },
  { value: 'drink', label: 'Drinks', cats: ['drink'] },
]

/** The food list: search it, count portions, add them all at once. */
export function FindScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const store = useNutrition()
  const joining = q.get('draft') === '1' ? store.draft : null
  const slot = joining?.slot ?? ((q.get('slot') as MealSlot) || slotNow())
  const date = joining?.date ?? q.get('d') ?? today()
  const cuisine = useProfile((p) => p.cuisine)
  const units = useUnits()
  const [text, setText] = useState(q.get('q') ?? '')
  const [tab, setTab] = useState<Tab>('often')
  const [cat, setCat] = useState<Cat | null>(null)
  const [counts, setCounts] = useState<Record<string, number>>({})
  const [create, setCreate] = useState(false)
  const { customFoods: mine, recent } = store
  const byId = useMemo(
    () => ({ ...FOOD_BY_ID, ...Object.fromEntries(mine.map((f) => [f.id, f])) }),
    [mine],
  )
  const typed = useDeferredValue(text.trim())
  const searching = typed.length >= 2

  const list: Food[] = useMemo(() => {
    if (searching)
      return byCuisine(searchFoods(typed, [...mine, ...FOODS], 40), cuisine).slice(0, 40)
    const from = (ids: string[]) => ids.map((id) => byId[id]).filter(Boolean)
    if (tab === 'often') return from(frequentIds(cuisine))
    if (tab === 'recent') return from(recent)
    if (tab === 'mine') return mine
    const base =
      tab === 'all'
        ? [...mine, ...byCuisine(FOODS, cuisine)]
        : FOODS.filter((f) => f.cuisine === tab)
    const only = CATS.find((c) => c.value === cat)?.cats
    return only ? base.filter((f) => only.includes(f.category)) : base
  }, [searching, typed, tab, cat, recent, mine, byId, cuisine])

  const set = (id: string, n: number) =>
    setCounts((c) => ({ ...c, [id]: Math.max(0, Math.round(n * 100) / 100) }))
  const items = Object.entries(counts)
    .filter(([, n]) => n > 0)
    .map(([id, n]) => itemFromFood(byId[id], n, 'manual'))
  const kcal = Math.round(items.reduce((a, i) => a + itemMacros(i).kcal, 0))

  const save = () => {
    if (joining) {
      store.setDraft({ ...joining, items: [...joining.items, ...items] })
      router.back()
    } else {
      commitMeal({ slot, date, time: hhmm(), items })
      toast(savedTo(slot))
      router.back()
    }
    success()
  }
  const sentence = () =>
    useUi.getState().set({
      talk: { mode: 'type', seed: text.trim(), hint: 'food', date, add: !!joining },
    })

  const cuisines: { value: Tab; label: string }[] = [
    { value: 'indian', label: 'Indian' },
    { value: 'global', label: 'Global' },
  ]
  return (
    <Page
      title="Find food"
      close={() => router.back()}
      end={
        <RoundButton kind="plain" icon="camera" iconSize={24} label="Take a photo" href="/scan/" />
      }
      foot={
        items.length ? (
          <Button kind="solid" size="l" block onClick={save}>
            {joining ? 'Add' : addTo(slot)}, {kcal} kcal
          </Button>
        ) : undefined
      }
    >
      <div className={s.search}>
        <form
          className={s.find}
          onSubmit={(e) => {
            e.preventDefault()
            if (text.trim().split(/\s+/).length > 2) sentence()
          }}
        >
          <Icon name="search" size={21} stroke={2.2} />
          <input
            type="search"
            aria-label="Search foods"
            placeholder={cuisine === 'global' ? 'Pasta, yoghurt, apple' : 'Paneer, poha, banana'}
            enterKeyHint="search"
            autoComplete="off"
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
          {text ? (
            <RoundButton kind="plain" icon="close" label="Clear" onClick={() => setText('')} />
          ) : (
            <RoundButton
              kind="plain"
              icon="mic"
              label="Say it instead"
              onClick={() =>
                useUi
                  .getState()
                  .set({ talk: { mode: 'voice', hint: 'food', date, add: !!joining } })
              }
            />
          )}
        </form>
        {searching ? null : (
          <Chips
            scroll
            label="Which foods"
            options={[
              { value: 'often', label: 'Often eaten' },
              { value: 'recent', label: 'Recent' },
              ...(cuisine === 'global' ? cuisines.reverse() : cuisines),
              { value: 'all', label: 'All' },
              { value: 'mine', label: 'My own' },
            ]}
            value={tab}
            onToggle={(v) => {
              setTab(v as Tab)
              setCat(null)
            }}
          />
        )}
        {!searching && (tab === 'all' || tab === 'indian' || tab === 'global') ? (
          <Chips
            scroll
            label="Kind of food"
            options={CATS}
            value={cat}
            onToggle={(v) => setCat(v === cat ? null : v)}
          />
        ) : null}
      </div>

      {searching && typed.split(/\s+/).length > 2 ? (
        <List>
          <Row
            lead={<CoachFace size={36} mood="open" />}
            title={`“${typed}”`}
            sub="Let me work it out as a whole meal"
            onClick={sentence}
          />
        </List>
      ) : null}

      {list.length ? (
        <List label="Foods">
          {list.map((f) => {
            const n = counts[f.id] ?? 0
            return (
              <div key={f.id} className={s.food}>
                <span>
                  <b>{f.name}</b>
                  <small>
                    {fmtFoodLabel(f.unitLabel, units).replace(/ · /g, ', ')}, {Math.round(f.kcal)}{' '}
                    kcal
                  </small>
                </span>
                {n ? (
                  <Stepper
                    label={f.name.toLowerCase()}
                    value={n}
                    step={f.step >= 1 ? 1 : 0.5}
                    max={20}
                    display={nice(n)}
                    onChange={(v) => set(f.id, v)}
                  />
                ) : (
                  <RoundButton
                    icon="plus"
                    label={`Add ${f.name}`}
                    onClick={() => {
                      tap()
                      set(f.id, 1)
                    }}
                  />
                )}
              </div>
            )
          })}
        </List>
      ) : (
        <Empty
          title={
            searching
              ? 'Not in my list'
              : tab === 'mine'
                ? 'No foods of your own yet'
                : 'Nothing here yet'
          }
          action={
            searching ? (
              <Button kind="solid" onClick={sentence}>
                Work it out
              </Button>
            ) : undefined
          }
        >
          {searching
            ? 'I can work it out from its ingredients, or you can add it with the numbers from the packet.'
            : tab === 'mine'
              ? 'Add something you eat often with the numbers from its packet.'
              : 'Foods you log show up here.'}
        </Empty>
      )}
      <Button kind="surface" icon="plus" onClick={() => setCreate(true)}>
        Add a food of your own
      </Button>
      <CreateFood
        open={create}
        name={searching ? typed : ''}
        onClose={() => setCreate(false)}
        onCreated={(f) => set(f.id, 1)}
      />
    </Page>
  )
}

function CreateFood({
  open,
  name,
  onClose,
  onCreated,
}: {
  open: boolean
  name: string
  onClose: () => void
  onCreated: (f: Food) => void
}) {
  const add = useNutrition((n) => n.addCustomFood)
  const blank = { name: '', unitLabel: '', kcal: '', protein: '', carbs: '', fat: '' }
  const [v, setV] = useState(blank)
  const num = (x: string) => Math.max(0, Number(x.replace(',', '.')) || 0)
  const title = v.name || name
  const save = () => {
    const f = add({
      name: title.trim(),
      category: 'snack',
      unit: 'serving',
      cuisine: useProfile.getState().cuisine === 'global' ? 'global' : 'indian',
      unitLabel: v.unitLabel.trim() || '1 serving',
      gramsPerUnit: Number(v.unitLabel.match(/(\d+(?:\.\d+)?) ?(?:g|ml)/)?.[1]) || 100,
      kcal: num(v.kcal),
      protein: num(v.protein),
      carbs: num(v.carbs),
      fat: num(v.fat),
    })
    onCreated(f)
    setV(blank)
    onClose()
    success()
  }
  const field = (k: 'kcal' | 'protein' | 'carbs' | 'fat', label: string) => (
    <Field
      raised
      label={label}
      suffix={k === 'kcal' ? 'kcal' : 'g'}
      inputMode="decimal"
      value={v[k]}
      onChange={(e) => setV({ ...v, [k]: e.target.value })}
    />
  )
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="A food of your own"
      foot={
        <Button
          kind="solid"
          size="l"
          block
          disabled={title.trim().length < 2 || !num(v.kcal)}
          onClick={save}
        >
          Save and add one
        </Button>
      }
    >
      <Field
        raised
        label="Name"
        placeholder="Mum’s rajma"
        value={title}
        onChange={(e) => setV({ ...v, name: e.target.value })}
      />
      <Field
        raised
        label="One portion is"
        placeholder="1 bowl, 200 g"
        value={v.unitLabel}
        onChange={(e) => setV({ ...v, unitLabel: e.target.value })}
      />
      <div className={s.grid2}>
        {field('kcal', 'Calories')}
        {field('protein', 'Protein')}
        {field('carbs', 'Carbs')}
        {field('fat', 'Fat')}
      </div>
    </Sheet>
  )
}
