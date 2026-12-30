'use client'

import { quick } from '@syntropy/ui/kit'
import { AnimatePresence, motion } from 'motion/react'
import type { Plates } from '@/lib/session'
import s from './Workout.module.css'

/* Competition colours, so the picture matches what is on the rack. */
const LOOK: Record<number, [w: number, h: number, bg: string, fg: string]> = {
  25: [28, 1, '#dd3a35', '#fff'],
  20: [25, 1, '#1f6fe5', '#fff'],
  15: [22, 0.9, '#eaa400', '#0e1013'],
  10: [20, 0.76, '#15934f', '#fff'],
  5: [18, 0.6, '#e1e4e8', '#0e1013'],
  2.5: [16, 0.48, '#3a3f48', '#fff'],
  1.25: [15, 0.38, '#9aa0aa', '#0e1013'],
}

/** One end of the bar, loaded for the weight on screen. */
export function PlatesView({ plates, height = 124 }: { plates: Plates; height?: number }) {
  const { bar, side, rest } = plates
  const seen: Record<number, number> = {}
  const words = side.length
    ? `${side.join(' + ')} on each side${rest ? `, ${rest} kg short` : ''}`
    : `Just the ${bar} kg bar`
  return (
    <div className={s.plates}>
      <div className={s.bar} style={{ height }} role="img" aria-label={words}>
        <i className={s.shaft} />
        <i className={s.collar} />
        <i className={s.sleeve} />
        <div className={s.stack}>
          <AnimatePresence initial={false} mode="popLayout">
            {side.map((p) => {
              const n = seen[p] ?? 0
              seen[p] = n + 1
              const [w, h, bg, fg] = LOOK[p]
              return (
                <motion.span
                  key={`${p}-${n}`}
                  layout="position"
                  initial={{ opacity: 0, x: 60 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0, x: 60 }}
                  transition={quick}
                  style={{ width: w, height: height * h, background: bg, color: fg }}
                >
                  <b>{p}</b>
                </motion.span>
              )
            })}
          </AnimatePresence>
        </div>
      </div>
      <p>{words}</p>
    </div>
  )
}
