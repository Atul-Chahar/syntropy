'use client'

import {
  BottomSheet,
  Callout,
  GlassCard,
  Icon,
  IconButton,
  PillButton,
  Screen,
  TextField,
} from '@syntropy/ui'
import { useRouter, useSearchParams } from 'next/navigation'
import { useEffect, useRef, useState } from 'react'
import { ModalHeader } from '@/components/BottomBar'
import { Bars } from '@/components/Chart'
import { RunChart } from '@/components/DataChart'
import { addDays, parseIso, relDay, shortDate, today } from '@/lib/dates'
import {
  addFix,
  clock,
  km,
  kmSince,
  pace,
  pauseRun,
  readTime,
  runKcal,
  runOutlook,
  runSec,
  simplify,
} from '@/lib/run'
import { useToday } from '@/lib/summary'
import { useNow } from '@/lib/useNow'
import { type GpsState, startGps, stayAwake, tracksLocked } from '@/platform/gps'
import { success, thud } from '@/platform/haptics'
import { toast, useRuns } from '@/stores'
import type { Fix, LiveRun, Run } from '@/stores/runs'

const TROUBLE: Record<Exclude<GpsState, 'ok'>, string> = {
  denied: 'Allow precise location for Syntropy in your phone’s settings to measure your run.',
  off: 'Turn on location on your phone, then start again.',
  unavailable: 'This phone gives no position right now. You can add the run by hand afterwards.',
}

/** The way that was run, drawn from the positions. No map, so nothing leaves the phone. */
function Route({ path, height = 170 }: { path: Fix[]; height?: number }) {
  if (path.length < 2) return null
  const cos = Math.cos((path[0][1] * Math.PI) / 180)
  const xs = path.map((p) => p[2] * cos)
  const ys = path.map((p) => -p[1])
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const W = 320
  const k = Math.min((W - 24) / (x1 - x0 || 1e-9), (height - 24) / (y1 - y0 || 1e-9))
  const pt = (i: number) => [
    W / 2 + (xs[i] - (x0 + x1) / 2) * k,
    height / 2 + (ys[i] - (y0 + y1) / 2) * k,
  ]
  const end = pt(path.length - 1)
  const from = pt(0)
  return (
    <svg
      viewBox={`0 0 ${W} ${height}`}
      role="img"
      aria-label="The shape of your route"
      style={{ width: '100%', display: 'block' }}
    >
      <polyline
        points={path
          .map((_, i) =>
            pt(i)
              .map((v) => v.toFixed(1))
              .join(','),
          )
          .join(' ')}
        fill="none"
        stroke="#FFD98A"
        strokeWidth="3.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={from[0]} cy={from[1]} r="5" fill="#0A0A0A" stroke="#FFFFFF" strokeWidth="2" />
      <circle cx={end[0]} cy={end[1]} r="6" fill="#FFFFFF" />
    </svg>
  )
}

const Fact = ({ label, value, unit }: { label: string; value: string; unit?: string }) => (
  <div style={{ display: 'flex', flexDirection: 'column', gap: 5, minWidth: 0 }}>
    <span style={{ fontSize: 12.5, color: 'var(--sy-ink-mid)' }}>{label}</span>
    <span style={{ display: 'flex', alignItems: 'baseline', gap: 4 }}>
      <span className="sy-dot" style={{ fontSize: 23, lineHeight: 1 }}>
        {value}
      </span>
      {unit ? <span style={{ fontSize: 12, color: 'var(--sy-ink-mid)' }}>{unit}</span> : null}
    </span>
  </div>
)

export function RunScreen() {
  const id = useSearchParams().get('id')
  const live = useRuns((r) => r.live)
  const run = useRuns((r) => r.runs).find((r) => r.id === id)
  if (live) return <Live live={live} />
  return run ? <Done run={run} /> : <Runs />
}

function Runs() {
  const router = useRouter()
  const runs = useRuns((r) => r.runs)
  const [hand, setHand] = useState(false)
  const week = kmSince(runs, addDays(today(), -6))
  const out = runOutlook(runs)
  const start = () => {
    thud()
    const now = Date.now()
    useRuns.getState().setLive({
      id: `run_${now.toString(36)}`,
      start: now,
      pausedAt: null,
      paused: 0,
      meters: 0,
      splits: [],
      path: [],
    })
  }
  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
        title="Runs"
      />
      <GlassCard
        tone="orange"
        as="section"
        aria-label="Start a run"
        padding="20px 18px 18px"
        style={{ display: 'flex', flexDirection: 'column', gap: 18 }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 8 }}>
            <span className="sy-dot" style={{ fontSize: 60, lineHeight: 0.95 }}>
              {week.toFixed(1)}
            </span>
            <span style={{ fontSize: 15, color: 'var(--sy-ink-mid)' }}>km in the last 7 days</span>
          </div>
          <span style={{ fontSize: 14, lineHeight: 1.45 }}>
            {out?.longestNextKm
              ? `Keep the next one under ${out.longestNextKm} km. That is a tenth more than your longest run this month, where injuries stay less likely.`
              : 'Start short and slow enough to talk. The app measures distance, pace and each kilometre.'}
          </span>
        </div>
        <PillButton
          icon="play"
          block
          onClick={start}
          style={{ background: '#FFFFFF', color: '#0A0A0A' }}
        >
          Start a run
        </PillButton>
      </GlassCard>
      <PillButton variant="glass" icon="plus" height={50} block onClick={() => setHand(true)}>
        Add a run by hand
      </PillButton>
      {out ? (
        <GlassCard
          as="section"
          aria-label="What you could run"
          radius={26}
          padding={16}
          style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
        >
          <span style={{ fontSize: 14.5 }}>What you could run now</span>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
            {out.times.map((t) => (
              <Fact key={t.label} label={t.label} value={clock(t.sec)} />
            ))}
          </div>
          <p style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45, color: 'var(--sy-ink-mid)' }}>
            {`Estimated from your ${km(out.from.meters, 1)} km on ${shortDate(out.from.d)}. `}
            {out.paceChange != null && Math.abs(out.paceChange) >= 2
              ? `You are getting ${Math.abs(Math.round(out.paceChange))} s per km ${out.paceChange < 0 ? 'faster' : 'slower'} each month.`
              : ''}
          </p>
        </GlassCard>
      ) : null}
      <RunChart />
      {runs.length ? (
        <GlassCard as="section" aria-label="Your runs" radius={26} padding="2px 16px">
          {[...runs]
            .reverse()
            .slice(0, 30)
            .map((r, i) => (
              <button
                key={r.id}
                type="button"
                onClick={() => router.push(`/run/?id=${r.id}`)}
                style={{
                  width: '100%',
                  minHeight: 62,
                  padding: 0,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: 10,
                  border: 0,
                  borderTop: i ? '1px solid rgba(255,255,255,0.07)' : 0,
                  background: 'transparent',
                  font: 'inherit',
                  color: '#FFFFFF',
                  textAlign: 'left',
                  cursor: 'pointer',
                }}
              >
                <span style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <span style={{ fontSize: 15.5 }}>{km(r.meters)} km</span>
                  <span style={{ fontSize: 12.5, color: 'var(--sy-ink-soft)' }}>
                    {relDay(r.d)}, {clock(r.sec)}, {pace(r.sec, r.meters)} per km
                  </span>
                </span>
                <Icon name="chevronRight" size={16} style={{ color: 'var(--sy-ink-dim)' }} />
              </button>
            ))}
        </GlassCard>
      ) : null}
      <ByHand open={hand} onClose={() => setHand(false)} />
    </Screen>
  )
}

function ByHand({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { body } = useToday()
  const [dist, setDist] = useState('')
  const [time, setTime] = useState('')
  const [date, setDate] = useState(today())
  const meters = Math.round(Number(dist.replace(',', '.')) * 1000)
  const sec = readTime(time)
  const ok = meters >= 100 && meters <= 200000 && !!sec && sec / (meters / 1000) > 120
  return (
    <BottomSheet open={open} onClose={onClose} title="Add a run">
      <form
        onSubmit={(e) => {
          e.preventDefault()
          if (!ok || !sec) return
          const start =
            date === today() ? Date.now() - sec * 1000 : parseIso(date).getTime() + 7.2e6
          useRuns.getState().add({
            id: `run_${Date.now().toString(36)}`,
            d: date,
            start,
            end: start + sec * 1000,
            sec,
            meters,
            kind: 'manual',
            splits: [],
            path: [],
            kcal: runKcal(body.weightKg, meters),
          })
          success()
          toast('Run added', { icon: 'check' })
          setDist('')
          setTime('')
          onClose()
        }}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <TextField
          label="Distance in km"
          inputMode="decimal"
          placeholder="5.2"
          value={dist}
          onChange={(e) => setDist(e.target.value)}
        />
        <TextField
          label="Time, like 32:10"
          placeholder="32:10"
          value={time}
          onChange={(e) => setTime(e.target.value)}
        />
        <TextField
          label="Day"
          type="date"
          max={today()}
          value={date}
          onChange={(e) => setDate(e.target.value || today())}
        />
        <PillButton type="submit" block disabled={!ok}>
          Add this run
        </PillButton>
      </form>
    </BottomSheet>
  )
}

function Live({ live }: { live: LiveRun }) {
  const router = useRouter()
  const now = useNow(1000)
  const { body } = useToday()
  const [trouble, setTrouble] = useState<GpsState>('ok')
  const [again, setAgain] = useState(0)
  const [ending, setEnding] = useState(false)
  const gps = useRef<{ stop: () => void; detach: () => void } | null>(null)
  const sec = runSec(live, now)

  // biome-ignore lint/correctness/useExhaustiveDependencies: started again on "Try again"
  useEffect(() => {
    let gone = false
    let awake: (() => void) | undefined
    const lost = (why: GpsState) => !gone && setTrouble(why)
    void startGps((fixes) => {
      const s = useRuns.getState()
      if (s.live) s.setLive(fixes.reduce(addFix, s.live))
    }, lost).then((g) => {
      if (gone) return g.detach()
      gps.current = g
      setTrouble(g.state)
    })
    const wake = () => {
      if (document.visibilityState === 'visible')
        void stayAwake().then((off) => {
          if (gone) off()
          else awake = off
        })
    }
    wake()
    document.addEventListener('visibilitychange', wake)
    return () => {
      gone = true
      awake?.()
      document.removeEventListener('visibilitychange', wake)
      // Looking at another screen does not end the run.
      gps.current?.detach()
    }
  }, [again])

  // A kilometre is worth a buzz.
  const kms = live.splits.length
  const had = useRef(kms)
  useEffect(() => {
    if (kms > had.current) success()
    had.current = kms
  }, [kms])

  const end = (keep: boolean) => {
    gps.current?.stop()
    const s = useRuns.getState()
    const r = s.live
    s.setLive(null)
    if (!r || !keep) return router.replace('/run/')
    const run = s.add({
      id: r.id,
      start: r.start,
      end: Date.now(),
      sec: runSec(r),
      meters: Math.round(r.meters),
      kind: 'gps',
      splits: r.splits,
      path: simplify(r.path),
      kcal: runKcal(body.weightKg, r.meters),
    })
    success()
    router.replace(`/run/?id=${run.id}`)
  }

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronDown" label="Leave the run going" href="/plan/" />}
        title={live.pausedAt ? 'Paused' : 'Running'}
      />
      <GlassCard
        tone="orange"
        as="section"
        aria-label="This run"
        padding="24px 18px 20px"
        style={{ display: 'flex', flexDirection: 'column', gap: 24 }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span className="sy-dot" style={{ fontSize: 88, lineHeight: 0.9 }}>
            {km(live.meters)}
          </span>
          <span style={{ fontSize: 18 }}>km</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
          <Fact label="Time" value={clock(sec)} />
          <Fact label="Pace per km" value={pace(sec, live.meters)} />
          <Fact label="Energy" value={String(runKcal(body.weightKg, live.meters))} unit="kcal" />
        </div>
      </GlassCard>
      {trouble !== 'ok' ? (
        <Callout tone="peach">
          {TROUBLE[trouble]}
          <PillButton
            variant="outline"
            height={44}
            onClick={() => {
              setTrouble('ok')
              setAgain(again + 1)
            }}
            style={{ marginTop: 10 }}
          >
            Try again
          </PillButton>
        </Callout>
      ) : !live.path.length ? (
        <p role="status" style={{ margin: 0, fontSize: 14, color: 'var(--sy-ink-mid)' }}>
          Finding your position. Open sky helps.
        </p>
      ) : tracksLocked() ? null : (
        <p style={{ margin: 0, fontSize: 13, color: 'var(--sy-ink-mid)' }}>
          Keep this screen open. Distance stops when the phone locks.
        </p>
      )}
      <div style={{ display: 'flex', gap: 10 }}>
        <PillButton
          block
          icon={live.pausedAt ? 'play' : 'pause'}
          onClick={() => {
            thud()
            useRuns.getState().setLive(pauseRun(live))
          }}
        >
          {live.pausedAt ? 'Go on' : 'Pause'}
        </PillButton>
        <PillButton variant="glass" icon="stop" onClick={() => setEnding(true)}>
          Finish
        </PillButton>
      </div>
      {live.path.length > 5 ? (
        <GlassCard radius={26} padding={12}>
          <Route path={live.path} />
        </GlassCard>
      ) : null}
      <Splits run={live} />
      <BottomSheet open={ending} onClose={() => setEnding(false)} title="Finish this run?">
        <div style={{ display: 'grid', gap: 8 }}>
          {live.meters >= 50 ? (
            <PillButton block icon="check" onClick={() => end(true)}>
              Save {km(live.meters)} km
            </PillButton>
          ) : (
            <p style={{ margin: 0, fontSize: 14, color: 'var(--sy-ink-mid)' }}>
              No distance was measured, so there is nothing to save. You can add the run by hand.
            </p>
          )}
          <PillButton variant="ghost" icon="trash" block onClick={() => end(false)}>
            Throw it away
          </PillButton>
        </div>
      </BottomSheet>
    </Screen>
  )
}

function Splits({ run }: { run: Pick<Run, 'splits'> }) {
  if (!run.splits.length) return null
  return (
    <GlassCard
      as="section"
      aria-label="Each kilometre"
      radius={26}
      padding={16}
      style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
    >
      <span style={{ fontSize: 14.5 }}>Each kilometre</span>
      <Bars
        color="#F0560F"
        label={`Minutes for each kilometre: ${run.splits.map((x) => clock(x)).join(', ')}`}
        data={run.splits.map((x, i) => ({ label: String(i + 1), value: x }))}
      />
      <span className="sy-mono" style={{ fontSize: 12, color: 'var(--sy-ink-mid)' }}>
        {run.splits.map((x) => clock(x)).join('  ')}
      </span>
    </GlassCard>
  )
}

function Done({ run }: { run: Run }) {
  const router = useRouter()
  return (
    <Screen>
      <ModalHeader
        left={
          <IconButton icon="chevronLeft" label="All runs" onClick={() => router.replace('/run/')} />
        }
        title={relDay(run.d).replace(/^./, (c) => c.toUpperCase())}
        right={
          <IconButton
            icon="trash"
            label="Delete this run"
            variant="plain"
            onClick={() => {
              useRuns.getState().remove(run.id)
              router.replace('/run/')
              toast('Run deleted', {
                action: { label: 'Undo', run: () => void useRuns.getState().add(run) },
              })
            }}
          />
        }
      />
      <GlassCard
        tone="orange"
        as="section"
        aria-label="This run"
        padding="22px 18px 18px"
        style={{ display: 'flex', flexDirection: 'column', gap: 22 }}
      >
        <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
          <span className="sy-dot" style={{ fontSize: 76, lineHeight: 0.9 }}>
            {km(run.meters)}
          </span>
          <span style={{ fontSize: 17 }}>km</span>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0,1fr))', gap: 8 }}>
          <Fact label="Time" value={clock(run.sec)} />
          <Fact label="Pace per km" value={pace(run.sec, run.meters)} />
          <Fact label="Energy" value={String(run.kcal)} unit="kcal" />
        </div>
      </GlassCard>
      {run.path.length > 1 ? (
        <GlassCard radius={26} padding={12}>
          <Route path={run.path} />
        </GlassCard>
      ) : null}
      <Splits run={run} />
    </Screen>
  )
}
