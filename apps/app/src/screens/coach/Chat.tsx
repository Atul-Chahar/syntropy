'use client'

import type { CoachAction } from '@syntropy/ai'
import { FOOD_BY_ID, itemFromFood, readFood, slotForHour, trendRate } from '@syntropy/nutrition'
import { Button, Icon, List, Page, RoundButton, Row, Section, Sheet } from '@syntropy/ui/kit'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useMemo, useRef, useState } from 'react'
import { Coach3D } from '@/coach/Coach3D'
import { CoachFace } from '@/coach/CoachFace'
import { USAGE_URL } from '@/components/ChatGPT'
import { DataChart } from '@/components/DataChart'
import { Markdown } from '@/components/Markdown'
import { PlanChange } from '@/components/PlanChange'
import { weighInsOf } from '@/lib/bodyData'
import { topLifts } from '@/lib/coachContext'
import { relDay, today } from '@/lib/dates'
import { exTitle } from '@/lib/ex'
import { forecastLift } from '@/lib/forecast'
import { draftFrom, readMeal } from '@/lib/meals'
import { startOnce } from '@/lib/planApply'
import { findExercise } from '@/lib/planEdit'
import { type Attached, sendChat, useAnswersWith, useLiveChat } from '@/lib/useChat'
import { useDictation } from '@/lib/useDictation'
import { compressImage } from '@/platform/camera'
import { success, tap } from '@/platform/haptics'
import { loadPhoto } from '@/platform/storage'
import {
  toast,
  useCoach,
  useNutrition,
  useProfile,
  useSettings,
  useTraining,
  useUi,
  useWater,
} from '@/stores'
import type { ChatMessage, Thread } from '@/stores/coach'
import s from './Chat.module.css'

const OPEN: Record<string, string> = {
  scan: '/scan/',
  food: '/food/',
  plan: '/plan/',
  recovery: '/recovery/',
  progress: '/progress/',
  goal: '/goal/',
  forecast: '/stats/',
  run: '/run/',
}

/** A chat picked up again within a few hours is the same conversation. */
const carryOn = (threads: Thread[]) => {
  const t = [...threads].sort((a, b) => b.updatedAt - a.updatedAt)[0]
  return t && Date.now() - t.updatedAt < 3 * 3600_000 ? t.id : null
}

/** Ask anything, and let the coach change things. */
export function ChatScreen({ fresh }: { fresh?: boolean }) {
  const router = useRouter()
  const q = useSearchParams()
  const threads = useCoach((c) => c.threads)
  const name = useSettings((x) => x.coachName)
  const live = useLiveChat()
  const [id, setId] = useState<string | null>(
    () => q.get('id') ?? (fresh ? null : (live.busy ?? carryOn(threads))),
  )
  const [past, setPast] = useState(false)
  const thread = threads.find((t) => t.id === id)
  const busy = !!id && live.busy === id
  const end = useRef<HTMLDivElement>(null)

  const send = (text: string, files: Attached[] = []) => {
    if (live.busy) return
    setId(sendChat(id, text, files))
    // Once the new question is on the page, bring it to the top.
    requestAnimationFrame(() =>
      requestAnimationFrame(() =>
        end.current
          ?.querySelector('[data-turn]:last-child > :first-child')
          ?.scrollIntoView({ behavior: 'smooth', block: 'start' }),
      ),
    )
  }

  // Something said on the Talk screen, or a question in the address, is asked once.
  const asked = useRef(false)
  useEffect(() => {
    if (asked.current) return
    asked.current = true
    const { ask, set } = useUi.getState()
    const text = ask?.text ?? q.get('q')
    if (text) {
      set({ ask: null })
      send(text)
    } else if (thread) window.scrollTo(0, document.body.scrollHeight)
  })

  // One turn is a question and everything that answers it.
  const turns = useMemo(() => {
    const out: { ask: ChatMessage | null; answers: ChatMessage[] }[] = []
    for (const m of thread?.messages ?? []) {
      if (m.role === 'user') out.push({ ask: m, answers: [] })
      else if (out.length) out[out.length - 1].answers.push(m)
      else out.push({ ask: null, answers: [m] })
    }
    return out
  }, [thread?.messages])

  return (
    <Page bare className={s.page}>
      <header className={s.head}>
        <RoundButton
          kind="plain"
          icon="chevronLeft"
          iconSize={26}
          label="Back"
          onClick={() => router.back()}
        />
        <CoachFace size={36} mood={busy ? 'think' : 'open'} />
        <h1 className="k-head">{name}</h1>
        {turns.length ? (
          <RoundButton
            kind="plain"
            icon="plus"
            iconSize={24}
            label="New chat"
            onClick={() => {
              setId(null)
              window.scrollTo(0, 0)
            }}
          />
        ) : null}
        {threads.length ? (
          <RoundButton
            kind="plain"
            icon="history"
            iconSize={23}
            label="Earlier chats"
            onClick={() => setPast(true)}
          />
        ) : null}
      </header>

      {turns.length ? (
        <div className={s.turns} ref={end}>
          {turns.map((t, i) => (
            <section key={t.ask?.id ?? i} className={s.turn} data-turn="">
              {t.ask ? <Mine m={t.ask} /> : null}
              {t.answers.map((m) => (
                <Answer key={m.id} m={m} threadId={thread?.id ?? ''} />
              ))}
              {busy && i === turns.length - 1 && !t.answers.length ? (
                live.text ? (
                  <Text text={live.text} live />
                ) : (
                  <p className={s.thinking} role="status">
                    <CoachFace size={30} mood="think" />
                    Looking at your numbers
                  </p>
                )
              ) : null}
            </section>
          ))}
        </div>
      ) : (
        <Blank onAsk={send} />
      )}

      <Composer busy={busy} onSend={send} onStop={() => live.stop?.()} />
      <Earlier
        open={past}
        current={id}
        onClose={() => setPast(false)}
        onPick={(t) => {
          setId(t)
          setPast(false)
          requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight))
        }}
      />
    </Page>
  )
}

function Text({ text, live }: { text: string; live?: boolean }) {
  const [first, ...more] = text.trim().split(/\n{2,}/)
  const lead = first.length <= 150 && !/^\s*([-•*]|\d+[.)])\s/.test(first) && more.length > 0
  return (
    <div className={s.answer} data-lead={lead ? '' : undefined} aria-busy={live}>
      <Markdown text={text} />
    </div>
  )
}

function Mine({ m }: { m: ChatMessage }) {
  return (
    <>
      {m.attachments?.length ? (
        <div className={s.files}>
          {m.attachments.map((a) =>
            a.photoId ? (
              <Photo key={a.photoId} id={a.photoId} />
            ) : (
              <span key={a.name} className={s.pdf}>
                <Icon name="file" size={24} />
                <span>
                  <b>{a.name}</b>
                  {a.size?.replace(' · ', ', ')}
                </span>
              </span>
            ),
          )}
        </div>
      ) : null}
      {m.text ? <p className={s.mine}>{m.text}</p> : null}
    </>
  )
}

function Photo({ id }: { id: string }) {
  const [src, setSrc] = useState<string | null>(null)
  useEffect(() => void loadPhoto(id).then(setSrc), [id])
  // biome-ignore lint/performance/noImgElement: a local file, nothing to optimise
  return <img src={src ?? undefined} alt="What you sent" />
}

function Answer({ m, threadId }: { m: ChatMessage; threadId: string }) {
  const router = useRouter()
  const S = useTraining((t) => t.S)
  const [busy, setBusy] = useState<string | null>(null)
  const mark = (label: string) =>
    useCoach.getState().patch(threadId, m.id, { done: [...(m.done ?? []), label] })

  const act = async (a: CoachAction) => {
    tap()
    if (a.type === 'open') return router.push(OPEN[a.to])
    if (a.type === 'meals') return router.push(`/food/plan/?wish=${encodeURIComponent(a.wish)}`)
    if (a.type === 'goal')
      return router.push(
        `/goal/?type=${a.goal}${a.pace ? `&pace=${a.pace}` : ''}${a.targetKg ? `&target=${a.targetKg}` : ''}`,
      )
    if (a.type === 'log_meal') {
      setBusy(a.label)
      const r = await readMeal(a.text, readFood(a.text, 'text'))
      setBusy(null)
      if (!r.dishes.length) return toast(r.trouble ?? 'I could not work that out')
      useNutrition.getState().setDraft(draftFrom(r.dishes, { said: a.text, missed: r.missed }))
      mark(a.label)
      return router.push('/meal/review/')
    }
    if (a.type === 'workout') {
      if (S.active) return toast('Finish the session you are in first')
      if (!startOnce(a.name, a.ex)) return toast('None of these fit your gym')
      mark(a.label)
      return router.push('/workout/')
    }
    if (a.type === 'log_food') {
      const f = FOOD_BY_ID[a.foodId]
      const slot = slotForHour(new Date().getHours())
      const N = useNutrition.getState()
      const before = N.meals
      N.addItems(
        today(),
        slot,
        [itemFromFood(f, a.qty, 'manual')],
        before.some((x) => x.date === today() && x.slot === slot),
      )
      toast(`${f.name} added`, {
        action: { label: 'Undo', run: () => useNutrition.setState({ meals: before }) },
      })
    } else if (a.type === 'log_water') {
      for (let ml = a.ml; ml > 0; ml -= 250) useWater.getState().add(Math.min(250, ml))
      toast(`${a.ml} ml of water added`)
    } else if (a.type === 'log_weight') {
      useTraining.getState().addWeighIn(a.kg)
      toast('Weight saved')
    }
    success()
    mark(a.label)
  }

  const all = m.actions ?? []
  const plans = all.flatMap((a) => (a.type === 'plan' || a.type === 'plan_new' ? [a] : []))
  const charts = all.flatMap((a) => (a.type === 'chart' ? [a] : []))
  const taps = all.filter((a) => a.type !== 'plan' && a.type !== 'plan_new' && a.type !== 'chart')
  const everything = { equipment: [], injuries: [] }

  return (
    <motion.div
      className={s.extra}
      initial={Date.now() - m.at < 1500 ? { opacity: 0.6 } : false}
      animate={{ opacity: 1 }}
    >
      <Text text={m.text} />
      {charts.map((a) => (
        <DataChart
          key={a.label}
          of={a.of}
          exId={a.lift ? (findExercise(a.lift, everything) ?? undefined) : undefined}
        />
      ))}
      {plans.map((a) => (
        <PlanChange
          key={a.label}
          action={a}
          state={
            m.done?.includes(a.label)
              ? 'used'
              : m.done?.includes(`-${a.label}`)
                ? 'kept'
                : undefined
          }
          onAnswer={(x) => mark(x === 'used' ? a.label : `-${a.label}`)}
        />
      ))}
      {m.error ? (
        <div className={s.pills}>
          <Button kind="surface" size="s" href="/settings/ai/">
            Open AI settings
          </Button>
        </div>
      ) : null}
      {taps.length ? (
        <div className={s.pills}>
          {taps.map((a, i) => {
            const done = m.done?.includes(a.label)
            return (
              <Button
                key={a.label}
                size="s"
                kind={i || plans.length ? 'surface' : 'solid'}
                icon={done ? 'check' : undefined}
                disabled={done}
                busy={busy === a.label}
                onClick={() => void act(a)}
              >
                {a.label}
              </Button>
            )
          })}
        </div>
      ) : null}
    </motion.div>
  )
}

/** Before the first question: ideas that come from this person's own numbers. */
function Blank({ onAsk }: { onAsk: (t: string) => void }) {
  const S = useTraining((t) => t.S)
  const own = useProfile((p) => p.weightKg)
  const ideas = useMemo(() => {
    const out: string[] = []
    const stuck = topLifts(S, 6).find((id) => {
      const f = forecastLift(S, id)
      return f && f.trend !== 'up'
    })
    if (stuck) out.push(`Why has my ${exTitle(stuck).toLowerCase()} stopped going up?`)
    if (S.routines.length) out.push('My plan is not working for me, change it')
    else out.push('Build me a training plan')
    const w = trendRate(weighInsOf(S.bodyweight, own), 14, today())
    if (w != null && Math.abs(w) < 0.1) out.push('Why is my weight not moving?')
    out.push('What should I eat for dinner?', 'I only have 20 minutes today')
    return out.slice(0, 4)
  }, [S, own])
  return (
    <div className={s.blank}>
      <Coach3D move="wave" className={s.coach} label="Your coach, waving" />
      <h2 className="k-title">What’s on your mind?</h2>
      <p className="k-2" style={{ maxWidth: '30ch' }}>
        Ask me anything about training or food. I know your numbers.
      </p>
      <div className={s.ideas}>
        {ideas.map((x) => (
          <button key={x} type="button" onClick={() => onAsk(x)}>
            {x}
            <Icon name="arrowUp" size={18} stroke={2.4} />
          </button>
        ))}
      </div>
    </div>
  )
}

const read = (f: File) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader()
    r.onload = () => res(String(r.result))
    r.onerror = () => rej(r.error)
    r.readAsDataURL(f)
  })
const bytes = (n: number) =>
  n > 1e6 ? `${(n / 1e6).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1000))} KB`

function Composer({
  busy,
  onSend,
  onStop,
}: {
  busy: boolean
  onSend: (t: string, files?: Attached[]) => void
  onStop: () => void
}) {
  const [text, setText] = useState('')
  const [files, setFiles] = useState<Attached[]>([])
  const box = useRef<HTMLTextAreaElement>(null)
  const pick = useRef<HTMLInputElement>(null)
  const with_ = useAnswersWith()
  const go = (t: string) => {
    if (busy || (!t.trim() && !files.length)) return
    tap()
    onSend(t, files)
    // The keyboard goes away so the answer has the screen.
    box.current?.blur()
    setText('')
    setFiles([])
  }
  const mic = useDictation(text, setText, (t) => go(t))
  // biome-ignore lint/correctness/useExhaustiveDependencies: the height follows the words
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '46px'
    if (el.scrollHeight > 50) el.style.height = `${el.scrollHeight}px`
  }, [text])

  const add = async (list: FileList | null) => {
    const out: Attached[] = []
    for (const f of [...(list ?? [])].slice(0, 3)) {
      const url = await read(f)
      if (f.type === 'application/pdf') {
        if (f.size > 8e6) {
          toast('That PDF is over 8 MB. Try a smaller one.')
          continue
        }
        out.push({
          kind: 'pdf',
          name: f.name,
          mime: f.type,
          data: url.split(',')[1] ?? '',
          size: `PDF, ${bytes(f.size)}`,
        })
      } else {
        const small = await compressImage(url, 1280)
        out.push({
          kind: 'photo',
          name: f.name || 'Photo',
          mime: 'image/jpeg',
          data: small.split(',')[1] ?? '',
          preview: small,
          size: bytes(f.size),
        })
      }
    }
    setFiles((p) => [...p, ...out].slice(0, 3))
  }

  return (
    <div className={s.foot}>
      <form
        className={s.box}
        onSubmit={(e) => {
          e.preventDefault()
          go(text)
        }}
      >
        <AnimatePresence initial={false}>
          {files.length ? (
            <motion.div
              className={s.pending}
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
            >
              {files.map((f, i) => (
                <span key={f.name + i}>
                  {f.preview ? (
                    // biome-ignore lint/performance/noImgElement: a local picture
                    <img src={f.preview} alt={f.name} />
                  ) : (
                    <span className={s.pdf} style={{ background: 'var(--k-fill)' }}>
                      <Icon name="file" size={24} />
                      <span>
                        <b>{f.name}</b>
                        {f.size}
                      </span>
                    </span>
                  )}
                  <button
                    type="button"
                    aria-label={`Remove ${f.name}`}
                    onClick={() => setFiles(files.filter((_, j) => j !== i))}
                  >
                    <i>
                      <Icon name="close" size={13} stroke={3} />
                    </i>
                  </button>
                </span>
              ))}
            </motion.div>
          ) : null}
        </AnimatePresence>
        <div className={s.row}>
          <RoundButton
            kind="plain"
            icon="camera"
            iconSize={24}
            label="Add a photo or PDF"
            onClick={() => pick.current?.click()}
          />
          <input
            ref={pick}
            type="file"
            hidden
            multiple
            accept="image/*,application/pdf"
            aria-label="Photo or PDF"
            onChange={(e) => {
              void add(e.target.files)
              e.target.value = ''
            }}
          />
          <textarea
            ref={box}
            rows={1}
            aria-label="Message your coach"
            placeholder={mic.on ? 'Listening' : 'Ask or tell me anything'}
            enterKeyHint="send"
            value={text}
            onChange={(e) => setText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                go(text)
              }
            }}
          />
          {busy ? (
            <RoundButton kind="solid" icon="stop" label="Stop answering" onClick={onStop} />
          ) : (text.trim() || files.length) && !mic.on ? (
            <RoundButton kind="coach" icon="arrowUp" label="Send" onClick={() => go(text)} />
          ) : (
            <RoundButton
              kind="coach"
              icon={mic.on ? 'stop' : 'mic'}
              label={mic.on ? 'Stop listening' : 'Speak'}
              onClick={() => void mic.toggle()}
            />
          )}
        </div>
      </form>
      {with_ === 'chatgpt' ? (
        <p className={s.using}>
          Using ChatGPT plan
          <a href={USAGE_URL} target="_blank" rel="noreferrer">
            Manage usage
          </a>
        </p>
      ) : null}
    </div>
  )
}

function Earlier({
  open,
  current,
  onClose,
  onPick,
}: {
  open: boolean
  current: string | null
  onClose: () => void
  onPick: (id: string) => void
}) {
  const threads = useCoach((c) => c.threads)
  const list = [...threads].sort((a, b) => b.updatedAt - a.updatedAt)
  const drop = (t: Thread) => {
    const before = useCoach.getState().threads
    useCoach.getState().remove(t.id)
    toast('Chat deleted', {
      action: { label: 'Undo', run: () => useCoach.getState().replaceAll(before) },
    })
  }
  return (
    <Sheet open={open} onClose={onClose} title="Earlier chats">
      <Section>
        <List>
          {list.map((t) => (
            <div key={t.id} style={{ display: 'flex', alignItems: 'center' }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <Row
                  title={t.title}
                  sub={relDay(new Date(t.updatedAt).toLocaleDateString('en-CA'))}
                  chevron={false}
                  end={t.id === current ? <Icon name="check" size={18} stroke={2.6} /> : null}
                  onClick={() => onPick(t.id)}
                />
              </div>
              <RoundButton
                kind="plain"
                icon="trash"
                label={`Delete ${t.title}`}
                onClick={() => drop(t)}
              />
            </div>
          ))}
        </List>
      </Section>
    </Sheet>
  )
}
