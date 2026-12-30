'use client'

import type { CoachAction } from '@syntropy/ai'
import { FOOD_BY_ID, itemFromFood, readFood, slotForHour } from '@syntropy/nutrition'
import { CoachOrb, fadedBorder, fadedBorderUser, Icon, IconButton, TypingDots } from '@syntropy/ui'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { DataChart } from '@/components/DataChart'
import { Markdown } from '@/components/Markdown'
import { PlanChange } from '@/components/PlanChange'
import { ThaliArt } from '@/components/ThaliArt'
import { hhmm, today } from '@/lib/dates'
import { draftFrom, readMeal } from '@/lib/meals'
import { startOnce } from '@/lib/planApply'
import { findExercise } from '@/lib/planEdit'
import { type Attached, sendChat, useAnswersWith, useLiveChat } from '@/lib/useChat'
import { useDictation } from '@/lib/useDictation'
import { compressImage } from '@/platform/camera'
import { success, tap } from '@/platform/haptics'
import { isDemoBuild } from '@/platform/native'
import { loadPhoto } from '@/platform/storage'
import {
  firstName,
  toast,
  useCoach,
  useNutrition,
  useProfile,
  useTraining,
  useWater,
} from '@/stores'
import type { ChatMessage } from '@/stores/coach'

const OPEN: Record<Extract<CoachAction, { type: 'open' }>['to'], string> = {
  scan: '/scan/',
  food: '/food/',
  plan: '/plan/',
  recovery: '/recovery/',
  progress: '/progress/',
  goal: '/goal/',
  forecast: '/records/',
  run: '/run/',
}
const ANY_GYM = { equipment: [], injuries: [] }

/** Offline demo replies for the web demo without an AI account. */
function demoReply(q: string) {
  const s = q.toLowerCase()
  if (/roti|dinner|eat|food|meal|protein/.test(s))
    return 'You have room for a light, high-protein dinner. 150 g paneer tikka, or a katori of dahi with 1 roti, keeps you on target.\nACTIONS: [{"label":"Log 1 scoop whey","type":"log_food","foodId":"whey","qty":1},{"label":"Open food log","type":"open","to":"food"}]'
  if (/tired|sleep|recover|sore/.test(s))
    return 'Your legs did the most work this week, so keep tomorrow light: mobility and a 30 minute walk.\nACTIONS: [{"label":"Open recovery","type":"open","to":"recovery"}]'
  if (/plan|week|split/.test(s))
    return 'Here is a three-day week that fits an hour a session. Look it over before you use it.\nACTIONS: [{"label":"Three-day week","type":"plan_new","days":3,"minutes":60,"why":"Each muscle twice a week"}]'
  if (/water|drink/.test(s))
    return 'Two glasses before dinner and one after gets you to your target.\nACTIONS: [{"label":"Log 500 ml water","type":"log_water","ml":500}]'
  return 'This is the demo, so I only know a few answers. In the app I read your meals, training and recovery first.'
}

function AttachmentCards({
  items,
}: {
  items: {
    kind: 'photo' | 'pdf'
    name: string
    photoId?: string
    size?: string
    preview?: string
  }[]
}) {
  return (
    <div
      aria-label="Attached files"
      style={{
        position: 'relative',
        alignSelf: 'flex-end',
        width: items.length > 1 ? 214 : 112,
        height: 128,
      }}
    >
      {items.slice(0, 2).map((a, i) => (
        <Card
          key={a.name + i}
          a={a}
          style={{
            position: 'absolute',
            [i ? 'right' : 'left']: 0,
            top: i ? 0 : 6,
            transform: `rotate(${i ? 5 : items.length > 1 ? -6 : 3}deg)`,
          }}
        />
      ))}
    </div>
  )
}

function Card({
  a,
  style,
}: {
  a: { kind: 'photo' | 'pdf'; name: string; photoId?: string; size?: string; preview?: string }
  style: React.CSSProperties
}) {
  const [src, setSrc] = useState<string | null>(a.preview ?? null)
  useEffect(() => {
    if (!src && a.photoId) void loadPhoto(a.photoId).then(setSrc)
  }, [a.photoId, src])
  return (
    <div
      style={{
        ...fadedBorder,
        ...style,
        width: 108,
        height: 118,
        borderRadius: 'var(--sq-20)',
        overflow: 'hidden',
      }}
    >
      {a.kind === 'photo' ? (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 6,
            top: 6,
            width: 96,
            height: 72,
            borderRadius: 'var(--sq-14)',
            overflow: 'hidden',
            background: '#2A221B',
          }}
        >
          {src ? (
            // biome-ignore lint/performance/noImgElement: local attachment
            <img src={src} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            <div style={{ position: 'absolute', left: -110, top: -40 }}>
              <ThaliArt scale={0.9} blur={1.2} />
            </div>
          )}
        </div>
      ) : (
        <div
          aria-hidden="true"
          style={{
            position: 'absolute',
            left: 8,
            top: 8,
            right: 8,
            height: 70,
            borderRadius: 'var(--sq-12)',
            padding: 9,
            display: 'flex',
            flexDirection: 'column',
            gap: 5,
            background: 'rgba(255,255,255,0.92)',
          }}
        >
          <span style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
            <span
              style={{
                height: 14,
                padding: '0 4px',
                borderRadius: 4,
                background: '#F0560F',
                color: '#FFF',
                fontSize: 7.5,
                fontWeight: 700,
                display: 'flex',
                alignItems: 'center',
              }}
            >
              PDF
            </span>
            <span
              style={{ height: 4, flexGrow: 1, borderRadius: 2, background: 'rgba(20,24,22,0.35)' }}
            />
          </span>
          {[90, 75, 84, 60].map((w) => (
            <span
              key={w}
              style={{
                height: 3,
                width: `${w}%`,
                borderRadius: 2,
                background: 'rgba(20,24,22,0.22)',
              }}
            />
          ))}
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          left: 10,
          bottom: 9,
          right: 8,
          display: 'flex',
          flexDirection: 'column',
          gap: 1,
        }}
      >
        <span
          style={{
            fontSize: 11.5,
            whiteSpace: 'nowrap',
            overflow: 'hidden',
            textOverflow: 'ellipsis',
          }}
        >
          {a.name}
        </span>
        <span className="sy-mono" style={{ fontSize: 9.5, color: 'var(--sy-ink-soft)' }}>
          {a.size}
        </span>
      </div>
    </div>
  )
}

export function ChatScreen() {
  const router = useRouter()
  const params = useSearchParams()
  const name = useProfile((p) => p.name)
  const coach = useCoach()
  const [threadId, setThreadId] = useState<string | null>(params.get('id'))
  const thread = coach.threads.find((t) => t.id === threadId)
  const [draft, setDraft] = useState('')
  const live = useLiveChat()
  const thinking = !!threadId && live.busy === threadId
  const streamText = thinking ? live.text : ''
  const by = useAnswersWith()
  const [pending, setPending] = useState<Attached[]>([])
  const [working, setWorking] = useState<string | null>(null)
  const scroller = useRef<HTMLDivElement>(null)
  const asked = useRef(false)

  const messages = thread?.messages ?? []
  const count = messages.length
  // biome-ignore lint/correctness/useExhaustiveDependencies: follows the conversation as it grows
  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' })
  }, [count, streamText.length > 0, Math.floor(streamText.length / 160)])

  const send = (text: string) => {
    const t = text.trim()
    if ((!t && !pending.length) || live.busy) return
    tap()
    const demo = !by && isDemoBuild ? demoReply(t) : undefined
    const id = sendChat(threadId, t, pending, demo)
    setPending([])
    setDraft('')
    if (id !== threadId) {
      setThreadId(id)
      router.replace(`/coach/chat/?id=${id}`)
    }
  }
  const mic = useDictation(draft, setDraft, send)

  // A question passed in from the intro or elsewhere (?q=) is asked once.
  useEffect(() => {
    const q = params.get('q')
    if (q && !asked.current) {
      asked.current = true
      send(q)
    }
  })

  const mark = (m: ChatMessage, label: string) => {
    if (threadId) useCoach.getState().patch(threadId, m.id, { done: [...(m.done ?? []), label] })
  }

  const runAction = async (m: ChatMessage, a: CoachAction) => {
    tap()
    if (a.type === 'open') return router.push(OPEN[a.to])
    if (a.type === 'meals')
      return router.push(`/food/plan/?wish=${encodeURIComponent(a.wish.slice(0, 300))}`)
    if (a.type === 'goal')
      return router.push(
        `/goal/?type=${a.goal}${a.pace ? `&pace=${a.pace}` : ''}${a.targetKg ? `&target=${a.targetKg}` : ''}`,
      )
    if (a.type === 'log_meal') {
      setWorking(a.label)
      const r = await readMeal(a.text, readFood(a.text, 'text'))
      setWorking(null)
      if (!r.dishes.length) return toast(r.trouble ?? 'I could not work that out')
      useNutrition.getState().setDraft(draftFrom(r.dishes, { said: a.text, missed: r.missed }))
      mark(m, a.label)
      return router.push('/meal/review/')
    }
    if (a.type === 'workout') {
      if (useTraining.getState().S.active) return toast('Finish the session you are in first')
      if (!startOnce(a.name, a.ex)) return toast('None of these exercises fit your gym')
      mark(m, a.label)
      return router.push('/workout/')
    }
    if (a.type === 'log_food') {
      const f = FOOD_BY_ID[a.foodId]
      if (!f) return
      const slot = slotForHour(new Date().getHours())
      const before = useNutrition.getState().meals
      useNutrition.getState().addItems(
        today(),
        slot,
        [itemFromFood(f, a.qty, 'manual')],
        before.some((x) => x.date === today() && x.slot === slot),
      )
      toast(`Logged ${a.qty} × ${f.name}`, {
        action: { label: 'Undo', run: () => useNutrition.setState({ meals: before }) },
      })
    } else if (a.type === 'log_water') {
      for (let ml = a.ml; ml > 0; ml -= 250) useWater.getState().add(Math.min(250, ml))
      toast(`${a.ml} ml water logged`, { icon: 'drop' })
    } else if (a.type === 'log_weight') {
      useProfile.getState().set({ weightKg: a.kg })
      useTraining.getState().addWeighIn(a.kg)
      toast('Weight saved')
    }
    success()
    mark(m, a.label)
  }

  const addFiles = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*,application/pdf'
    input.multiple = true
    input.onchange = async () => {
      const out: Attached[] = []
      for (const f of Array.from(input.files ?? []).slice(0, 3)) {
        const dataUrl = await new Promise<string>((res) => {
          const r = new FileReader()
          r.onload = () => res(String(r.result))
          r.readAsDataURL(f)
        })
        const size =
          f.size > 1e6 ? `${(f.size / 1e6).toFixed(1)} MB` : `${Math.round(f.size / 1000)} KB`
        if (f.type === 'application/pdf') {
          if (f.size > 8e6) {
            toast('PDF is over 8 MB. Try a smaller one.')
            continue
          }
          out.push({
            kind: 'pdf',
            name: f.name,
            mime: 'application/pdf',
            data: dataUrl.split(',')[1] ?? '',
            size: `PDF · ${size}`,
          })
        } else {
          const small = await compressImage(dataUrl, 1024)
          out.push({
            kind: 'photo',
            name: f.name.replace(/\.[^.]+$/, '') || 'Photo',
            mime: 'image/jpeg',
            data: small.split(',')[1] ?? '',
            preview: small,
            size: `JPG · ${hhmm()}`,
          })
        }
      }
      setPending((p) => [...p, ...out].slice(0, 3))
    }
    input.click()
  }

  const QUICK = [
    {
      label: 'Scan plate',
      icon: 'scan' as const,
      run: () => router.push('/scan/'),
      art: <ThaliMini />,
    },
    { label: 'Add files', icon: 'file' as const, run: addFiles, art: <PdfMini /> },
    {
      label: 'Plan week',
      icon: 'calendar' as const,
      run: () => send('Plan my training for next week from my logs.'),
      art: <PlanMini />,
    },
    {
      label: 'Voice chat',
      icon: 'waveform' as const,
      run: () => void mic.toggle(),
      art: <CoachOrb size={50} glow={false} />,
    },
  ]

  return (
    <div style={{ position: 'fixed', inset: 0, background: 'var(--sy-void)', overflow: 'hidden' }}>
      <div
        style={{
          position: 'absolute',
          left: 20,
          right: 20,
          top: 'max(var(--sy-top-pad), calc(var(--sy-safe-top) + 16px))',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          maxWidth: 480,
          margin: '0 auto',
          zIndex: 2,
        }}
      >
        <IconButton
          icon="plus"
          label="New chat"
          onClick={() => {
            setThreadId(null)
            router.replace('/coach/chat/')
          }}
          style={{ color: '#FFD98A' }}
        />
        <h1 style={{ margin: 0, fontSize: 18, fontWeight: 500, letterSpacing: '-0.02em' }}>
          Coach
        </h1>
        <IconButton
          icon="close"
          label="Close chat"
          onClick={() => {
            router.back()
          }}
        />
      </div>
      <div
        ref={scroller}
        className="hide-scroll"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          top: 'calc(max(var(--sy-top-pad), calc(var(--sy-safe-top) + 16px)) + 52px)',
          bottom: 'calc(210px + var(--sy-safe-bottom))',
          overflowY: 'auto',
          padding: '8px 20px 28px',
          display: 'flex',
          flexDirection: 'column',
          gap: 20,
          maxWidth: 520,
          margin: '0 auto',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 14, paddingTop: 4 }}>
          <CoachOrb size={60} state={thinking ? 'thinking' : 'idle'} glow={false} />
          <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
            <span style={{ fontSize: 14, color: 'var(--sy-ink-soft)' }}>
              Hi, {firstName(name)}!
            </span>
            <span style={{ fontSize: 23, fontWeight: 500, letterSpacing: '-0.03em' }}>
              How can I help today?
            </span>
          </div>
        </div>
        <AnimatePresence initial={false}>
          {messages.map((m) =>
            m.role === 'user' ? (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-end' }}
              >
                {m.attachments?.length ? <AttachmentCards items={m.attachments} /> : null}
                {m.text ? (
                  <div
                    style={{
                      ...fadedBorderUser,
                      maxWidth: 270,
                      padding: '12px 15px',
                      borderRadius: '22px 22px 6px 22px',
                      fontSize: 14.5,
                      lineHeight: 1.45,
                    }}
                  >
                    {m.text}
                  </div>
                ) : null}
              </motion.div>
            ) : (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                style={{ display: 'flex', flexDirection: 'column', gap: 8 }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <CoachOrb size={26} glow={false} />
                  <span style={{ fontSize: 13, fontWeight: 500 }}>Coach</span>
                  <span className="sy-mono" style={{ fontSize: 10, color: 'var(--sy-ink-dim)' }}>
                    {hhmm(new Date(m.at))}
                  </span>
                </div>
                <div
                  style={{
                    ...fadedBorder,
                    padding: '14px 16px',
                    borderRadius: '6px 22px 22px 22px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 10,
                    fontSize: 14,
                    lineHeight: 1.5,
                    color: m.error ? '#FFD98A' : 'rgba(255,255,255,0.86)',
                  }}
                >
                  <Markdown text={m.text} />
                  {m.error ? (
                    <a
                      href="/settings/ai/"
                      style={{
                        color: '#FFD98A',
                        fontSize: 13,
                        textDecoration: 'underline',
                        lineHeight: '44px',
                      }}
                    >
                      Open AI settings
                    </a>
                  ) : null}
                  {tapsOf(m).length ? (
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', paddingTop: 2 }}>
                      {tapsOf(m).map((a, i) => {
                        const done = m.done?.includes(a.label)
                        const primary = a.type !== 'open'
                        return (
                          <button
                            key={a.label + i}
                            type="button"
                            disabled={done || working === a.label}
                            onClick={() => void runAction(m, a)}
                            style={{
                              minHeight: 44,
                              padding: '0 14px',
                              borderRadius: 22,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                              font: 'inherit',
                              fontSize: 12.5,
                              cursor: done ? 'default' : 'pointer',
                              background: primary
                                ? 'rgba(159,196,110,0.12)'
                                : 'rgba(255,255,255,0.06)',
                              border: `1px solid ${primary ? 'rgba(159,196,110,0.3)' : 'rgba(255,255,255,0.1)'}`,
                              color: primary ? '#CFE3AE' : '#FFFFFF',
                              opacity: done ? 0.55 : 1,
                            }}
                          >
                            {primary ? <Icon name={done ? 'check' : 'plus'} size={14} /> : null}
                            {a.label}
                          </button>
                        )
                      })}
                    </div>
                  ) : null}
                </div>
                {m.actions?.map((a, i) =>
                  a.type === 'chart' ? (
                    <DataChart
                      key={a.label + i}
                      of={a.of}
                      exId={a.lift ? (findExercise(a.lift, ANY_GYM) ?? undefined) : undefined}
                    />
                  ) : a.type === 'plan' || a.type === 'plan_new' ? (
                    <PlanChange
                      key={a.label + i}
                      action={a}
                      state={
                        m.done?.includes(a.label)
                          ? 'used'
                          : m.done?.includes(`-${a.label}`)
                            ? 'kept'
                            : undefined
                      }
                      onAnswer={(x) => mark(m, x === 'used' ? a.label : `-${a.label}`)}
                    />
                  ) : null,
                )}
              </motion.div>
            ),
          )}
        </AnimatePresence>
        {thinking ? (
          streamText ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <CoachOrb size={26} state="thinking" glow={false} />
                <span style={{ fontSize: 13, fontWeight: 500 }}>Coach</span>
              </div>
              <div
                style={{
                  ...fadedBorder,
                  padding: '14px 16px',
                  borderRadius: '6px 22px 22px 22px',
                  fontSize: 14,
                  lineHeight: 1.5,
                  color: 'rgba(255,255,255,0.86)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                }}
              >
                <Markdown text={streamText} />
              </div>
            </div>
          ) : (
            <div
              role="status"
              aria-label="Coach is thinking"
              style={{ display: 'flex', alignItems: 'center', gap: 10 }}
            >
              <CoachOrb size={26} state="thinking" glow={false} />
              <span
                style={{
                  ...fadedBorder,
                  height: 36,
                  padding: '0 14px',
                  borderRadius: 18,
                  display: 'flex',
                  alignItems: 'center',
                }}
              >
                <TypingDots />
              </span>
            </div>
          )
        ) : null}
      </div>
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: 0,
          right: 0,
          bottom: 'calc(196px + var(--sy-safe-bottom))',
          height: 40,
          background: 'linear-gradient(0deg, rgba(10,10,10,0.95), rgba(10,10,10,0))',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 'calc(100px + var(--sy-safe-bottom))',
          maxWidth: 488,
          margin: '0 auto',
        }}
      >
        {pending.length ? (
          <div style={{ display: 'flex', gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
            {pending.map((p, i) => (
              <span
                key={p.name + i}
                style={{
                  ...fadedBorder,
                  height: 32,
                  padding: '0 6px 0 12px',
                  borderRadius: 16,
                  display: 'flex',
                  alignItems: 'center',
                  gap: 6,
                  fontSize: 12,
                }}
              >
                <Icon name={p.kind === 'pdf' ? 'file' : 'gallery'} size={13} />
                {p.name.slice(0, 18)}
                <button
                  type="button"
                  aria-label={`Remove ${p.name}`}
                  onClick={() => setPending((x) => x.filter((_, j) => j !== i))}
                  style={{
                    border: 0,
                    background: 'transparent',
                    color: 'inherit',
                    cursor: 'pointer',
                    display: 'flex',
                  }}
                >
                  <Icon name="close" size={13} />
                </button>
              </span>
            ))}
          </div>
        ) : (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0,1fr))', gap: 8 }}>
            {QUICK.map((q) => (
              <button
                key={q.label}
                type="button"
                onClick={q.run}
                style={{
                  ...fadedBorder,
                  position: 'relative',
                  height: 92,
                  borderRadius: 'var(--sq-22)',
                  padding: '0 10px 10px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'flex-end',
                  alignItems: 'flex-start',
                  textAlign: 'left',
                  overflow: 'visible',
                  font: 'inherit',
                  color: '#FFFFFF',
                  cursor: 'pointer',
                }}
              >
                <span
                  aria-hidden="true"
                  style={{
                    position: 'absolute',
                    left: '50%',
                    top: -22,
                    transform: 'translateX(-50%)',
                  }}
                >
                  {q.art}
                </span>
                <span
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 5,
                    fontSize: 11.5,
                    whiteSpace: 'nowrap',
                  }}
                >
                  <Icon name={q.icon} size={13} />
                  {q.label}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault()
          send(draft)
        }}
        style={{
          ...fadedBorder,
          position: 'absolute',
          left: 16,
          right: 16,
          bottom: 'calc(30px + var(--sy-safe-bottom))',
          maxWidth: 488,
          margin: '0 auto',
          height: 58,
          borderRadius: 29,
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          padding: '0 7px 0 18px',
        }}
      >
        <label htmlFor="chat-in" className="sy-sr-only">
          Message your coach
        </label>
        <input
          id="chat-in"
          type="text"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={mic.on ? 'Listening…' : 'Ask your coach anything'}
          autoComplete="off"
          enterKeyHint="send"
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
          style={{ color: mic.on ? '#FFD98A' : 'rgba(255,255,255,0.75)' }}
        />
        <button
          type={thinking ? 'button' : 'submit'}
          aria-label={thinking ? 'Stop the answer' : 'Send'}
          onClick={thinking ? () => live.stop?.() : undefined}
          style={{
            width: 44,
            height: 44,
            borderRadius: 22,
            padding: 0,
            border: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: '#FFFFFF',
            cursor: 'pointer',
            background: 'var(--sy-fab)',
            boxShadow: '0 8px 20px rgba(240,86,15,0.4), inset 0 1px 0 rgba(255,255,255,0.5)',
          }}
        >
          <Icon name={thinking ? 'stop' : 'arrowUp'} size={20} stroke={2} />
        </button>
      </form>
    </div>
  )
}

/** What becomes a button. Plans and charts are drawn as cards instead. */
const tapsOf = (m: ChatMessage) =>
  (m.actions ?? []).filter((a) => a.type !== 'plan' && a.type !== 'plan_new' && a.type !== 'chart')

function ThaliMini() {
  return (
    <span
      style={{
        display: 'block',
        position: 'relative',
        width: 58,
        height: 58,
        borderRadius: 29,
        overflow: 'hidden',
        boxShadow: '0 10px 20px rgba(0,0,0,0.4)',
        transform: 'rotate(-8deg)',
      }}
    >
      <span style={{ position: 'absolute', left: -12, top: -12 }}>
        <ThaliArt scale={0.26} blur={0.6} />
      </span>
    </span>
  )
}
function PdfMini() {
  return (
    <span style={{ display: 'block', position: 'relative', width: 64, height: 58 }}>
      <span
        style={{
          position: 'absolute',
          left: 4,
          top: 6,
          width: 38,
          height: 48,
          borderRadius: 8,
          background: 'rgba(255,255,255,0.85)',
          transform: 'rotate(-10deg)',
          boxShadow: '0 8px 16px rgba(0,0,0,0.35)',
        }}
      />
      <span
        style={{
          position: 'absolute',
          left: 22,
          top: 2,
          width: 38,
          height: 48,
          borderRadius: 8,
          background: '#FFFFFF',
          transform: 'rotate(8deg)',
          boxShadow: '0 8px 16px rgba(0,0,0,0.35)',
          display: 'flex',
          alignItems: 'flex-start',
          padding: 6,
        }}
      >
        <span
          style={{
            height: 11,
            padding: '0 3px',
            borderRadius: 3,
            background: '#F0560F',
            color: '#fff',
            fontSize: 6.5,
            fontWeight: 700,
            display: 'flex',
            alignItems: 'center',
          }}
        >
          PDF
        </span>
      </span>
    </span>
  )
}
function PlanMini() {
  const c = [
    '#9FC46E',
    'rgba(255,255,255,0.12)',
    '#9FC46E',
    '#F0560F',
    'rgba(255,255,255,0.12)',
    'rgba(255,255,255,0.45)',
    'rgba(255,255,255,0.12)',
    '#9FC46E',
  ]
  return (
    <span
      style={{
        display: 'grid',
        gridTemplateColumns: 'repeat(4, 11px)',
        gap: 3,
        padding: 8,
        borderRadius: 'var(--sq-14)',
        background: 'rgba(28,34,31,0.95)',
        border: '1px solid rgba(255,255,255,0.12)',
        boxShadow: '0 10px 20px rgba(0,0,0,0.4)',
        transform: 'rotate(6deg)',
      }}
    >
      {c.map((x, i) => (
        <span key={i} style={{ width: 11, height: 11, borderRadius: 4, background: x }} />
      ))}
    </span>
  )
}
