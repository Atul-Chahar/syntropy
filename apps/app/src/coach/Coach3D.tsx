'use client'

import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, useState } from 'react'
import type { MoveId } from '@/coach3d/moves'
import type { CoachStage } from '@/coach3d/stage'
import { useTheme } from '@/lib/theme'
import s from './Coach3D.module.css'
import { CoachFace } from './CoachFace'

/*
 * There is one coach, so there is one canvas: it moves from screen to screen instead of being
 * built again, which keeps it instant and inside the WebView's limit on WebGL contexts.
 */
type Host = { el: HTMLElement; apply: (stage: CoachStage) => void }

let stage: CoachStage | null = null
let canvas: HTMLCanvasElement | null = null
let making: Promise<CoachStage | null> | null = null
const hosts: Host[] = []

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

async function make(): Promise<CoachStage | null> {
  try {
    const [{ CoachStage: Stage }, { loadFigure }] = await Promise.all([
      import('@/coach3d/stage'),
      import('@/coach3d/figure'),
    ])
    const fig = await loadFigure(`${base}/figure.bin`)
    canvas = document.createElement('canvas')
    canvas.setAttribute('aria-hidden', 'true')
    stage = new Stage(canvas, fig, {
      still: matchMedia('(prefers-reduced-motion: reduce)').matches,
    })
    return stage
  } catch {
    // No WebGL: every screen falls back to the drawn face.
    return null
  }
}

/** Load the coach ahead of the first screen that needs it. */
export const warmCoach = () => {
  making ??= make()
  return making
}

function seat() {
  const h = hosts.at(-1)
  if (!stage || !canvas) return
  if (!h) {
    stage.setVisible(false)
    canvas.remove()
    return
  }
  if (canvas.parentElement !== h.el) h.el.prepend(canvas)
  stage.setVisible(true)
  stage.resize(h.el.clientWidth, h.el.clientHeight)
  h.apply(stage)
}

export interface Coach3DProps {
  move: MoveId
  /** 'live' is the coach in colour; 'form' is a plain body with the working muscles lit. */
  look?: 'live' | 'form'
  speed?: number
  paused?: boolean
  /** Muscles to light instead of the movement's own, 0..1 each. */
  muscles?: Record<string, number>
  view?: { yaw?: number; pitch?: number; y?: number; h?: number; z?: number; w?: number }
  /** Turn the coach by dragging sideways. */
  turn?: boolean
  onRep?: (n: number) => void
  label?: string
  className?: string
  /** Set when the coach stands on a screen that is always dark. */
  dark?: boolean
}

export function Coach3D({
  move,
  look = 'live',
  speed,
  paused,
  muscles,
  view,
  turn,
  onRep,
  label,
  className,
  dark: always,
}: Coach3DProps) {
  const el = useRef<HTMLDivElement>(null)
  const host = useRef<Host | null>(null)
  const [on, setOn] = useState(false)
  const [failed, setFailed] = useState(false)
  const dark = useTheme() === 'dark' || !!always
  const still = useReducedMotion()
  const viewKey = JSON.stringify(view ?? null)
  const muscleKey = JSON.stringify(muscles ?? null)
  const rep = useRef(onRep)
  rep.current = onRep

  // biome-ignore lint/correctness/useExhaustiveDependencies: view and muscles are compared by value
  useEffect(() => {
    const apply = (st: CoachStage) => {
      st.setLook(look, dark)
      st.onRep = (n) => rep.current?.(n)
      st.play(move, { speed, view: view ?? undefined })
      st.setMuscles(muscles ?? null)
      st.setPaused(!!paused)
    }
    if (host.current) host.current.apply = apply
    if (stage && host.current && hosts.at(-1) === host.current) apply(stage)
    else if (host.current == null && el.current) host.current = { el: el.current, apply }
  }, [move, look, dark, speed, paused, viewKey, muscleKey])

  useEffect(() => {
    let live = true
    const h = host.current
    if (!h) return
    hosts.push(h)
    if (stage) {
      seat()
      setOn(true)
    } else
      void warmCoach().then((st) => {
        if (!live) return
        if (!st) return setFailed(true)
        seat()
        setOn(true)
      })
    const size = new ResizeObserver(() => {
      if (stage && hosts.at(-1) === h) stage.resize(h.el.clientWidth, h.el.clientHeight)
    })
    size.observe(h.el)
    const seen = new IntersectionObserver(([e]) => {
      if (stage && hosts.at(-1) === h) stage.setVisible(e.isIntersecting)
    })
    seen.observe(h.el)
    const onHide = () => {
      if (stage && hosts.at(-1) === h) stage.setVisible(!document.hidden)
    }
    document.addEventListener('visibilitychange', onHide)
    return () => {
      live = false
      size.disconnect()
      seen.disconnect()
      document.removeEventListener('visibilitychange', onHide)
      hosts.splice(hosts.indexOf(h), 1)
      stage?.orbit(0)
      seat()
    }
  }, [])

  const drag = useRef<{ x: number; from: number } | null>(null)
  const spin = useRef(0)
  const fling = useRef(0)
  return (
    <div
      ref={el}
      className={`${s.host} ${className ?? ''}`}
      role={label ? 'img' : undefined}
      aria-label={label}
      onPointerDown={
        turn
          ? (e) => {
              cancelAnimationFrame(fling.current)
              drag.current = { x: e.clientX, from: spin.current }
              e.currentTarget.setPointerCapture(e.pointerId)
            }
          : undefined
      }
      onPointerMove={
        turn
          ? (e) => {
              if (!drag.current) return
              spin.current = drag.current.from - (e.clientX - drag.current.x) * 0.6
              stage?.orbit(spin.current)
            }
          : undefined
      }
      onPointerUp={turn ? () => (drag.current = null) : undefined}
      onPointerCancel={turn ? () => (drag.current = null) : undefined}
    >
      <span className={s.fade} data-on={on} style={still ? { transition: 'none' } : undefined} />
      {failed ? (
        <span className={s.still}>
          <CoachFace size={120} mood="happy" />
        </span>
      ) : null}
    </div>
  )
}
