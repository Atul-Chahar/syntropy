import type { Transition } from 'motion/react'

/** Critically damped: the default for anything that moves by itself. */
export const settle: Transition = { type: 'spring', bounce: 0, duration: 0.38 }
/** Snappier, for small things under the finger. */
export const quick: Transition = { type: 'spring', bounce: 0, duration: 0.26 }
/** A little life, only after a flick or a win. */
export const lively: Transition = { type: 'spring', bounce: 0.28, duration: 0.5 }

/** Where a flick would come to rest (Apple's scroll deceleration). */
export const project = (velocity: number, rate = 0.998) => ((velocity / 1000) * rate) / (1 - rate)
