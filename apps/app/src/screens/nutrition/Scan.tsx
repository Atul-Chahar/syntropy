'use client'

import { estimateFood, type SeenDish } from '@syntropy/ai'
import { formatQty, type MealSlot, mealTotals, newId, slotForHour } from '@syntropy/nutrition'
import { Dot, Icon, IconButton, PillButton, Skeleton, TrackSegmented } from '@syntropy/ui'
import { AnimatePresence, motion } from 'motion/react'
import { useRouter, useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useRef, useState } from 'react'
import { LiveVideo } from '@/components/LiveVideo'
import { ThaliArt } from '@/components/ThaliArt'
import { hasAi, withAi } from '@/lib/ai'
import { today } from '@/lib/dates'
import { demoAi } from '@/lib/demoAi'
import { draftFrom } from '@/lib/meals'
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
import { toast, useNutrition, useProfile } from '@/stores'

type Phase = 'camera' | 'nocamera' | 'analysing' | 'result' | 'error'

/** Where a dish sits on the screen, for a picture that covers it. */
function spots(dishes: SeenDish[], nat: { w: number; h: number } | null) {
  const w = window.innerWidth
  const h = window.innerHeight
  const taken: { x: number; y: number }[] = []
  return dishes.slice(0, 6).map((d, i) => {
    const k = nat ? Math.max(w / nat.w, h / nat.h) : 1
    const at = d.at ?? [0.3 + 0.4 * (i % 2), 0.25 + 0.1 * i]
    const dx = nat ? at[0] * nat.w * k - (nat.w * k - w) / 2 : at[0] * w
    const dy = nat ? at[1] * nat.h * k - (nat.h * k - h) / 2 : at[1] * h
    const dot = { x: Math.min(w - 20, Math.max(20, dx)), y: Math.min(h * 0.62, Math.max(120, dy)) }
    const label = { x: Math.min(w - 152, Math.max(12, dot.x - 70)), y: dot.y + 14 }
    while (taken.some((t) => Math.abs(t.x - label.x) < 146 && Math.abs(t.y - label.y) < 54))
      label.y += 8
    taken.push(label)
    return { dot, label }
  })
}

/** Enough to tell dal from kadhi, small enough to send in a blink. */
const LONG_SIDE = 896

type Result = { title: string; dishes: SeenDish[]; ms: number }

export function ScanScreen() {
  const router = useRouter()
  const q = useSearchParams()
  const slot = (q.get('slot') as MealSlot) || slotForHour(new Date().getHours())
  const date = q.get('d') ?? today()
  const setDraft = useNutrition((s) => s.setDraft)
  const video = useRef<HTMLVideoElement>(null)
  const stream = useRef<MediaStream | null>(null)
  const [phase, setPhase] = useState<Phase>('camera')
  const [still, setStill] = useState<string | null>(null)
  const [result, setResult] = useState<Result | null>(null)
  const [nat, setNat] = useState<{ w: number; h: number } | null>(null)
  const [next, setNext] = useState<string>()
  const [sample, setSample] = useState(false)
  const [words, setWords] = useState('')
  const dictate = useDictation(words, setWords)
  const work = useRef<AbortController | null>(null)
  const [error, setError] = useState('')
  const [torch, setTorch] = useState(false)
  const [ready, setReady] = useState<boolean | null>(null)
  const [mode, setMode] = useState<'library' | 'photo' | 'manual'>('photo')

  useEffect(() => {
    setReady(hasAi())
    return () => work.current?.abort()
  }, [])

  const stop = useCallback(() => {
    for (const t of stream.current?.getTracks() ?? []) t.stop()
    stream.current = null
  }, [])

  const start = useCallback(async () => {
    setPhase('camera')
    if (!navigator.mediaDevices?.getUserMedia || !(await ensureCameraPermission()))
      return setPhase('nocamera')
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment', width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: false,
      })
      stream.current = s
      if (video.current) {
        video.current.srcObject = s
        await video.current.play().catch(() => {})
      }
    } catch {
      setPhase('nocamera')
    }
  }, [])

  useEffect(() => {
    void start()
    return stop
  }, [start, stop])

  const toggleTorch = async () => {
    const track = stream.current?.getVideoTracks()[0]
    try {
      await track?.applyConstraints({ advanced: [{ torch: !torch } as MediaTrackConstraintSet] })
      setTorch(!torch)
    } catch {}
  }

  /** Dishes show up on the picture one by one, as they are recognised. */
  const analyse = async (dataUrl: string | null, text?: string, example = false) => {
    const [head, data] = (dataUrl ?? '').split(',')
    if (!dataUrl || !data) {
      if (dataUrl) toast('Could not read that photo. Please try again.')
      return
    }
    stop()
    work.current?.abort()
    const ctl = new AbortController()
    work.current = ctl
    setStill(dataUrl)
    setSample(example)
    setResult(null)
    setNext(undefined)
    setPhase('analysing')
    thud()
    let seen = 0
    const input = {
      image: { data, mime: head.match(/data:([^;,]+)/)?.[1] ?? 'image/jpeg' },
      text,
      slot,
      cuisine: useProfile.getState().cuisine,
      signal: ctl.signal,
      onProgress: (p: { dishes: SeenDish[]; next?: string; title?: string }) => {
        if (ctl.signal.aborted) return
        if (p.dishes.length > seen) tap()
        seen = p.dishes.length
        setResult({ title: p.title ?? '', dishes: p.dishes, ms: 0 })
        setNext(p.next)
      },
    }
    const r = example
      ? { ok: true as const, value: await estimateFood(demoAi, { ...input, model: 'demo' }) }
      : await withAi('vision', ({ client, model }) => estimateFood(client, { ...input, model }))
    if (ctl.signal.aborted) return
    if (r.ok) {
      setResult(r.value)
      setPhase('result')
      success()
    } else {
      setResult(null)
      setError(
        r.kind === 'blocked'
          ? 'Could not find food in this photo. Try a clearer, top-down photo, or add items by name.'
          : r.message,
      )
      setPhase('error')
    }
  }

  const shutter = async () => {
    if (!video.current || !stream.current) return
    if (!video.current.videoWidth) {
      toast('Camera is still starting…')
      return
    }
    try {
      const frame = await captureFrame(video.current, LONG_SIDE)
      if (!frame) {
        toast('Could not capture frame. Try again or pick from library.')
        return
      }
      await analyse(frame)
    } catch {
      toast('Could not capture photo. Try again or pick from library.')
    }
  }

  const nativeCapture = async () => {
    try {
      const photo = await takePhotoNative()
      if (photo) await analyse(await compressImage(photo, LONG_SIDE, 0.8))
    } catch {
      toast('Could not open camera. Pick a photo from your library instead.')
    }
  }

  const fromLibrary = async () => {
    try {
      const p = await pickPhoto()
      setMode('photo')
      if (p) await analyse(await compressImage(p, LONG_SIDE, 0.8))
    } catch {
      setMode('photo')
      toast('Could not open photo library.')
    }
  }

  const trySample = () => analyse(SAMPLE_PLATE, undefined, true)

  const review = async () => {
    if (!result) return
    let photoId: string | undefined
    if (still && !sample) {
      photoId = newId('ph')
      await savePhoto(photoId, still).catch(() => {
        photoId = undefined
      })
    }
    setDraft({
      ...draftFrom(result.dishes, { slot, date, photoId, ms: result.ms }),
      title: result.title,
    })
    router.push('/meal/review/')
  }

  const items = result?.dishes.map((d) => d.item) ?? []
  const tot = result ? mealTotals({ items }) : null
  const places = result ? spots(result.dishes, nat) : []
  const showLabels = (phase === 'result' || phase === 'analysing') && result

  return (
    <div style={{ position: 'fixed', inset: 0, overflow: 'hidden', background: '#050505' }}>
      {/* Camera, frozen photo, or the thali stand-in */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 80% 55% at 50% 40%, #3A2E24 0%, #1C1712 55%, #050505 100%)',
        }}
      />
      <LiveVideo ref={video} visible={phase === 'camera'} label="Camera preview" />
      {still ? (
        // biome-ignore lint/performance/noImgElement: captured frame
        <img
          src={still}
          alt="Your meal"
          onLoad={(e) =>
            setNat({ w: e.currentTarget.naturalWidth, h: e.currentTarget.naturalHeight })
          }
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      ) : phase !== 'camera' ? (
        <div
          style={{
            position: 'absolute',
            left: '50%',
            top: 'calc(186px + var(--sy-safe-top) - 24px)',
            marginLeft: -155,
          }}
        >
          <ThaliArt blur={4} />
        </div>
      ) : null}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          background:
            'radial-gradient(ellipse 70% 50% at 50% 40%, rgba(0,0,0,0) 45%, rgba(0,0,0,0.6) 100%)',
        }}
      />

      {/* Viewfinder */}
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          left: '50%',
          marginLeft: -165,
          top: 'calc(176px + var(--sy-safe-top) - 24px)',
          width: 330,
          height: 330,
        }}
      >
        {[
          {
            left: 0,
            top: 0,
            borderTop: '2px solid #FFFFFF',
            borderLeft: '2px solid #FFFFFF',
            borderTopLeftRadius: 22,
          },
          {
            right: 0,
            top: 0,
            borderTop: '2px solid #FFFFFF',
            borderRight: '2px solid #FFFFFF',
            borderTopRightRadius: 22,
          },
          {
            left: 0,
            bottom: 0,
            borderBottom: '2px solid #FFFFFF',
            borderLeft: '2px solid #FFFFFF',
            borderBottomLeftRadius: 22,
          },
          {
            right: 0,
            bottom: 0,
            borderBottom: '2px solid #FFFFFF',
            borderRight: '2px solid #FFFFFF',
            borderBottomRightRadius: 22,
          },
        ].map((s, i) => (
          <div key={i} style={{ position: 'absolute', width: 34, height: 34, ...s }} />
        ))}
        {phase === 'camera' || phase === 'analysing' || phase === 'nocamera' ? (
          <div
            style={{
              position: 'absolute',
              left: 18,
              right: 18,
              top: 22,
              height: 2,
              borderRadius: 1,
              background:
                'linear-gradient(90deg, rgba(255,217,138,0), #FFD98A, rgba(255,217,138,0))',
              boxShadow: '0 0 18px 4px rgba(255,150,110,0.45)',
              animation: `sy-scan ${phase === 'analysing' ? 1.4 : 3.4}s ease-in-out infinite`,
            }}
          />
        ) : null}
      </div>

      {/* Detection labels */}
      <AnimatePresence>
        {showLabels
          ? result.dishes.slice(0, 6).map(({ item: it }, i) => {
              const s = places[i]
              return (
                <motion.div
                  key={it.id}
                  initial={{ opacity: 0, scale: 0.8 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ duration: 0.25 }}
                >
                  <div
                    aria-hidden="true"
                    style={{
                      position: 'absolute',
                      left: s.dot.x - 9,
                      top: s.dot.y - 9,
                      width: 18,
                      height: 18,
                      borderRadius: 9,
                      background: 'rgba(255,255,255,0.25)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <div
                      style={{
                        width: 8,
                        height: 8,
                        borderRadius: 4,
                        background: '#FFFFFF',
                        boxShadow: '0 0 12px rgba(255,255,255,0.8)',
                      }}
                    />
                  </div>
                  <div
                    className="sy-glass-dark"
                    style={{
                      position: 'absolute',
                      left: s.label.x,
                      top: s.label.y,
                      maxWidth: 140,
                      padding: '8px 12px',
                      borderRadius: 'var(--sq-14)',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 2,
                    }}
                  >
                    <div
                      style={{
                        fontSize: 13,
                        fontWeight: 500,
                        letterSpacing: '-0.01em',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                      }}
                    >
                      {it.name}
                    </div>
                    <div className="sy-mono" style={{ fontSize: 10.5, color: 'var(--sy-ink-mid)' }}>
                      {Math.round(it.per.kcal * it.qty)} kcal
                    </div>
                  </div>
                </motion.div>
              )
            })
          : null}
      </AnimatePresence>

      {/* Top bar */}
      <div
        style={{
          position: 'absolute',
          left: 20,
          right: 20,
          top: 'max(var(--sy-top-pad), calc(var(--sy-safe-top) + 16px))',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          maxWidth: 440,
          margin: '0 auto',
        }}
      >
        <IconButton
          icon="close"
          label="Close scanner"
          onClick={() => {
            stop()
            router.back()
          }}
        />
        <div
          className="sy-glass-dark"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 8,
            height: 36,
            padding: '0 14px',
            borderRadius: 18,
            fontSize: 13,
          }}
        >
          <span
            style={{
              width: 7,
              height: 7,
              borderRadius: 4,
              background: ready === false ? '#FFD98A' : '#9FC46E',
              animation: 'sy-pulse 1.6s ease-in-out infinite',
            }}
          />
          {ready !== false
            ? 'Any plate, any cuisine'
            : isDemoBuild
              ? 'Demo · sample results'
              : 'Connect ChatGPT to scan'}
        </div>
        <IconButton
          icon="flash"
          label="Toggle flash"
          pressed={torch}
          onClick={toggleTorch}
          style={torch ? { color: '#FFD98A' } : undefined}
        />
      </div>

      {/* Capture controls */}
      <AnimatePresence>
        {phase === 'camera' || phase === 'nocamera' ? (
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 20 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 'calc(34px + var(--sy-safe-bottom))',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: 22,
            }}
          >
            {phase === 'nocamera' ? (
              <div
                className="sy-glass-dark"
                style={{
                  margin: '0 24px',
                  padding: '12px 16px',
                  borderRadius: 'var(--sq-18)',
                  fontSize: 13.5,
                  lineHeight: 1.45,
                  color: 'rgba(255,255,255,0.8)',
                  textAlign: 'center',
                  maxWidth: 340,
                }}
              >
                {isNative()
                  ? 'Live preview is unavailable. Tap below to open your camera or pick a photo from Library.'
                  : `Camera is not available here. Pick a photo from your gallery${ready === false ? ' or try a sample plate' : ''}.`}
              </div>
            ) : null}
            <button
              type="button"
              aria-label="Take photo"
              onClick={
                phase === 'camera'
                  ? shutter
                  : isNative()
                    ? nativeCapture
                    : ready !== false
                      ? fromLibrary
                      : trySample
              }
              style={{
                width: 76,
                height: 76,
                borderRadius: 38,
                border: '3px solid #FFFFFF',
                background: 'transparent',
                padding: 5,
                cursor: 'pointer',
              }}
            >
              <span
                style={{
                  display: 'block',
                  width: '100%',
                  height: '100%',
                  borderRadius: '50%',
                  background: 'var(--sy-fab)',
                  boxShadow: '0 10px 28px rgba(240,86,15,0.45)',
                }}
              />
            </button>
            <TrackSegmented
              label="Capture mode"
              value={mode}
              onChange={async (m) => {
                setMode(m)
                if (m === 'manual') return router.push(`/meal/add/?slot=${slot}&d=${date}`)
                if (m === 'library') await fromLibrary()
              }}
              options={[
                { value: 'library', label: 'Library', icon: 'gallery' },
                { value: 'photo', label: 'Photo' },
                { value: 'manual', label: 'Manual', icon: 'pencil' },
              ]}
            />
            {ready === false ? (
              <button
                type="button"
                onClick={trySample}
                style={{
                  border: 0,
                  background: 'transparent',
                  color: '#FFD98A',
                  font: 'inherit',
                  fontSize: 13.5,
                  minHeight: 44,
                  cursor: 'pointer',
                }}
              >
                Try a sample plate
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>

      {/* Result / analysing / error sheet */}
      <AnimatePresence>
        {phase === 'analysing' || phase === 'result' || phase === 'error' ? (
          <motion.section
            aria-label="Scan result"
            aria-live="polite"
            initial={{ y: '100%' }}
            animate={{ y: 0 }}
            exit={{ y: '100%' }}
            transition={{ type: 'spring', stiffness: 320, damping: 34 }}
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              padding: '12px 22px calc(28px + var(--sy-safe-bottom))',
              borderRadius: '34px 34px 0 0',
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
              background: 'rgba(14,14,14,0.72)',
              borderTop: '1px solid rgba(255,255,255,0.1)',
              backdropFilter: 'blur(30px) saturate(150%)',
              WebkitBackdropFilter: 'blur(30px) saturate(150%)',
            }}
          >
            <div
              aria-hidden="true"
              style={{
                alignSelf: 'center',
                width: 38,
                height: 4,
                borderRadius: 2,
                background: 'rgba(255,255,255,0.25)',
              }}
            />
            {phase === 'analysing' ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 10,
                    fontSize: 14,
                    color: 'rgba(255,255,255,0.8)',
                  }}
                >
                  <Icon
                    name="sparkle"
                    size={16}
                    style={{ color: '#FFD98A', animation: 'sy-pulse 1s infinite' }}
                  />
                  {next ? `Weighing the ${next.toLowerCase()}…` : 'Reading your plate…'}
                </div>
                {tot && items.length ? (
                  <div style={{ display: 'flex', alignItems: 'baseline', gap: 8, height: 48 }}>
                    <span className="sy-dot" style={{ fontSize: 48, lineHeight: 1 }}>
                      {Math.round(tot.kcal).toLocaleString('en-IN')}
                    </span>
                    <span style={{ fontSize: 15, color: 'var(--sy-ink-mid)' }}>kcal so far</span>
                  </div>
                ) : (
                  <Skeleton height={48} width="55%" radius={12} />
                )}
                <div style={{ display: 'flex', gap: 8 }}>
                  <Skeleton height={32} width={100} radius={16} />
                  <Skeleton height={32} width={100} radius={16} />
                  <Skeleton height={32} width={80} radius={16} />
                </div>
                <Skeleton height={56} radius={28} />
              </>
            ) : null}
            {phase === 'result' && result && tot ? (
              <>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'flex-end',
                  }}
                >
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 13, color: 'var(--sy-ink-mid)' }}>
                      {items.length} {items.length === 1 ? 'item' : 'items'} · {result.title}
                    </div>
                    <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
                      <span className="sy-dot" style={{ fontSize: 54, lineHeight: 0.9 }}>
                        {Math.round(tot.kcal).toLocaleString('en-IN')}
                      </span>
                      <span style={{ fontSize: 15, color: 'var(--sy-ink-mid)' }}>kcal</span>
                    </div>
                  </div>
                  <div
                    className="sy-mono"
                    style={{
                      fontSize: 11,
                      color: 'var(--sy-ink-soft)',
                      display: 'flex',
                      alignItems: 'center',
                      gap: 6,
                    }}
                  >
                    <Icon name="stopwatch" size={13} />
                    {(result.ms / 1000).toFixed(1)} s
                  </div>
                </div>
                <div className="hide-scroll" style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
                  {[
                    ['Protein', tot.protein, '#9FC46E'],
                    ['Carbs', tot.carbs, '#FFD98A'],
                    ['Fat', tot.fat, '#F2703A'],
                  ].map(([n, v, c]) => (
                    <div
                      key={n as string}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 7,
                        height: 32,
                        padding: '0 12px',
                        borderRadius: 16,
                        background: 'rgba(255,255,255,0.06)',
                        border: '1px solid rgba(255,255,255,0.08)',
                        fontSize: 13,
                        whiteSpace: 'nowrap',
                      }}
                    >
                      <Dot color={c as string} />
                      <span style={{ color: 'var(--sy-ink-soft)' }}>{n}</span>
                      <span>{Math.round(v as number)} g</span>
                    </div>
                  ))}
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    if (words.trim()) void analyse(still, words.trim(), sample)
                  }}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    height: 52,
                    padding: '0 4px 0 16px',
                    borderRadius: 'var(--sq-20)',
                    background: 'rgba(255,255,255,0.05)',
                    border: '1px solid rgba(255,255,255,0.12)',
                  }}
                >
                  <label htmlFor="scan-words" className="sy-sr-only">
                    Say what the photo cannot show
                  </label>
                  <input
                    id="scan-words"
                    value={words}
                    onChange={(e) => setWords(e.target.value)}
                    placeholder={dictate.on ? 'Listening…' : 'Anything hidden? “1 tbsp ghee”'}
                    enterKeyHint="send"
                    autoComplete="off"
                    style={{
                      flexGrow: 1,
                      minWidth: 0,
                      height: 44,
                      border: 0,
                      outline: 'none',
                      background: 'transparent',
                      font: 'inherit',
                      fontSize: 14.5,
                      color: '#FFFFFF',
                    }}
                  />
                  {words.trim() && !dictate.on ? (
                    <button
                      type="submit"
                      aria-label="Read the plate again with this"
                      style={{
                        width: 44,
                        height: 44,
                        borderRadius: 22,
                        border: 0,
                        display: 'grid',
                        placeItems: 'center',
                        background: '#FFFFFF',
                        color: '#0A0A0A',
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      <Icon name="arrowUp" size={18} />
                    </button>
                  ) : (
                    <IconButton
                      icon={dictate.on ? 'stop' : 'mic'}
                      label={dictate.on ? 'Stop listening' : 'Speak'}
                      variant="plain"
                      onClick={() => void dictate.toggle()}
                    />
                  )}
                </form>
                <PillButton height={56} icon="chevronRight" iconAfter block onClick={review}>
                  Review &amp; log
                </PillButton>
              </>
            ) : null}
            {phase === 'error' ? (
              <>
                <div style={{ fontSize: 20, fontWeight: 400, letterSpacing: '-0.02em' }}>
                  Could not read this plate
                </div>
                <p
                  style={{
                    margin: 0,
                    fontSize: 14,
                    lineHeight: 1.5,
                    color: 'var(--sy-ink-mid)',
                  }}
                >
                  {error}
                </p>
                <div style={{ display: 'flex', gap: 10 }}>
                  <PillButton
                    variant="glass"
                    height={54}
                    onClick={() => {
                      setStill(null)
                      setResult(null)
                      setWords('')
                      void start()
                    }}
                  >
                    Retake
                  </PillButton>
                  <PillButton
                    height={54}
                    block
                    icon="pencil"
                    href={`/meal/add/?slot=${slot}&d=${date}`}
                  >
                    Add manually
                  </PillButton>
                </div>
                {ready === false ? (
                  <PillButton variant="ghost" height={44} href="/settings/ai/">
                    Connect ChatGPT or Gemini
                  </PillButton>
                ) : null}
              </>
            ) : null}
          </motion.section>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
