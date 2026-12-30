import type { V3 } from './figure'
import { type Limb, mix, type Pose } from './rig'

/*
 * What the coach can do. Lifts are a start and an end position plus a tempo; walking, running
 * and the small everyday gestures are functions of time. Written from standard coaching cues and
 * checked side-on with scripts/coach-sheet.
 */

export type Prop =
  /** Barbell carried by both hands. */
  | { k: 'bar'; plates?: number; short?: boolean }
  /** Barbell resting on the chest at a rest-pose point. */
  | { k: 'barOn'; at: V3; plates?: number }
  | { k: 'dumbbells'; axis?: 'x' | 'z' | 'hand'; one?: boolean }
  | { k: 'kettlebell' }
  /** Flat or inclined pad: centre, size [w, h, d], degrees of tilt. */
  | { k: 'pad'; at: V3; size: V3; tilt?: number }
  /** Fixed bar across at a height. */
  | { k: 'rail'; at: V3; w?: number; posts?: boolean }
  | { k: 'rails'; y: number; x: number }
  /** Cable from a point to the hands, with a short handle. */
  | { k: 'cable'; from: V3; handle?: number }
  | { k: 'post'; at: V3; h: number }
  /** Pad that follows the ankles or shins (leg extension, curl). */
  | { k: 'roller'; at: 'shin' | 'calf' }
  | { k: 'sled'; y: number }

export interface Move {
  /** Seconds for one full rep or loop. */
  dur: number
  pose: (t: number) => Pose
  props?: Prop[]
  /** Muscles to light up when showing form. */
  muscles?: string[]
  /** Camera: degrees around, degrees up, centre height, framing height in metres. */
  view?: { yaw?: number; pitch?: number; y?: number; h?: number; z?: number; w?: number }
  /** Counts reps (one per loop). */
  rep?: boolean
  face?: 'open' | 'happy' | 'closed' | 'focus'
  /** Still frame that explains the movement best, 0..1. */
  still?: number
}

const TAU = Math.PI * 2
const sin = (t: number, f = 1, ph = 0) => Math.sin((t * f + ph) * TAU)
const ease = (x: number) => x * x * x * (x * (6 * x - 15) + 10)
const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x))

/** Lower, pause, lift, pause: seconds for each. Returns 0 at the start, 1 at the bottom. */
const tempo =
  (down: number, hold: number, up: number, rest: number) =>
  (t: number): number => {
    const s = t * (down + hold + up + rest)
    if (s < down) return ease(s / down)
    if (s < down + hold) return 1
    if (s < down + hold + up) return 1 - ease((s - down - hold) / up)
    return 0
  }

function lift(
  a: Pose,
  b: Pose,
  beat: [number, number, number, number],
  rest: Omit<Move, 'pose' | 'dur' | 'rep'> = {},
): Move {
  const f = tempo(...beat)
  return {
    dur: beat.reduce((x, y) => x + y, 0),
    pose: (t) => mix(a, b, f(t)),
    rep: true,
    still: (beat[0] + beat[1] / 2) / beat.reduce((x, y) => x + y, 0),
    ...rest,
  }
}

/* --------------------------------------------------------------- building blocks */
const HANG: Limb = { u: [0.16, -1, 0.02], f: [0.05, -1, 0.2] }
const stand = (x = 0.13, z = -0.01, out = 0): Limb => ({
  at: [x, 0.095, z],
  pole: [0.18 + out, 0, 1],
})
const STAND: Pose = { hip: [0, 0.893, 0], arms: HANG, legs: stand(), feet: { out: 12 } }

const lying = (y: number, z = 0): Pick<Pose, 'hip' | 'lean' | 'level'> => ({
  hip: [0, y, z],
  lean: -90,
  level: 0.08,
})

/* ------------------------------------------------------------------- everyday */
const idle: Move = {
  dur: 5.2,
  pose: (t) => {
    const b = sin(t)
    const sway = sin(t, 1, 0.2)
    return {
      ...STAND,
      hip: [0.006 * sway, 0.889 + 0.003 * b, 0],
      bend: 1.2 - 1.2 * b,
      side: 1.4 * sway,
      nod: 1.5 * b,
      turn: 4 * sin(t, 1, 0.4),
      shrug: 0.004 + 0.004 * b,
      arms: [
        { u: [0.24 + 0.015 * b, -1, 0.04], f: [0.02, -1, 0.3] },
        { u: [0.24 + 0.015 * b, -1, 0.02], f: [0.02, -1, 0.26] },
      ],
      legs: [stand(0.135), stand(0.135)],
    }
  },
}

/** Hands on hips, weight on one leg: how the coach waits for you. */
const ready: Move = {
  dur: 4.6,
  pose: (t) => {
    const b = sin(t)
    return {
      hip: [0.028, 0.884 + 0.003 * b, 0],
      roll: -3,
      side: 4,
      bend: -1 - 1.4 * b,
      yaw: -6,
      nod: 2 * b,
      tilt: 3,
      shrug: 0.004 * b,
      arms: { at: [0.165, 0.985, 0.045], on: 'chest', pole: [1, -0.1, -0.35] },
      legs: [stand(0.12, -0.02), stand(0.19, 0.05, 0.2)],
      feet: [{ out: 8 }, { out: 26 }],
    }
  },
}

const wave: Move = {
  dur: 2.2,
  face: 'happy',
  pose: (t) => {
    const w = sin(t, 2)
    return {
      ...STAND,
      hip: [-0.02, 0.888, 0],
      side: -4,
      tilt: -6,
      turn: 4,
      arms: [
        { u: [0.95, 0.22, 0.22], f: [0.16 + 0.42 * w, 1, 0.2], pole: [0.3, -1, -0.2] },
        { u: [0.24, -1, 0.02], f: [0.02, -1, 0.26] },
      ],
      legs: [stand(0.15), stand(0.12)],
    }
  },
}

const listen: Move = {
  dur: 3.6,
  pose: (t) => {
    const b = sin(t)
    return {
      ...STAND,
      hip: [0.02, 0.88, 0.02],
      lean: 7,
      side: 6,
      tilt: 9 + 1.5 * b,
      turn: -8,
      level: 0.4,
      arms: [
        { at: [0.205, 1.6, 0.04], on: 'chest', pole: [1, -0.5, -0.1] },
        { at: [0.175, 0.99, 0.05], on: 'chest', pole: [1, -0.1, -0.35] },
      ],
      legs: [stand(0.15), stand(0.13, -0.05)],
    }
  },
}

const think: Move = {
  dur: 4,
  pose: (t) => {
    const b = sin(t)
    return {
      ...STAND,
      hip: [0, 0.888, 0],
      side: -3,
      tilt: -8,
      nod: -7 + 2 * b,
      turn: 14,
      arms: [
        { at: [0.05, 1.475 + 0.006 * b, 0.19], on: 'chest', pole: [0.4, -1, 0.1] },
        { at: [-0.13, 1.17, 0.19], on: 'chest', pole: [0.8, -1, -0.2] },
      ],
      legs: [stand(0.14), stand(0.12)],
    }
  },
}

const talk: Move = {
  dur: 3.2,
  pose: (t) => {
    const a = sin(t)
    const b = sin(t, 2, 0.1)
    return {
      ...STAND,
      hip: [0, 0.888, 0],
      side: 2 * a,
      nod: 2 * b,
      tilt: 3 * a,
      arms: [
        { at: [0.25 + 0.03 * a, 1.16 + 0.05 * b, 0.27], on: 'chest', pole: [0.7, -1, -0.5] },
        { at: [0.25 - 0.03 * a, 1.14 - 0.04 * b, 0.25], on: 'chest', pole: [0.7, -1, -0.5] },
      ],
      legs: [stand(0.14), stand(0.13)],
    }
  },
}

const cheer: Move = {
  dur: 1.15,
  face: 'happy',
  pose: (t) => {
    // Crouch, jump, land.
    const s = clamp(t / 0.3)
    const air = clamp((t - 0.3) / 0.45)
    const y =
      t < 0.3
        ? -0.11 * Math.sin(s * Math.PI * 0.5)
        : t < 0.75
          ? 0.2 * Math.sin(air * Math.PI)
          : -0.07 * Math.sin(((t - 0.75) / 0.25) * Math.PI)
    const up = t < 0.3 ? 0.55 : 1
    const fly = Math.max(0, y)
    const tuck = 0.35 * fly
    return {
      ...STAND,
      hip: [0, 0.885 + y, 0],
      bend: t < 0.3 ? 8 * s : -5,
      nod: -8,
      arms: { u: [0.62, 0.75 * up, 0.12], f: [0.3, 1, 0.22], pole: [1, -0.4, -0.2] },
      legs: [
        { at: [0.15, 0.095 + fly + tuck * 0.3, -tuck], pole: [0.3, 0, 1] },
        { at: [0.15, 0.095 + fly + tuck * 0.9, -tuck * 1.6], pole: [0.3, 0, 1] },
      ],
      feet: { heel: 90 * fly * 1.6, out: 12 },
    }
  },
}

const flex: Move = {
  dur: 2.6,
  face: 'happy',
  pose: (t) => {
    const s = 0.5 + 0.5 * sin(t, 2)
    return {
      ...STAND,
      hip: [0, 0.885, 0],
      bend: -3,
      tilt: 5 * sin(t),
      arms: { u: [1, 0.16, 0.1], f: [-0.28 - 0.14 * s, 1, 0.16], pole: [0.2, -1, -0.3] },
      legs: stand(0.17),
      feet: { out: 20 },
    }
  },
}

/** Breathing between sets: hands on thighs, then settling. */
const breathe: Move = {
  dur: 2.8,
  pose: (t) => {
    const b = sin(t)
    return {
      hip: [0, 0.872, -0.02],
      lean: 5,
      bend: 5 - 4 * b,
      nod: 3 - 3 * b,
      shrug: 0.012 + 0.012 * b,
      arms: { at: [0.168, 0.975, 0.045], on: 'chest', pole: [1, -0.1, -0.4] },
      legs: stand(0.16),
      feet: { out: 16 },
    }
  },
}

const drink: Move = {
  dur: 3.4,
  face: 'closed',
  pose: (t) => {
    const g = sin(t, 2)
    return {
      ...STAND,
      hip: [0, 0.888, 0],
      bend: -4,
      nod: -13 + 2 * g,
      arms: [
        { at: [0.03, 1.575, 0.215], on: 'chest', pole: [1, -0.45, -0.1] },
        { at: [0.165, 0.985, 0.045], on: 'chest', pole: [1, -0.1, -0.35] },
      ],
      legs: [stand(0.13), stand(0.15)],
    }
  },
}

const sleep: Move = {
  dur: 5,
  face: 'closed',
  view: { yaw: 62, pitch: 14, y: 0.24, h: 0.9, z: 0.02, w: 2.15 },
  pose: (t) => ({
    ...lying(0.13),
    hip: [0, 0.125 + 0.003 * sin(t), 0.1],
    nod: 10,
    arms: { at: [0.06, 1.12, 0.15 + 0.006 * sin(t)], on: 'chest', pole: [1, 0, -0.2] },
    legs: { u: [0.14, 0, 1], f: [0.06, 0, 1], on: 'world' },
    feet: { heel: -62, out: 22 },
  }),
}

/* ------------------------------------------------------------ walking, running */
function gait(o: {
  dur: number
  stride: number
  knee: number
  lean: number
  bob: number
  hipY: number
  arm: 'run' | 'walk' | 'carry'
}): (t: number) => Pose {
  const leg = (ph: number): { l: Limb; heel: number } => {
    const p = (((ph % 1) + 1) % 1) as number
    const x = 0.085
    const S = o.stride
    const st = o.arm === 'run' ? 0.36 : 0.58
    if (p < st) {
      // Stance: the foot travels straight back under the body.
      const k = p / st
      const z = S * (0.42 - k * 0.98)
      const heel = k > 0.62 ? ((k - 0.62) / 0.38) * 42 : -14 * Math.max(0, 1 - k * 5)
      const y = 0.095 + (k > 0.62 ? ((k - 0.62) / 0.38) * 0.075 : 0)
      return { l: { at: [x, y, z], pole: [0.05, 0, 1] }, heel }
    }
    // Swing: heel lifts behind, knee drives through, foot reaches ahead.
    const k = (p - st) / (1 - st)
    const e = 0.5 - 0.5 * Math.cos(k * Math.PI)
    const z = S * (-0.56 + 0.98 * e)
    const y =
      0.17 * (1 - k) * (1 - k) +
      0.095 * (1 - (1 - k) * (1 - k)) +
      o.knee * Math.sin(k ** 0.8 * Math.PI)
    const heel =
      42 * (1 - k) ** 1.2 + 34 * Math.sin(k * Math.PI) * (o.arm === 'run' ? 1 : 0.35) - 12 * k
    return { l: { at: [x, y, z], pole: [0.05, 0.1, 1] }, heel }
  }
  return (t) => {
    const a = leg(t)
    const b = leg(t + 0.5)
    const sw = Math.cos(t * TAU)
    const arm = (s: number): Limb => {
      if (o.arm === 'carry')
        return { u: [0.12, -1, 0.02 + 0.04 * s], f: [0.03, -1, 0.04 + 0.05 * s], on: 'world' }
      if (o.arm === 'walk') return { u: [0.14, -1, 0.42 * s], f: [0.02, -1, 0.35 + 0.42 * s] }
      return {
        u: [0.24, -0.9, 0.78 * s - 0.24],
        f: [-0.2 - 0.12 * s, 0.32 + 0.42 * s, 0.9],
        pole: [0.3, -0.5, -1],
      }
    }
    return {
      hip: [0, o.hipY + o.bob * Math.cos((t * 2 + (o.arm === 'run' ? 0.3 : 0.05)) * TAU), 0],
      lean: o.lean,
      yaw: -5 * sw * (o.arm === 'carry' ? 0.3 : 1),
      twist: 12 * sw * (o.arm === 'carry' ? 0.25 : 1),
      turn: -6 * sw * (o.arm === 'carry' ? 0.25 : 1),
      level: 0.8,
      arms: [arm(-sw), arm(sw)],
      legs: [a.l, b.l],
      feet: [
        { heel: a.heel, out: 4 },
        { heel: b.heel, out: 4 },
      ],
    }
  }
}
const run: Move = {
  dur: 0.68,
  view: { yaw: 62, y: 0.9, h: 2.0 },
  muscles: ['quadriceps', 'hamstring', 'calves', 'gluteal'],
  pose: gait({ dur: 0.68, stride: 0.86, knee: 0.24, lean: 9, bob: 0.028, hipY: 0.865, arm: 'run' }),
}
const walk: Move = {
  dur: 1.1,
  view: { yaw: 55, y: 0.9, h: 2.0 },
  pose: gait({
    dur: 1.1,
    stride: 0.58,
    knee: 0.055,
    lean: 2,
    bob: 0.012,
    hipY: 0.872,
    arm: 'walk',
  }),
}

/* ----------------------------------------------------------------------- legs */
const squatStance: Limb = { at: [0.185, 0.095, -0.02], pole: [0.5, 0, 1] }
const SIDE = { yaw: 52, y: 0.92, h: 2.05, w: 1.75 }
const onBack: Limb = { at: [0.36, 1.385, -0.125], on: 'chest', pole: [0.25, -1, -0.45] }
const squat = lift(
  {
    hip: [0, 0.878, -0.01],
    lean: 5,
    level: 0.8,
    arms: onBack,
    legs: squatStance,
    feet: { out: 22 },
  },
  {
    hip: [0, 0.475, -0.185],
    lean: 42,
    bend: -5,
    level: 0.8,
    arms: onBack,
    legs: squatStance,
    feet: { out: 22 },
  },
  [1.7, 0.25, 1.1, 0.5],
  {
    props: [{ k: 'barOn', at: [0, 1.385, -0.135], plates: 2 }],
    muscles: ['quadriceps', 'gluteal', 'adductors'],
    view: SIDE,
  },
)
const goblet = lift(
  {
    hip: [0, 0.878, 0],
    lean: 3,
    level: 0.8,
    arms: { at: [0.05, 1.19, 0.21], on: 'chest', pole: [0.5, -1, 0] },
    legs: squatStance,
    feet: { out: 22 },
  },
  {
    hip: [0, 0.46, -0.15],
    lean: 27,
    bend: -3,
    level: 0.8,
    arms: { at: [0.05, 1.19, 0.21], on: 'chest', pole: [0.35, -1, 0.1] },
    legs: squatStance,
    feet: { out: 22 },
  },
  [1.6, 0.25, 1, 0.5],
  { props: [{ k: 'kettlebell' }], muscles: ['quadriceps', 'gluteal', 'adductors'], view: SIDE },
)
const airSquat = lift(
  {
    hip: [0, 0.885, 0],
    lean: 2,
    level: 0.8,
    arms: { u: [0.2, -1, 0.05], f: [0.05, -1, 0.2], on: 'world' },
    legs: squatStance,
    feet: { out: 22 },
  },
  {
    hip: [0, 0.47, -0.18],
    lean: 36,
    bend: -4,
    level: 0.8,
    arms: { u: [0.16, 0.02, 1], f: [0.02, 0.05, 1], on: 'world' },
    legs: squatStance,
    feet: { out: 22 },
  },
  [1.4, 0.2, 0.9, 0.4],
  { muscles: ['quadriceps', 'gluteal', 'adductors'], view: SIDE },
)
const hingeLeg: Limb = { at: [0.12, 0.095, -0.035], pole: [0.12, 0, 1] }
const DOWN: Limb = { u: [0.06, -1, 0], f: [0.02, -1, 0.02], on: 'world' }
const deadlift = lift(
  {
    hip: [0, 0.888, 0.01],
    lean: -1,
    level: 0.85,
    arms: { at: [0.215, 0.775, 0.125], pole: [0.4, 0, -1] },
    legs: hingeLeg,
  },
  {
    hip: [0, 0.615, -0.235],
    lean: 60,
    bend: 2,
    level: 0.55,
    arms: { at: [0.215, 0.232, 0.075], pole: [0.4, 0, -1] },
    legs: hingeLeg,
  },
  [1.4, 0.35, 1.2, 0.6],
  {
    props: [{ k: 'bar', plates: 2 }],
    muscles: ['gluteal', 'hamstring', 'lower-back', 'trapezius'],
    view: SIDE,
  },
)
const rdl = lift(
  {
    hip: [0, 0.888, 0.01],
    lean: -1,
    level: 0.8,
    arms: { at: [0.215, 0.775, 0.125], pole: [0.4, 0, -1] },
    legs: hingeLeg,
  },
  {
    hip: [0, 0.8, -0.245],
    lean: 72,
    bend: 1,
    level: 0.45,
    arms: { at: [0.215, 0.44, 0.05], pole: [0.4, 0, -1] },
    legs: hingeLeg,
  },
  [1.8, 0.2, 1.1, 0.5],
  { props: [{ k: 'bar', plates: 1 }], muscles: ['hamstring', 'gluteal', 'lower-back'], view: SIDE },
)
const lunge = lift(
  {
    hip: [0, 0.84, -0.02],
    lean: 3,
    level: 0.9,
    arms: DOWN,
    legs: [
      { at: [0.095, 0.095, 0.3], pole: [0.08, 0, 1] },
      { at: [0.095, 0.16, -0.42], pole: [0.05, 0, 1] },
    ],
    feet: [{ out: 4 }, { heel: 42, out: 2 }],
  },
  {
    hip: [0, 0.505, -0.03],
    lean: 7,
    level: 0.9,
    arms: DOWN,
    legs: [
      { at: [0.095, 0.095, 0.3], pole: [0.08, 0, 1] },
      { at: [0.095, 0.18, -0.42], pole: [0.05, -0.2, 1] },
    ],
    feet: [{ out: 4 }, { heel: 58, out: 2 }],
  },
  [1.4, 0.2, 1, 0.45],
  {
    props: [{ k: 'dumbbells', axis: 'z' }],
    muscles: ['quadriceps', 'gluteal'],
    view: { yaw: 62, y: 0.88, h: 2.05 },
  },
)
const legPress = lift(
  {
    hip: [0, 0.42, -0.42],
    lean: -48,
    level: 0.35,
    arms: { at: [0.27, 0.36, -0.3], pole: [0.6, 0, -1] },
    legs: { at: [0.15, 0.93, 0.13], pole: [0.25, 1, 0] },
    feet: { heel: -78, out: 10 },
  },
  {
    hip: [0, 0.42, -0.42],
    lean: -48,
    level: 0.35,
    arms: { at: [0.27, 0.36, -0.3], pole: [0.6, 0, -1] },
    legs: { at: [0.17, 0.74, -0.07], pole: [0.55, 1, -0.4] },
    feet: { heel: -70, out: 14 },
  },
  [1.6, 0.2, 1.1, 0.4],
  {
    props: [
      { k: 'pad', at: [0, 0.56, -0.76], size: [0.46, 0.09, 0.8], tilt: 42 },
      { k: 'pad', at: [0, 0.27, -0.38], size: [0.42, 0.08, 0.3], tilt: 8 },
      { k: 'sled', y: 0 },
    ],
    muscles: ['quadriceps', 'gluteal'],
    view: { yaw: 66, pitch: 9, y: 0.62, h: 1.5, z: -0.36, w: 2.0 },
  },
)
const SEAT: Limb = { at: [0.25, 0.5, -0.06], pole: [0.7, 0, -1] }
const legExt = lift(
  {
    hip: [0, 0.6, -0.12],
    lean: -8,
    level: 0.8,
    arms: SEAT,
    legs: { u: [0.16, -0.02, 1], f: [0.0, -1, -0.12], on: 'world' },
    feet: { heel: -8, out: 4 },
  },
  {
    hip: [0, 0.6, -0.12],
    lean: -8,
    level: 0.8,
    arms: SEAT,
    legs: { u: [0.16, 0.02, 1], f: [0.02, -0.02, 1], on: 'world' },
    feet: { heel: -78, out: 4 },
  },
  [1, 0.5, 1.5, 0.4],
  {
    props: [
      { k: 'pad', at: [0, 0.44, -0.02], size: [0.44, 0.09, 0.44] },
      { k: 'pad', at: [0, 0.82, -0.31], size: [0.42, 0.62, 0.08], tilt: -8 },
      { k: 'roller', at: 'shin' },
    ],
    muscles: ['quadriceps'],
    view: { yaw: 58, y: 0.75, h: 1.75 },
  },
)
const hamCurl = lift(
  {
    hip: [0, 0.6, -0.12],
    lean: -10,
    level: 0.8,
    arms: SEAT,
    legs: { u: [0.16, 0.03, 1], f: [0.02, -0.1, 1], on: 'world' },
    feet: { heel: -72, out: 4 },
  },
  {
    hip: [0, 0.6, -0.12],
    lean: -10,
    level: 0.8,
    arms: SEAT,
    legs: { u: [0.16, 0.03, 1], f: [0.0, -1, -0.42], on: 'world' },
    feet: { heel: 14, out: 4 },
  },
  [1, 0.4, 1.6, 0.3],
  {
    props: [
      { k: 'pad', at: [0, 0.44, -0.02], size: [0.44, 0.09, 0.44] },
      { k: 'pad', at: [0, 0.82, -0.32], size: [0.42, 0.62, 0.08], tilt: -10 },
      { k: 'roller', at: 'calf' },
    ],
    muscles: ['hamstring'],
    view: { yaw: 58, y: 0.75, h: 1.75 },
  },
)
const hipThrust = lift(
  {
    hip: [0, 0.27, 0.02],
    lean: -44,
    bend: 8,
    level: 0.55,
    arms: { at: [0.28, 0.45, 0.13], pole: [1, 0, -0.6] },
    legs: { at: [0.15, 0.095, 0.5], pole: [0.25, 1, 0.2] },
    feet: { out: 12 },
  },
  {
    hip: [0, 0.49, 0.045],
    lean: -88,
    level: 0.42,
    arms: { at: [0.28, 0.64, 0.08], pole: [1, 0, -0.6] },
    legs: { at: [0.15, 0.095, 0.5], pole: [0.25, 1, 0.2] },
    feet: { out: 12 },
  },
  [0.9, 0.7, 1.2, 0.3],
  {
    props: [
      { k: 'pad', at: [0, 0.32, -0.42], size: [1.0, 0.12, 0.34] },
      { k: 'bar', plates: 2 },
    ],
    muscles: ['gluteal', 'hamstring'],
    view: { yaw: 60, pitch: 9, y: 0.5, h: 1.45, z: -0.02, w: 2.0 },
  },
)
const calf = lift(
  { hip: [0, 0.885, 0], arms: DOWN, legs: stand(0.11, 0), feet: { out: 6 } },
  {
    hip: [0, 0.975, 0.035],
    arms: DOWN,
    legs: { at: [0.11, 0.185, 0.03], pole: [0.1, 0, 1] },
    feet: { heel: 46, out: 6 },
  },
  [0.8, 0.6, 1.2, 0.3],
  {
    props: [{ k: 'dumbbells', axis: 'z' }],
    muscles: ['calves'],
    view: { yaw: 58, y: 0.95, h: 2.1 },
  },
)

/* ----------------------------------------------------------------------- push */
const BENCH_Y = 0.56
const benchFeet = {
  legs: { at: [0.25, 0.095, 0.38] as V3, pole: [0.35, 1, 0.55] as V3 },
  feet: { out: 14 },
}
const BENCH: Prop = { k: 'pad', at: [0, 0.39, -0.36], size: [0.3, 0.1, 1.25] }
const LIE = { yaw: 58, pitch: 14, y: 0.6, h: 1.5, z: -0.24, w: 2.05 }
const bench = lift(
  { ...lying(BENCH_Y), arms: { at: [0.33, 1.16, -0.46], pole: [1, -0.3, 0.45] }, ...benchFeet },
  { ...lying(BENCH_Y), arms: { at: [0.35, 0.745, -0.33], pole: [1, -0.5, 0.5] }, ...benchFeet },
  [1.5, 0.25, 1, 0.5],
  { props: [BENCH, { k: 'bar', plates: 2 }], muscles: ['chest', 'triceps', 'deltoids'], view: LIE },
)
const dbBench = lift(
  { ...lying(BENCH_Y), arms: { at: [0.2, 1.14, -0.45], pole: [1, -0.3, 0.45] }, ...benchFeet },
  { ...lying(BENCH_Y), arms: { at: [0.4, 0.73, -0.36], pole: [1, -0.6, 0.4] }, ...benchFeet },
  [1.5, 0.25, 1, 0.5],
  {
    props: [BENCH, { k: 'dumbbells', axis: 'x' }],
    muscles: ['chest', 'triceps', 'deltoids'],
    view: LIE,
  },
)
const inc = { hip: [0, 0.545, -0.06] as V3, lean: -55, level: 0.25 }
const incline = lift(
  {
    ...inc,
    arms: { at: [0.22, 1.36, -0.24], pole: [1, -0.6, 0.2] },
    legs: { at: [0.24, 0.095, 0.4], pole: [0.35, 1, 0.55] },
    feet: { out: 14 },
  },
  {
    ...inc,
    arms: { at: [0.39, 0.97, -0.2], pole: [1, -0.9, 0.1] },
    legs: { at: [0.24, 0.095, 0.4], pole: [0.35, 1, 0.55] },
    feet: { out: 14 },
  },
  [1.5, 0.25, 1, 0.5],
  {
    props: [
      { k: 'pad', at: [0, 0.4, 0.02], size: [0.34, 0.1, 0.34] },
      { k: 'pad', at: [0, 0.66, -0.42], size: [0.34, 0.1, 0.86], tilt: 36 },
      { k: 'dumbbells', axis: 'x' },
    ],
    muscles: ['chest', 'deltoids', 'triceps'],
    view: { yaw: 54, pitch: 8, y: 0.78, h: 1.75, z: -0.16, w: 1.8 },
  },
)
const pushup = lift(
  {
    hip: [0, 0.5, -0.2],
    lean: 72,
    level: 0.45,
    arms: { at: [0.27, 0.06, 0.28], pole: [0.8, 0.2, -1] },
    legs: { at: [0.09, 0.155, -0.94], pole: [0, -1, 0.2] },
    feet: { heel: 82, out: 0 },
  },
  {
    hip: [0, 0.245, -0.2],
    lean: 86,
    level: 0.4,
    arms: { at: [0.27, 0.06, 0.28], pole: [0.9, 0.4, -1] },
    legs: { at: [0.09, 0.14, -0.95], pole: [0, -1, 0.2] },
    feet: { heel: 82, out: 0 },
  },
  [1.2, 0.2, 0.9, 0.35],
  {
    muscles: ['chest', 'triceps', 'deltoids', 'abs'],
    view: { yaw: 60, pitch: 11, y: 0.38, h: 1.2, z: -0.2, w: 2.15 },
  },
)
const press = lift(
  {
    hip: [0, 0.888, 0],
    level: 0.8,
    arms: { at: [0.27, 1.4, 0.13], pole: [0.5, -1, 0.1] },
    legs: stand(0.15),
    feet: { out: 14 },
  },
  {
    hip: [0, 0.888, 0.015],
    bend: -2,
    level: 0.8,
    arms: { at: [0.27, 1.98, 0.0], pole: [1, -0.3, 0.4] },
    legs: stand(0.15),
    feet: { out: 14 },
  },
  [1, 0.4, 1.4, 0.35],
  {
    props: [{ k: 'bar', plates: 1 }],
    muscles: ['deltoids', 'triceps', 'trapezius'],
    view: { yaw: 40, y: 1.1, h: 2.45, w: 1.6 },
  },
)
// The bar travels around the face, not through it.
const pressPath = press.pose
press.pose = (t) => {
  const p = pressPath(t)
  const arm = (Array.isArray(p.arms) ? p.arms[0] : p.arms) as { at: V3; pole?: V3 }
  const k = (arm.at[1] - 1.4) / 0.58
  const at: V3 = [
    arm.at[0],
    arm.at[1],
    arm.at[2] + 0.17 * Math.sin(Math.min(1, k * 1.25) * Math.PI) ** 0.8,
  ]
  return { ...p, nod: -6 * Math.sin(k * Math.PI), arms: { at, pole: arm.pole } }
}
const dbPress = lift(
  {
    hip: [0, 0.888, 0],
    level: 0.8,
    arms: { at: [0.34, 1.44, 0.05], pole: [0.6, -1, 0.1] },
    legs: stand(0.15),
    feet: { out: 14 },
  },
  {
    hip: [0, 0.888, 0.01],
    bend: -2,
    level: 0.8,
    arms: { at: [0.245, 1.96, 0.0], pole: [1, -0.3, 0.3] },
    legs: stand(0.15),
    feet: { out: 14 },
  },
  [1, 0.4, 1.4, 0.35],
  {
    props: [{ k: 'dumbbells', axis: 'x' }],
    muscles: ['deltoids', 'triceps', 'trapezius'],
    view: { yaw: 32, y: 1.1, h: 2.45 },
  },
)
const dip = lift(
  {
    hip: [0, 1.06, -0.05],
    lean: 12,
    level: 0.8,
    arms: { at: [0.28, 0.98, 0.0], pole: [0.25, 0.1, -1] },
    legs: { u: [0.05, -1, -0.1], f: [0.02, -0.5, -0.85], on: 'world' },
    feet: { heel: 50, out: 0 },
  },
  {
    hip: [0, 0.76, -0.1],
    lean: 24,
    level: 0.8,
    arms: { at: [0.28, 0.98, 0.0], pole: [0.25, 0.3, -1] },
    legs: { u: [0.05, -1, 0.05], f: [0.02, -0.4, -0.9], on: 'world' },
    feet: { heel: 60, out: 0 },
  },
  [1.3, 0.2, 1, 0.35],
  {
    props: [{ k: 'rails', y: 0.955, x: 0.28 }],
    muscles: ['chest', 'triceps', 'deltoids'],
    view: { yaw: 50, y: 1.0, h: 2.35 },
  },
)
const fly = lift(
  { ...lying(BENCH_Y), arms: { at: [0.12, 1.14, -0.44], pole: [1, 0, 0] }, ...benchFeet },
  { ...lying(BENCH_Y), arms: { at: [0.72, 0.72, -0.42], pole: [0.2, -1, 0.1] }, ...benchFeet },
  [1.7, 0.2, 1.2, 0.35],
  {
    props: [BENCH, { k: 'dumbbells', axis: 'z' }],
    muscles: ['chest', 'deltoids'],
    view: { ...LIE, yaw: 38 },
  },
)
const lateral = lift(
  {
    hip: [0, 0.888, 0],
    lean: 3,
    level: 0.9,
    arms: { u: [0.2, -1, 0.06], f: [0.12, -1, 0.16] },
    legs: stand(0.14),
    feet: { out: 12 },
  },
  {
    hip: [0, 0.888, 0],
    lean: 3,
    level: 0.9,
    arms: { u: [1, 0.0, 0.16], f: [1, -0.04, 0.34] },
    legs: stand(0.14),
    feet: { out: 12 },
  },
  [1, 0.3, 1.5, 0.3],
  {
    props: [{ k: 'dumbbells', axis: 'z' }],
    muscles: ['deltoids'],
    view: { yaw: 16, y: 0.95, h: 2.1, w: 1.75 },
  },
)
const pushdown = lift(
  {
    hip: [0, 0.885, -0.02],
    lean: 9,
    level: 0.8,
    arms: { u: [0.12, -1, 0.05], f: [-0.02, 0.35, 1] },
    legs: stand(0.13),
    feet: { out: 10 },
  },
  {
    hip: [0, 0.885, -0.02],
    lean: 9,
    level: 0.8,
    arms: { u: [0.12, -1, 0.0], f: [0.08, -1, 0.16] },
    legs: stand(0.13),
    feet: { out: 10 },
  },
  [0.9, 0.35, 1.3, 0.3],
  {
    props: [
      { k: 'cable', from: [0, 2.05, 0.46], handle: 0.4 },
      { k: 'post', at: [0, 0, 0.56], h: 2.1 },
    ],
    muscles: ['triceps'],
    view: { yaw: 56, y: 1.05, h: 2.35, z: 0.14 },
  },
)

/* ----------------------------------------------------------------------- pull */
const rowBase = {
  hip: [0, 0.8, -0.2] as V3,
  lean: 52,
  bend: 0,
  level: 0.6,
  legs: { at: [0.13, 0.095, -0.03] as V3, pole: [0.15, 0, 1] as V3 },
}
const row = lift(
  { ...rowBase, arms: { at: [0.23, 0.52, 0.16], pole: [0.5, 0.3, -1] } },
  { ...rowBase, arms: { at: [0.23, 0.86, 0.03], pole: [0.5, 0.8, -1] } },
  [0.9, 0.35, 1.4, 0.3],
  { props: [{ k: 'bar', plates: 1 }], muscles: ['upper-back', 'biceps', 'deltoids'], view: SIDE },
)
const oneRow = lift(
  {
    ...rowBase,
    hip: [0, 0.8, -0.18],
    lean: 60,
    arms: [
      { at: [0.22, 0.44, 0.2], pole: [0.3, 0.6, -1] },
      { at: [0.2, 0.56, 0.34], pole: [0.3, 0.2, -1] },
    ],
    legs: [
      { at: [0.15, 0.095, -0.2], pole: [0.1, 0, 1] },
      { at: [0.12, 0.095, 0.12], pole: [0.1, 0, 1] },
    ],
  },
  {
    ...rowBase,
    hip: [0, 0.8, -0.18],
    lean: 58,
    twist: 8,
    arms: [
      { at: [0.22, 0.86, -0.02], pole: [0.3, 0.9, -1] },
      { at: [0.2, 0.56, 0.34], pole: [0.3, 0.2, -1] },
    ],
    legs: [
      { at: [0.15, 0.095, -0.2], pole: [0.1, 0, 1] },
      { at: [0.12, 0.095, 0.12], pole: [0.1, 0, 1] },
    ],
  },
  [0.9, 0.35, 1.4, 0.3],
  {
    props: [
      { k: 'dumbbells', axis: 'z', one: true },
      { k: 'pad', at: [-0.12, 0.46, 0.5], size: [0.3, 0.09, 0.62] },
    ],
    muscles: ['upper-back', 'biceps', 'deltoids'],
    view: { ...SIDE, z: 0.1 },
  },
)
const seatedLegs = {
  legs: { at: [0.13, 0.2, 0.5] as V3, pole: [0.2, 1, 0.2] as V3 },
  feet: { heel: -32, out: 6 },
}
const cableRow = lift(
  {
    hip: [0, 0.4, -0.2],
    lean: 12,
    level: 0.85,
    arms: { at: [0.07, 0.74, 0.44], pole: [0.8, -0.3, -1] },
    ...seatedLegs,
  },
  {
    hip: [0, 0.4, -0.2],
    lean: -5,
    level: 0.85,
    arms: { at: [0.09, 0.72, 0.0], pole: [0.5, -0.4, -1] },
    ...seatedLegs,
  },
  [0.9, 0.4, 1.4, 0.3],
  {
    props: [
      { k: 'pad', at: [0, 0.24, -0.22], size: [0.38, 0.09, 0.44] },
      { k: 'cable', from: [0, 0.6, 0.95], handle: 0.16 },
      { k: 'post', at: [0, 0, 1.0], h: 1.2 },
    ],
    muscles: ['upper-back', 'biceps', 'trapezius'],
    view: { yaw: 58, y: 0.68, h: 1.6, z: 0.24, w: 1.9 },
  },
)
const kneesUp: Limb = { u: [0.1, -0.85, 0.32], f: [0.04, -0.62, -0.8], on: 'world' }
const pullup = lift(
  {
    hip: [0, 0.96, 0.02],
    lean: 0,
    level: 0.8,
    nod: -8,
    arms: { at: [0.34, 2.0, 0.06], pole: [0.6, -0.4, 0.3] },
    legs: kneesUp,
    feet: { heel: 48, out: 0 },
  },
  {
    hip: [0, 1.3, -0.06],
    lean: -10,
    level: 0.8,
    nod: -6,
    arms: { at: [0.34, 2.0, 0.06], pole: [0.8, -1, -0.25] },
    legs: kneesUp,
    feet: { heel: 48, out: 0 },
  },
  [1, 0.35, 1.6, 0.35],
  {
    props: [{ k: 'rail', at: [0, 2.0, 0.06], w: 1.25, posts: true }],
    muscles: ['upper-back', 'biceps', 'forearm'],
    view: { yaw: 34, y: 1.12, h: 2.55 },
  },
)
const pulldown = lift(
  {
    hip: [0, 0.56, -0.05],
    lean: -4,
    level: 0.85,
    nod: -6,
    arms: { at: [0.34, 1.6, 0.13], pole: [0.8, -0.4, 0.3] },
    legs: { at: [0.16, 0.095, 0.34], pole: [0.2, 0.5, 1] },
    feet: { out: 10 },
  },
  {
    hip: [0, 0.56, -0.05],
    lean: -14,
    level: 0.85,
    nod: -4,
    arms: { at: [0.34, 1.09, 0.1], pole: [0.8, -1, -0.35] },
    legs: { at: [0.16, 0.095, 0.34], pole: [0.2, 0.5, 1] },
    feet: { out: 10 },
  },
  [0.9, 0.35, 1.5, 0.3],
  {
    props: [
      { k: 'pad', at: [0, 0.4, -0.02], size: [0.42, 0.09, 0.36] },
      { k: 'cable', from: [0, 2.15, 0.16], handle: 0.92 },
      { k: 'post', at: [0, 0, 0.62], h: 2.15 },
    ],
    muscles: ['upper-back', 'biceps'],
    view: { yaw: 40, y: 1.0, h: 2.35 },
  },
)
const rearFly = lift(
  { ...rowBase, lean: 62, arms: { u: [0.1, -1, 0.05], f: [0.02, -1, 0.1], on: 'world' } },
  {
    ...rowBase,
    lean: 62,
    arms: { u: [1, 0.12, 0.05], f: [1, -0.06, 0.2], on: 'world', pole: [0, 1, 0] },
  },
  [1, 0.3, 1.4, 0.3],
  {
    props: [{ k: 'dumbbells', axis: 'z' }],
    muscles: ['deltoids', 'upper-back', 'trapezius'],
    view: { yaw: 34, y: 0.8, h: 1.95, w: 1.9 },
  },
)
const curl = lift(
  {
    hip: [0, 0.888, 0],
    level: 0.9,
    arms: { u: [0.1, -1, 0.02], f: [0.06, -1, 0.16] },
    legs: stand(0.14),
    feet: { out: 12 },
  },
  {
    hip: [0, 0.888, 0.005],
    bend: -1,
    level: 0.9,
    arms: { u: [0.1, -1, 0.1], f: [0.03, 0.92, 0.42] },
    legs: stand(0.14),
    feet: { out: 12 },
  },
  [1, 0.35, 1.5, 0.3],
  {
    props: [{ k: 'dumbbells', axis: 'x' }],
    muscles: ['biceps', 'forearm'],
    view: { yaw: 40, y: 0.95, h: 2.05 },
  },
)
const barCurl: Move = { ...curl, props: [{ k: 'bar', plates: 1, short: true }] }
const shrugM = lift(
  { hip: [0, 0.888, 0], level: 0.9, arms: DOWN, legs: stand(0.14), feet: { out: 12 } },
  {
    hip: [0, 0.888, 0],
    level: 0.9,
    shrug: 0.055,
    arms: DOWN,
    legs: stand(0.14),
    feet: { out: 12 },
  },
  [0.8, 0.4, 1.1, 0.3],
  {
    props: [{ k: 'dumbbells', axis: 'z' }],
    muscles: ['trapezius'],
    view: { yaw: 148, y: 0.95, h: 2.05 },
  },
)

/* ----------------------------------------------------------------------- core */
const crunch = lift(
  {
    ...lying(0.115, 0.02),
    nod: 4,
    arms: { at: [0.215, 1.6, -0.03], on: 'chest', pole: [1, 0.2, 0] },
    legs: { at: [0.13, 0.095, 0.42], pole: [0.2, 1, 0.1] },
    feet: { out: 8 },
  },
  {
    ...lying(0.115, 0.02),
    bend: 44,
    nod: 4,
    arms: { at: [0.215, 1.6, -0.03], on: 'chest', pole: [1, 0.2, 0] },
    legs: { at: [0.13, 0.095, 0.42], pole: [0.2, 1, 0.1] },
    feet: { out: 8 },
  },
  [0.9, 0.35, 1.2, 0.3],
  {
    muscles: ['abs', 'obliques'],
    view: { yaw: 62, pitch: 13, y: 0.32, h: 1.2, z: -0.16, w: 1.95 },
  },
)
const plank: Move = {
  dur: 4,
  muscles: ['abs', 'obliques', 'deltoids'],
  view: { yaw: 60, pitch: 11, y: 0.36, h: 1.2, z: -0.22, w: 2.15 },
  still: 0,
  face: 'focus',
  pose: (t) => ({
    hip: [0, 0.33 + 0.004 * sin(t), -0.22],
    lean: 84,
    level: 0.5,
    arms: { u: [0.02, -1, 0.0], f: [-0.12, 0.02, 1], on: 'world', pole: [0, 0, -1] },
    legs: { at: [0.09, 0.14, -0.95], pole: [0, -1, 0.2] },
    feet: { heel: 82, out: 0 },
  }),
}
const legRaise = lift(
  {
    ...lying(0.115, 0.1),
    arms: { u: [0.2, 0, 1], f: [0.05, -0.04, 1], on: 'world' },
    legs: { u: [0.05, 0.08, 1], f: [0.02, 0.06, 1], on: 'world' },
    feet: { heel: -52, out: 4 },
  },
  {
    ...lying(0.115, 0.1),
    bend: 5,
    arms: { u: [0.2, 0, 1], f: [0.05, -0.04, 1], on: 'world' },
    legs: { u: [0.05, 1, 0.16], f: [0.02, 1, 0.08], on: 'world' },
    feet: { heel: -130, out: 4 },
  },
  [1, 0.25, 1.6, 0.3],
  { muscles: ['abs'], view: { yaw: 62, pitch: 10, y: 0.46, h: 1.35, z: 0.06, w: 2.2 } },
)
const carry: Move = {
  dur: 1.15,
  props: [{ k: 'dumbbells', axis: 'z' }],
  muscles: ['forearm', 'trapezius', 'abs'],
  view: { yaw: 50, y: 0.92, h: 2.05 },
  pose: gait({
    dur: 1.15,
    stride: 0.46,
    knee: 0.04,
    lean: 2,
    bob: 0.01,
    hipY: 0.876,
    arm: 'carry',
  }),
}

export const MOVES = {
  idle,
  ready,
  wave,
  listen,
  think,
  talk,
  cheer,
  flex,
  breathe,
  drink,
  sleep,
  run,
  walk,
  squat,
  goblet,
  airSquat,
  deadlift,
  rdl,
  lunge,
  legPress,
  legExt,
  hamCurl,
  hipThrust,
  calf,
  bench,
  dbBench,
  incline,
  pushup,
  press,
  dbPress,
  dip,
  fly,
  lateral,
  pushdown,
  row,
  oneRow,
  cableRow,
  pullup,
  pulldown,
  rearFly,
  curl,
  barCurl,
  shrug: shrugM,
  crunch,
  plank,
  legRaise,
  carry,
} satisfies Record<string, Move>

export type MoveId = keyof typeof MOVES
export const moveOf = (id: MoveId): Move => MOVES[id]
