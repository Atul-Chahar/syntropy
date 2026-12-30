'use client'

import { type Dish, describeItem } from '@syntropy/nutrition'
import { Button, Icon, Num, project, RoundButton, Shimmer, settle } from '@syntropy/ui/kit'
import { AnimatePresence, animate, motion, useDragControls, useMotionValue } from 'motion/react'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { type Intent, understand } from '@/lib/intents'
import { draftFrom, kcalOf, readMeal } from '@/lib/meals'
import { clock, runKcal } from '@/lib/run'
import { bodyOf } from '@/lib/summary'
import { useWeight } from '@/lib/units'
import { success, tap, thud } from '@/platform/haptics'
import { type EndReason, type Listening, listen, speechLang } from '@/platform/speech'
import { toast, useNutrition, useProfile, useRuns, useTraining, useUi, useWater } from '@/stores'
import s from './Talk.module.css'

const FILLER = new Set(
  'a an the and with about around cooked in i had have ate eaten some of then also my for was it to so um uh like just maybe plus on at were is this that made'.split(
    ' ',
  ),
)
const TRY: Record<'any' | 'food' | 'plan', string[]> = {
  any: ['3 eggs in butter and 2 slices of toast', 'I weigh 72.4', 'Why is my bench stuck?'],
  food: [
    '3 eggs in butter and 2 slices of toast',
    '2 rotis, a katori of dal and some curd',
    'A chicken wrap and a cola',
  ],
  plan: [
    'I can only train three days now',
    'My shoulder hurts when I press',
    'This plan is not working for me',
  ],
}
const TROUBLE: Record<Exclude<EndReason, 'done'>, string> = {
  silent: 'I did not hear anything. Tap the button and try again.',
  denied:
    'I need the microphone to listen. Allow it for Syntropy in your phone’s settings, or type.',
  unavailable: 'This phone cannot turn speech into text right now. Type it instead.',
}

/** Say anything: food, water, weight, a run, or a question. The coach works out which it is. */
export function TalkSheet() {
  const talk = useUi((u) => u.talk)
  return <AnimatePresence>{talk ? <Talk key="talk" {...talk} /> : null}</AnimatePresence>
}

function Talk({
  mode,
  seed = '',
  hint,
  date,
  add,
}: {
  mode: 'voice' | 'type'
  seed?: string
  hint?: 'food' | 'plan'
  /** The day the food belongs to, when it is not today. */
  date?: string
  /** Put the food with what is already waiting to be saved. */
  add?: boolean
}) {
  const router = useRouter()
  const cuisine = useProfile((p) => p.cuisine)
  const imperial = useProfile((p) => p.units) === 'imperial'
  const kg = useWeight()
  const [typing, setTyping] = useState(mode === 'type')
  const [text, setText] = useState(seed)
  const [state, setState] = useState<'idle' | 'listening' | 'working' | 'ready'>('idle')
  const [trouble, setTrouble] = useState<string | null>(null)
  const [dishes, setDishes] = useState<Dish[] | null>(null)
  const [next, setNext] = useState<string>()
  const [missed, setMissed] = useState<string[]>([])
  const mic = useRef<Listening | null>(null)
  const before = useRef('')
  const work = useRef<AbortController | null>(null)
  const panel = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLElement>(null)
  const drag = useDragControls()
  const y = useMotionValue(0)

  const intent: Intent = useMemo(() => understand(text, imperial), [text, imperial])
  const local = intent.kind === 'food' ? intent.reading : null
  const shown = dishes ?? local?.dishes ?? []
  const listening = state === 'listening'

  const close = useCallback(() => {
    mic.current?.cancel()
    work.current?.abort()
    useUi.getState().set({ talk: null })
  }, [])

  const ask = useCallback(
    (t: string) => {
      close()
      useUi.getState().set({ ask: { text: t } })
      router.push('/coach/chat/')
    },
    [close, router],
  )

  /** Everything was said. Work out what it means and get it ready to save. */
  const finish = useCallback(
    async (t: string, send: boolean) => {
      const it = understand(t, imperial)
      if (it.kind === 'ask') return send ? ask(t) : setState('ready')
      if (it.kind !== 'food' || it.reading.sure) return setState('ready')
      setState('working')
      work.current?.abort()
      const ctrl = new AbortController()
      work.current = ctrl
      const r = await readMeal(
        t,
        it.reading,
        (p) => {
          if (p.dishes.length) setDishes(p.dishes)
          setNext(p.next)
        },
        ctrl.signal,
      )
      if (ctrl.signal.aborted) return
      setNext(undefined)
      setDishes(r.dishes)
      setMissed(r.missed)
      if (r.trouble) setTrouble(r.trouble)
      setState('ready')
    },
    [ask, imperial],
  )

  const start = useCallback(async () => {
    work.current?.abort()
    setTyping(false)
    setTrouble(null)
    setDishes(null)
    setMissed([])
    setState('listening')
    thud()
    const had = before.current
    let heard = had
    mic.current = await listen(speechLang(cuisine !== 'global'), {
      onText: (t) => {
        heard = had ? `${had}, ${t}` : t
        setText(heard)
      },
      onEnd: (why) => {
        mic.current = null
        if (why === 'done') {
          tap()
          void finish(heard, true)
        } else {
          setState('idle')
          if (!had) setTrouble(TROUBLE[why])
          if (why !== 'silent') setTyping(true)
        }
      },
    })
  }, [cuisine, finish])

  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    if (seed) void finish(seed, false)
    else if (mode === 'voice') void start()
  }, [mode, seed, start, finish])

  useEffect(() => {
    const prev = document.activeElement as HTMLElement | null
    const flow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    panel.current?.focus({ preventScroll: true })
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close()
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      document.body.style.overflow = flow
      prev?.focus?.({ preventScroll: true })
      mic.current?.cancel()
      work.current?.abort()
    }
  }, [close])

  // Typing is understood as it happens; what only the AI can work out waits for the button.
  const type = (t: string) => {
    work.current?.abort()
    setText(t)
    setDishes(null)
    setMissed([])
    setTrouble(null)
    setState('idle')
  }

  // biome-ignore lint/correctness/useExhaustiveDependencies: keep the newest line in view
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' })
  }, [text, shown.length])

  const check = () => {
    const n = useNutrition.getState()
    const d = draftFrom(shown, { said: text, missed, date })
    const had = add ? n.draft : null
    n.setDraft(
      had
        ? { ...had, items: [...had.items, ...d.items], asks: { ...had.asks, ...d.asks }, missed }
        : d,
    )
    close()
    router.push('/meal/review/')
  }
  const done = (words: string, icon?: Parameters<typeof toast>[1]) => {
    success()
    toast(words, icon)
    close()
  }

  const ready = !!text.trim() && !listening && state !== 'working'
  const unread = intent.kind === 'food' && !intent.reading.sure && !dishes
  let act: { label: string; run: () => void } | null = null
  if (ready) {
    if (intent.kind === 'food')
      act =
        unread && state !== 'ready'
          ? { label: 'Work it out', run: () => void finish(text, true) }
          : shown.length
            ? { label: 'Check it and save', run: check }
            : null
    else if (intent.kind === 'weight')
      act = {
        label: 'Save weight',
        run: () => {
          useTraining.getState().addWeighIn(intent.kg)
          useProfile.getState().set({ weightKg: intent.kg })
          done(`${kg.to(intent.kg).toFixed(1)} ${kg.unit} saved`, { icon: 'scale' })
        },
      }
    else if (intent.kind === 'water')
      act = {
        label: 'Add water',
        run: () => {
          useWater.getState().add(intent.ml)
          done(`${intent.ml} ml of water added`, { icon: 'drop' })
        },
      }
    else if (intent.kind === 'run')
      act = {
        label: 'Save run',
        run: () => {
          const now = Date.now()
          const body = bodyOf(useProfile.getState(), useTraining.getState().S)
          useRuns.getState().add({
            start: now - intent.sec * 1000,
            end: now,
            sec: intent.sec,
            meters: intent.meters,
            kind: 'manual',
            splits: [],
            path: [],
            kcal: runKcal(body.weightKg, intent.meters),
          })
          done('Run saved', { icon: 'run' })
        },
      }
    else act = { label: 'Ask your coach', run: () => ask(text) }
  }

  const move = listening
    ? 'listen'
    : state === 'working'
      ? 'think'
      : trouble
        ? 'idle'
        : ready && act
          ? 'ready'
          : 'listen'

  return (
    <motion.div
      ref={panel}
      role="dialog"
      aria-modal="true"
      aria-label="Talk to your coach"
      tabIndex={-1}
      data-theme="dark"
      className={s.root}
      style={{ y }}
      drag="y"
      dragControls={drag}
      dragListener={false}
      dragConstraints={{ top: 0, bottom: 0 }}
      dragElastic={{ top: 0.04, bottom: 1 }}
      dragMomentum={false}
      onDragEnd={(_, i) => {
        if (i.offset.y + project(i.velocity.y, 0.99) > window.innerHeight * 0.36) close()
        else animate(y, 0, { ...settle, velocity: i.velocity.y })
      }}
      initial={{ y: '100%' }}
      animate={{ y: 0 }}
      exit={{ y: '100%' }}
      transition={settle}
    >
      <div className={s.stage} onPointerDown={(e) => drag.start(e)}>
        <div className={s.figure}>
          <Coach3D dark move={move} view={{ y: 1.24, h: 1.42, yaw: 18 }} />
        </div>
      </div>
      <RoundButton icon="close" label="Close" className={s.close} onClick={close} />

      <main className={s.main} ref={list}>
        {typing ? (
          <textarea
            // biome-ignore lint/a11y/noAutofocus: opened by asking to type
            autoFocus
            className={s.box}
            aria-label="Tell your coach"
            placeholder="What did you eat, lift or want to know?"
            enterKeyHint="go"
            value={text}
            onChange={(e) => type(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault()
                act?.run()
              }
            }}
          />
        ) : (
          <p className={s.words} data-long={text.length > 110} aria-live="polite">
            {text
              ? text
                  .split(/\s+/)
                  .map((w, i) =>
                    FILLER.has(w.toLowerCase().replace(/[^a-z']/g, '')) ? (
                      <span key={i}>{w} </span>
                    ) : (
                      <b key={i}>{w} </b>
                    ),
                  )
              : (trouble ?? (listening ? 'I’m listening.' : 'Tap the button and talk to me.'))}
          </p>
        )}

        {shown.length || next ? (
          <ul className={s.found}>
            {shown.map((d, i) => (
              <motion.li
                key={`${i}${d.item.name}`}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={settle}
              >
                <span>
                  {d.item.name}
                  <span className={s.sub}>
                    {d.ask?.options.some((o) => o.text)
                      ? 'I will ask what went in it'
                      : describeItem(d.item)}
                  </span>
                </span>
                {d.ask?.options.some((o) => o.text) ? (
                  <b className="k-num" style={{ fontSize: 22 }}>
                    ?
                  </b>
                ) : (
                  <Num value={kcalOf(d)} size={22} />
                )}
              </motion.li>
            ))}
            {next ? (
              <li>
                <span>{next}</span>
                <Shimmer w={44} h={20} />
              </li>
            ) : null}
          </ul>
        ) : null}
        {state === 'working' && !next ? (
          <p className="k-2" style={{ marginTop: 14 }}>
            Working out the amounts
          </p>
        ) : null}
        {text && trouble ? (
          <p className="k-small k-2" style={{ marginTop: 14 }}>
            {trouble}
          </p>
        ) : null}
        {intent.kind === 'weight' ? (
          <p className={s.big}>
            <Num value={kg.to(intent.kg)} decimals={1} size={54} />
            <span className="k-2">{kg.unit}</span>
          </p>
        ) : intent.kind === 'water' ? (
          <p className={s.big}>
            <Num value={intent.ml} size={54} />
            <span className="k-2">ml of water</span>
          </p>
        ) : intent.kind === 'run' ? (
          <p className={s.big}>
            <Num value={intent.meters / 1000} decimals={1} size={54} />
            <span className="k-2">km{intent.sec ? ` in ${clock(intent.sec)}` : ''}</span>
          </p>
        ) : null}
        {!text && !typing ? (
          <div className={s.tries}>
            {TRY[hint ?? 'any'].map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => {
                  mic.current?.cancel()
                  mic.current = null
                  setTrouble(null)
                  setText(t)
                  void finish(t, true)
                }}
              >
                “{t}”
              </button>
            ))}
          </div>
        ) : null}
      </main>

      <div className={s.act}>
        <AnimatePresence>
          {act ? (
            <motion.div
              key={act.label}
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.9, transition: { duration: 0.1 } }}
              transition={settle}
            >
              <Button kind="solid" onClick={act.run}>
                {act.label}
              </Button>
            </motion.div>
          ) : null}
        </AnimatePresence>
      </div>
      <div className={s.foot}>
        <RoundButton
          icon={typing && text ? 'trash' : 'pencil'}
          iconSize={24}
          className={s.side}
          label={typing && text ? 'Clear' : 'Type instead'}
          onClick={() => {
            mic.current?.cancel()
            mic.current = null
            setState('idle')
            if (typing) type('')
            setTyping(true)
          }}
        />
        <button
          type="button"
          className={s.mic}
          data-on={listening}
          aria-label={listening ? 'Done talking' : text ? 'Say more' : 'Start talking'}
          onClick={() => {
            if (listening) mic.current?.stop()
            else {
              before.current = text.trim()
              void start()
            }
          }}
        >
          {listening ? (
            <span className={s.wave} aria-hidden="true">
              <i />
              <i />
              <i />
              <i />
            </span>
          ) : (
            <Icon name="mic" size={34} stroke={2.2} />
          )}
        </button>
        <RoundButton
          icon="camera"
          iconSize={24}
          className={s.side}
          label="Take a photo instead"
          onClick={() => {
            close()
            router.push('/scan/')
          }}
        />
      </div>
    </motion.div>
  )
}
