'use client'

import { estimateFood, type SeenDish } from '@syntropy/ai'
import {
  type Ask,
  answerAsk,
  askAbout,
  describeItem,
  type MealSlot,
  newId,
} from '@syntropy/nutrition'
import { Button, Chips, Num, RoundButton, Sheet, Shimmer, settle, TextBox } from '@syntropy/ui/kit'
import { motion } from 'motion/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { LiveVideo } from '@/components/LiveVideo'
import { hasAi, withAi } from '@/lib/ai'
import { hhmm, today } from '@/lib/dates'
import { demoAi } from '@/lib/demoAi'
import { addTo, commitMeal, draftFrom, kcalOf, savedTo, slotNow } from '@/lib/meals'
import { SAMPLE_PLATE } from '@/lib/samplePlate'
import { useDictation } from '@/lib/useDictation'
import {
  captureFrame,
  compressImage,
  ensureCameraPermission,
  pickPhoto,
  takePhotoNative,
} from '@/platform/camera'
import { success, tap, thud } from '@/platform/haptics'
import { isDemoBuild, isNative } from '@/platform/native'
import { savePhoto } from '@/platform/storage'
import { toast, useNutrition, useProfile, useUi } from '@/stores'
import s from './Photo.module.css'

/** Enough to tell dal from kadhi, small enough to send in a blink. */
const LONG_SIDE = 896

type Phase = 'camera' | 'nocamera' | 'reading' | 'done' | 'failed'
const COUNT = ['Nothing', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine']

/** Photograph a plate. Dishes show up on the picture one by one as they are recognised. */
export function PhotoScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const slot = (q.get('slot') as MealSlot) || slotNow()
  const date = q.get('d') ?? today()
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const work = useRef<AbortController | null>(null)
  const [phase, setPhase] = useState<Phase>('camera')
  const [torch, setTorch] = useState<boolean | null>(null)
  const [still, setStill] = useState<string | null>(null)
  const [sample, setSample] = useState(false)
  const [dishes, setDishes] = useState<SeenDish[]>([])
  const [asks, setAsks] = useState<{ i: number; ask: Ask; pick: number | null; was: SeenDish }[]>(
    [],
  )
  const [next, setNext] = useState<string>()
  const [title, setTitle] = useState('')
  const [ms, setMs] = useState(0)
  const [error, setError] = useState('')
  const [fix, setFix] = useState(false)
  const [words, setWords] = useState('')
  const [ready, setReady] = useState(true)
  const sheet = useRef<HTMLDivElement>(null)
  const [sheetH, setSheetH] = useState(0)
  const busy = phase === 'reading'
  const total = dishes.reduce((a, d) => a + kcalOf(d), 0)

  const stop = useCallback(() => {
    for (const t of stream.current?.getTracks() ?? []) t.stop()
    stream.current = null
  }, [])
  const start = useCallback(async () => {
    setPhase('camera')
    setStill(null)
    setSample(false)
    setDishes([])
    setWords('')
    if (!navigator.mediaDevices?.getUserMedia || !(await ensureCameraPermission()))
      return setPhase('nocamera')
    try {
      const st = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      stream.current = st
      const can = st.getVideoTracks()[0]?.getCapabilities?.() as { torch?: boolean } | undefined
      setTorch(can?.torch ? false : null)
      if (video.current) {
        video.current.srcObject = st
        await video.current.play().catch(() => {})
      }
    } catch {
      setPhase('nocamera')
    }
  }, [])
  useEffect(() => {
    setReady(hasAi())
    void start()
    return () => {
      stop()
      work.current?.abort()
    }
  }, [start, stop])

  useEffect(() => {
    const el = sheet.current
    if (!el) return
    const o = new ResizeObserver(() => setSheetH(el.offsetHeight))
    o.observe(el)
    return () => o.disconnect()
  })

  const read = async (img: string, text?: string, example?: boolean) => {
    stop()
    work.current?.abort()
    const ctrl = new AbortController()
    work.current = ctrl
    setStill(img)
    setSample(!!example)
    setDishes([])
    setAsks([])
    setNext(undefined)
    setPhase('reading')
    thud()
    const [head, data = ''] = img.split(',')
    const input = {
      image: { data, mime: head.match(/data:([^;,]+)/)?.[1] ?? 'image/jpeg' },
      text,
      slot,
      cuisine: useProfile.getState().cuisine,
      signal: ctrl.signal,
      onProgress: (p: { dishes: SeenDish[]; next?: string; title?: string }) => {
        if (ctrl.signal.aborted) return
        setDishes((had) => {
          if (p.dishes.length > had.length) tap()
          return p.dishes
        })
        setNext(p.next)
      },
    }
    const r = example
      ? { ok: true as const, value: await estimateFood(demoAi, { ...input, model: 'demo' }) }
      : await withAi('vision', ({ client, model }) => estimateFood(client, { ...input, model }))
    if (ctrl.signal.aborted) return
    if (!r.ok) {
      setError(r.kind === 'blocked' ? 'I could not find any food in this picture.' : r.message)
      return setPhase('failed')
    }
    setDishes(r.value.dishes)
    setTitle(r.value.title)
    setMs(r.value.ms)
    setAsks(
      r.value.dishes.flatMap((d, i) => {
        const ask = askAbout(d)
        return ask ? [{ i, ask, pick: null, was: d }] : []
      }),
    )
    setNext(undefined)
    setPhase('done')
    success()
  }

  const shutter = async () => {
    if (!video.current?.videoWidth) return
    const frame = await captureFrame(video.current, LONG_SIDE).catch(() => '')
    if (!frame) return toast('That did not work. Try once more.', { icon: 'camera' })
    await read(frame)
  }
  const take = async (from: () => Promise<string | null>) => {
    const p = await from().catch(() => null)
    if (p) await read(await compressImage(p, LONG_SIDE, 0.8))
  }

  const pickFor = (n: number, v: number) => {
    tap()
    const a = asks[n]
    setAsks((xs) => xs.map((x, k) => (k === n ? { ...x, pick: v } : x)))
    setDishes((ds) =>
      ds.map((d, i) => (i === a.i ? { ...answerAsk(a.was, a.ask.options[v]), at: d.at } : d)),
    )
  }

  const keepPhoto = async () => {
    if (!still || sample) return undefined
    const id = newId('ph')
    return savePhoto(id, still).then(
      () => id,
      () => undefined,
    )
  }
  const save = async () => {
    commitMeal({
      slot,
      date,
      time: hhmm(),
      items: dishes.map((d) => d.item),
      title,
      photoId: await keepPhoto(),
    })
    success()
    toast(savedTo(slot))
    router.replace(date === today() ? '/food/' : `/food/?d=${date}`)
  }
  const edit = async () => {
    const left = Object.fromEntries(
      asks.filter((a) => a.pick == null).map((a) => [dishes[a.i].item.id, a.ask]),
    )
    useNutrition.getState().setDraft({
      ...draftFrom(dishes, { slot, date, photoId: await keepPhoto(), ms }),
      title,
      asks: left,
    })
    router.replace('/meal/review/')
  }
  const say = () => {
    router.replace('/food/')
    useUi.getState().set({ talk: { mode: 'voice', hint: 'food', date } })
  }
  const dictate = useDictation(words, setWords)
  const reread = () => {
    if (!still || !words.trim()) return
    setFix(false)
    void read(still, words.trim(), sample)
  }

  const open = phase === 'reading' || phase === 'done' || phase === 'failed'
  // One question at a time, and the last answer stays in view so it can be changed.
  const q1 = asks.findIndex((a) => a.pick == null)
  const at = q1 >= 0 ? q1 : asks.length - 1
  const asking = phase === 'done' ? asks[at] : undefined

  return (
    <div className={s.root}>
      <div
        className={`${s.pic} ${busy ? s.scan : ''}`}
        style={open && sheetH ? { height: `max(200px, calc(100% - ${sheetH - 30}px))` } : undefined}
      >
        <LiveVideo ref={video} visible={phase === 'camera'} label="Camera" />
        {still ? (
          <Picture src={still} dishes={dishes} looking={busy ? (next ?? '') : null} />
        ) : null}
      </div>

      <div className={s.bar}>
        <RoundButton icon="close" label="Close" className={s.dark} onClick={() => router.back()} />
        {phase === 'camera' && torch != null ? (
          <RoundButton
            icon="flash"
            label={torch ? 'Light off' : 'Light on'}
            className={s.dark}
            onClick={async () => {
              const track = stream.current?.getVideoTracks()[0]
              await track
                ?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
                .then(() => setTorch(!torch))
                .catch(() => {})
            }}
          />
        ) : null}
      </div>

      {phase === 'camera' && ready ? (
        <>
          <p className={s.hint}>Get the whole plate in, from above</p>
          <div className={s.controls} data-theme="dark">
            <RoundButton
              icon="gallery"
              iconSize={24}
              label="Pick a photo"
              className={s.dark}
              onClick={() => void take(pickPhoto)}
            />
            <button
              type="button"
              className={s.shutter}
              aria-label="Take the photo"
              onClick={() => void shutter()}
            />
            <RoundButton
              icon="mic"
              iconSize={24}
              label="Say it instead"
              className={s.dark}
              onClick={say}
            />
          </div>
        </>
      ) : null}

      {!open && (phase === 'nocamera' || !ready) ? (
        <motion.section
          className={s.sheet}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          transition={settle}
        >
          <div className={s.body}>
            <div className={s.head}>
              <CoachFace size={44} mood="open" />
              <h1 className="k-head">
                {ready ? 'I cannot see through the camera' : 'I need an AI to read photos'}
              </h1>
            </div>
            <p className="k-2" style={{ marginTop: 8 }}>
              {ready
                ? 'Allow the camera for Syntropy in your phone’s settings, or pick a photo you already have.'
                : 'Connect your ChatGPT account, or add a free Gemini key. Saying what you ate works without either.'}
            </p>
          </div>
          <div className={s.foot}>
            {ready ? (
              <>
                <Button kind="solid" grow icon="gallery" onClick={() => void take(pickPhoto)}>
                  Pick a photo
                </Button>
                {isNative() ? (
                  <Button icon="camera" onClick={() => void take(takePhotoNative)}>
                    Phone camera
                  </Button>
                ) : null}
              </>
            ) : (
              <Button kind="solid" grow href="/settings/ai/">
                Connect
              </Button>
            )}
            {isDemoBuild || !ready ? (
              <Button onClick={() => void read(SAMPLE_PLATE, undefined, true)}>
                See an example
              </Button>
            ) : (
              <Button icon="mic" onClick={say}>
                Say it
              </Button>
            )}
          </div>
        </motion.section>
      ) : null}

      {open ? (
        <motion.section
          ref={sheet}
          className={s.sheet}
          initial={{ y: '100%' }}
          animate={{ y: 0 }}
          transition={settle}
          aria-live="polite"
        >
          <div className={s.body}>
            <div className={s.head}>
              {phase === 'done' ? null : (
                <CoachFace size={44} mood={phase === 'failed' ? 'open' : 'think'} />
              )}
              <h1 className="k-head">
                {phase === 'failed'
                  ? error
                  : phase === 'done'
                    ? title || 'Your plate'
                    : dishes.length
                      ? `${COUNT[dishes.length] ?? dishes.length} found, still looking`
                      : 'Looking at your plate'}
              </h1>
              {dishes.length && phase !== 'failed' ? (
                <span>
                  <Num value={total} size={phase === 'done' ? 34 : 26} />{' '}
                  {phase === 'done' ? <span className="k-2">kcal</span> : null}
                </span>
              ) : null}
            </div>
            {phase === 'failed' ? null : (
              <ul className={s.found}>
                {dishes.map((d, i) => (
                  <motion.li
                    key={`${i}${d.item.name}`}
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={settle}
                  >
                    <span>
                      <b>{d.item.name}</b>
                      <small>{describeItem(d.item)}</small>
                    </span>
                    <Num value={kcalOf(d)} size={18} />
                  </motion.li>
                ))}
                {busy ? (
                  <li>
                    <span>{next ? <b>{next}</b> : <Shimmer w={130} h={18} />}</span>
                    <Shimmer w={40} h={18} />
                  </li>
                ) : null}
              </ul>
            )}
            {asking ? (
              <div className={s.ask}>
                <h2>
                  <CoachFace size={32} mood={asking.pick == null ? 'open' : 'happy'} />
                  {asking.ask.q}
                </h2>
                <Chips
                  raised
                  label={asking.ask.q}
                  options={asking.ask.options.map((o, n) => ({ value: String(n), label: o.label }))}
                  value={asking.pick == null ? null : String(asking.pick)}
                  onToggle={(v) => pickFor(at, Number(v))}
                />
              </div>
            ) : null}
          </div>
          <div className={s.foot}>
            {phase === 'done' ? (
              <>
                {sample && !isDemoBuild ? (
                  <Button kind="solid" size="l" block href="/settings/ai/">
                    Connect to use your own photos
                  </Button>
                ) : (
                  <Button kind="solid" size="l" block onClick={() => void save()}>
                    {addTo(slot)}
                  </Button>
                )}
                <Button grow icon="pencil" onClick={() => void edit()}>
                  Amounts
                </Button>
                <Button grow icon="mic" onClick={() => setFix(true)}>
                  Correct me
                </Button>
              </>
            ) : phase === 'failed' ? (
              <>
                <Button kind="solid" grow icon="camera" onClick={() => void start()}>
                  Try again
                </Button>
                <Button grow icon="mic" onClick={say}>
                  Say it
                </Button>
              </>
            ) : (
              <Button block icon="mic" onClick={say}>
                Say what it is instead
              </Button>
            )}
          </div>
        </motion.section>
      ) : null}

      <Sheet
        open={fix}
        onClose={() => setFix(false)}
        title="What did I get wrong?"
        foot={
          <>
            <Button icon="mic" onClick={() => void dictate.toggle()}>
              {dictate.on ? 'Done' : 'Speak'}
            </Button>
            <Button kind="solid" grow disabled={!words.trim() || dictate.on} onClick={reread}>
              Look again
            </Button>
          </>
        }
      >
        <TextBox
          raised
          hideLabel
          label="What did I get wrong?"
          placeholder="That is paneer, not chicken. It was cooked in 2 teaspoons of ghee."
          value={words}
          onChange={(e) => setWords(e.target.value)}
        />
      </Sheet>
    </div>
  )
}

/** The photo with a name tag on each dish. */
function Picture({
  src,
  dishes,
  looking,
}: {
  src: string
  dishes: SeenDish[]
  looking: string | null
}) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 390, h: 520 })
  const [nat, setNat] = useState({ w: 390, h: 520 })
  useEffect(() => {
    const el = box.current
    if (!el) return
    const o = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }))
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const tags = useMemo(() => {
    // The picture fills its box, so part of it is cut off; find each dish in what is left.
    const k = Math.max(size.w / nat.w, size.h / nat.h)
    const put: { x: number; y: number; w: number; name: string; kcal: number }[] = []
    for (const d of dishes) {
      if (!d.at) continue
      const kcal = kcalOf(d)
      const w = d.item.name.length * 7.7 + String(kcal).length * 8 + 33
      const x = d.at[0] * nat.w * k - (nat.w * k - size.w) / 2 - w / 2
      let y = d.at[1] * nat.h * k - (nat.h * k - size.h) / 2 - 17
      y = Math.max(44, Math.min(size.h - 76, y))
      // Clear of the close button in the corner.
      const left = Math.max(y < 108 ? 74 : 10, Math.min(size.w - w - 10, x))
      for (const o of put)
        if (Math.abs(o.y - y) < 40 && left < o.x + o.w && o.x < left + w) y = o.y + 40
      put.push({ x: left, y, w, name: d.item.name, kcal })
    }
    return put
  }, [dishes, size, nat])
  return (
    <div ref={box} style={{ position: 'absolute', inset: 0 }}>
      {/* biome-ignore lint/performance/noImgElement: a photo that was just taken */}
      <img
        src={src}
        alt="Your plate"
        onLoad={(e) =>
          setNat({
            w: e.currentTarget.naturalWidth || 390,
            h: e.currentTarget.naturalHeight || 520,
          })
        }
      />
      {tags.map((t, i) => (
        <motion.div
          key={`${i}${t.name}`}
          className={s.tag}
          initial={{ opacity: 0, scale: 0.7, x: t.x, y: t.y }}
          animate={{ opacity: 1, scale: 1, x: t.x, y: t.y }}
          transition={settle}
        >
          {t.name}
          <span>{t.kcal}</span>
        </motion.div>
      ))}
      {looking ? (
        <div
          className={s.tag}
          style={{
            left: '50%',
            top: 'auto',
            bottom: 48,
            transform: 'translateX(-50%)',
            background: 'rgba(0,0,0,0.55)',
            color: '#fff',
          }}
        >
          {looking}
        </div>
      ) : null}
    </div>
  )
}
