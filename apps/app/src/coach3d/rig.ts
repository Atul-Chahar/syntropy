import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Figure, V3 } from './figure'

/*
 * Poses are written the way a coach would describe them: where the hips are, how far the torso
 * leans, where the hands and feet go. Limbs then solve themselves (two-bone IK), so feet stay
 * planted and hands stay on the bar. Metres, Y up, the figure faces +Z and its left is +X.
 * Limb targets are written for the left side and mirrored for the right.
 */

/** Hand or foot placed at a point. `on: 'chest'` = rest-pose coordinates carried by the chest. */
export interface Reach {
  at: V3
  on?: 'world' | 'chest'
  /** Which way the elbow or knee points. */
  pole?: V3
}
/** Limb given by directions, for arcs such as curls and raises. */
export interface Aim {
  u: V3
  f: V3
  on?: 'world' | 'chest'
  pole?: V3
}
export type Limb = Reach | Aim
export interface Foot {
  /** Degrees: + lifts the heel. */
  heel?: number
  /** Degrees turned out. */
  out?: number
}

export interface Pose {
  /** Pelvis position; standing is [0, 0.9, 0]. */
  hip: V3
  /** Degrees: whole body turned to its left, tipped forward, rolled to its left. */
  yaw?: number
  lean?: number
  roll?: number
  /** Degrees through the spine: forward, to the left, twisted left. */
  bend?: number
  side?: number
  twist?: number
  /** Degrees added to the head: nod down, turn left, tilt left. */
  nod?: number
  turn?: number
  tilt?: number
  /** 0 keeps the head in line with the spine, 1 keeps it level. */
  level?: number
  /** Shoulders lifted, metres. */
  shrug?: number
  arms: Limb | [Limb, Limb]
  legs: Limb | [Limb, Limb]
  feet?: Foot | [Foot, Foot]
}

export const isAim = (l: Limb): l is Aim => 'u' in l

const D = Math.PI / 180
const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const HAND = 0.07

export type Solved = { p: Vector3[]; q: Quaternion[] }
export const emptySolved = (n = 16): Solved => ({
  p: Array.from({ length: n }, () => new Vector3()),
  q: Array.from({ length: n }, () => new Quaternion()),
})

const basis = (u: Vector3, h: Vector3) => {
  const w = new Vector3().crossVectors(u, h).normalize()
  const hh = new Vector3().crossVectors(w, u).normalize()
  return new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(u, hh, w))
}

const mx = (v: V3, s: 1 | -1): Vector3 => new Vector3(v[0] * s, v[1], v[2])

export class Rig {
  private j: Figure['joints']
  private limb: Record<
    string,
    { a: number; b: number; qa: Quaternion; qb: Quaternion; root: Vector3 }
  > = {}

  constructor(fig: Figure) {
    this.j = fig.joints
    for (const s of ['L', 'R'] as const) {
      this.limb[`arm${s}`] = this.rest(`shoulder${s}`, `elbow${s}`, `wrist${s}`, HAND)
      this.limb[`leg${s}`] = this.rest(`hip${s}`, `knee${s}`, `ankle${s}`, 0)
    }
  }

  private rest(
    a: keyof Figure['joints'],
    b: keyof Figure['joints'],
    c: keyof Figure['joints'],
    extra: number,
  ) {
    const u = this.j[b].clone().sub(this.j[a])
    const f = this.j[c].clone().sub(this.j[b])
    const h = new Vector3().crossVectors(u, f).normalize()
    const la = u.length()
    const lb = f.length() + extra
    return {
      a: la,
      b: lb,
      qa: basis(u.normalize(), h).invert(),
      qb: basis(f.normalize(), h).invert(),
      root: this.j[a],
    }
  }

  /** Where a rest-pose point ends up when the chest carries it. */
  onChest(out: Solved, v: Vector3) {
    return v.clone().sub(this.j.chest).applyQuaternion(out.q[2]).add(out.p[2])
  }

  /** Centre of a grip, for bars and dumbbells. */
  grip(out: Solved, s: 'L' | 'R') {
    const i = s === 'L' ? 6 : 9
    const d = this.j[`hand${s}`].clone().sub(this.j[`wrist${s}`])
    return d.applyQuaternion(out.q[i]).add(out.p[i])
  }

  solve(pose: Pose, out: Solved): Solved {
    const J = this.j
    const { p, q } = out
    const rot = (ax: Vector3, deg = 0) => new Quaternion().setFromAxisAngle(ax, deg * D)
    p[0].set(...pose.hip)
    q[0]
      .copy(rot(Y, pose.yaw))
      .multiply(rot(X, pose.lean))
      .multiply(rot(Z, -(pose.roll ?? 0)))
    const step = () =>
      rot(Y, (pose.twist ?? 0) / 2)
        .multiply(rot(X, (pose.bend ?? 0) / 2))
        .multiply(rot(Z, -(pose.side ?? 0) / 2))
    p[1].copy(J.spine).sub(J.pelvis).applyQuaternion(q[0]).add(p[0])
    q[1].copy(q[0]).multiply(step())
    p[2].copy(J.chest).sub(J.spine).applyQuaternion(q[1]).add(p[1])
    q[2].copy(q[1]).multiply(step())
    // The head stays level by default, the way people look ahead while the torso tips.
    p[3].copy(J.neck).sub(J.chest).applyQuaternion(q[2]).add(p[2])
    const pitch = (pose.lean ?? 0) + (pose.bend ?? 0)
    const lvl = pose.level ?? 0.62
    q[3]
      .copy(q[2])
      .multiply(rot(Y, pose.turn))
      .multiply(rot(X, (pose.nod ?? 0) - pitch * lvl))
      .multiply(rot(Z, -(pose.tilt ?? 0) + (pose.side ?? 0) * 0.5))

    const arms = Array.isArray(pose.arms) ? pose.arms : [pose.arms, pose.arms]
    const legs = Array.isArray(pose.legs) ? pose.legs : [pose.legs, pose.legs]
    const feet = Array.isArray(pose.feet) ? pose.feet : [pose.feet ?? {}, pose.feet ?? {}]
    ;(['L', 'R'] as const).forEach((s, i) => {
      const sg = s === 'L' ? 1 : -1
      // Arm. The shoulder rises a little as the arm goes up, like a real shoulder blade.
      const A = this.limb[`arm${s}`]
      const sh = this.onChest(out, A.root)
      const up = new Vector3(0, 1, 0).applyQuaternion(q[2])
      const spec = arms[i]
      const wantDir = this.aimOf(out, spec, sg, sh)
      const lift = Math.max(0, wantDir.dot(up))
      sh.addScaledVector(up, lift * 0.05 + (pose.shrug ?? 0))
      this.limbTo(out, A, spec, sg, sh, s === 'L' ? 4 : 7, new Vector3(0.25 * sg, -0.35, -1), true)
      const hb = s === 'L' ? 6 : 9
      const fore = s === 'L' ? 5 : 8
      p[hb].copy(J[`wrist${s}`]).sub(J[`elbow${s}`]).applyQuaternion(q[fore]).add(p[fore])
      q[hb].copy(q[fore])
      // Leg.
      const L = this.limb[`leg${s}`]
      const hp = L.root.clone().sub(J.pelvis).applyQuaternion(q[0]).add(p[0])
      const ti = s === 'L' ? 10 : 13
      this.limbTo(out, L, legs[i], sg, hp, ti, new Vector3(0.18 * sg, 0, 1), false)
      const fi = ti + 2
      const ft = feet[i]
      p[fi]
        .copy(J[`ankle${s}`])
        .sub(J[`knee${s}`])
        .applyQuaternion(q[ti + 1])
        .add(p[ti + 1])
      q[fi].copy(rot(Y, (pose.yaw ?? 0) + (ft.out ?? 10) * sg)).multiply(rot(X, ft.heel ?? 0))
    })
    return out
  }

  private aimOf(out: Solved, spec: Limb, sg: 1 | -1, from: Vector3) {
    if (isAim(spec)) {
      const d = mx(spec.u, sg).normalize()
      return spec.on === 'world' ? d : d.applyQuaternion(out.q[2])
    }
    const t = mx(spec.at, sg)
    return (spec.on === 'chest' ? this.onChest(out, t) : t).sub(from).normalize()
  }

  private limbTo(
    out: Solved,
    L: { a: number; b: number; qa: Quaternion; qb: Quaternion },
    spec: Limb,
    sg: 1 | -1,
    root: Vector3,
    i: number,
    defPole: Vector3,
    arm: boolean,
  ) {
    const { p, q } = out
    const frame = arm ? q[2] : q[0]
    const local = spec.on === 'chest' || (isAim(spec) && spec.on !== 'world')
    const pole = spec.pole ? mx(spec.pole, sg) : defPole.clone()
    if (!spec.pole || local) pole.applyQuaternion(frame)
    let u: Vector3
    let f: Vector3
    let h: Vector3
    if (isAim(spec)) {
      u = mx(spec.u, sg).normalize()
      f = mx(spec.f, sg).normalize()
      if (local) {
        u.applyQuaternion(frame)
        f.applyQuaternion(frame)
      }
      h = new Vector3().crossVectors(u, f)
      const alt = new Vector3().crossVectors(pole, u).normalize()
      const s = Math.min(1, h.length() / 0.3)
      if (h.lengthSq() > 1e-8) h.normalize()
      h.multiplyScalar(s)
        .addScaledVector(alt, 1 - s)
        .normalize()
    } else {
      const t = mx(spec.at, sg)
      if (spec.on === 'chest') t.copy(this.onChest(out, t))
      const d = t.sub(root)
      const max = (L.a + L.b) * 0.998
      const dist = Math.min(max, Math.max(Math.abs(L.a - L.b) + 0.02, d.length()))
      d.normalize()
      h = new Vector3().crossVectors(pole, d).normalize()
      const side = new Vector3().crossVectors(d, h).normalize()
      const ca = (L.a * L.a + dist * dist - L.b * L.b) / (2 * L.a * dist)
      const x = L.a * ca
      const y = L.a * Math.sqrt(Math.max(0, 1 - ca * ca))
      const mid = d.clone().multiplyScalar(x).addScaledVector(side, y)
      u = mid.clone().normalize()
      f = d.clone().multiplyScalar(dist).sub(mid).normalize()
    }
    p[i].copy(root)
    q[i].copy(basis(u, h)).multiply(L.qa)
    p[i + 1].copy(root).addScaledVector(u, L.a)
    q[i + 1].copy(basis(f, h)).multiply(L.qb)
  }
}

/* ------------------------------------------------------------ mixing poses */
const lerp = (a: number, b: number, t: number) => a + (b - a) * t
const lerp3 = (a: V3, b: V3, t: number): V3 => [
  lerp(a[0], b[0], t),
  lerp(a[1], b[1], t),
  lerp(a[2], b[2], t),
]
const slerp3 = (a: V3, b: V3, t: number): V3 => {
  const va = new Vector3(...a).normalize()
  const vb = new Vector3(...b).normalize()
  const w = Math.acos(Math.min(1, Math.max(-1, va.dot(vb))))
  if (w < 1e-3) return a
  const s = Math.sin(w)
  va.multiplyScalar(Math.sin((1 - t) * w) / s).addScaledVector(vb, Math.sin(t * w) / s)
  return [va.x, va.y, va.z]
}
const DEF_POLE: V3 = [0.25, -0.35, -1]
const mixLimb = (a: Limb, b: Limb, t: number): Limb => {
  const pole = a.pole || b.pole ? lerp3(a.pole ?? DEF_POLE, b.pole ?? DEF_POLE, t) : undefined
  if (isAim(a) && isAim(b))
    return { u: slerp3(a.u, b.u, t), f: slerp3(a.f, b.f, t), on: a.on, pole }
  if (!isAim(a) && !isAim(b)) return { at: lerp3(a.at, b.at, t), on: a.on, pole }
  return t < 0.5 ? a : b
}
const pair = <T>(x: T | [T, T]): [T, T] => (Array.isArray(x) ? (x as [T, T]) : [x, x])

/** Blend two authored poses of the same movement. */
export function mix(a: Pose, b: Pose, t: number): Pose {
  const n = (k: keyof Pose, d = 0) => lerp((a[k] as number) ?? d, (b[k] as number) ?? d, t)
  const [aL, aR] = pair(a.arms)
  const [bL, bR] = pair(b.arms)
  const [cL, cR] = pair(a.legs)
  const [dL, dR] = pair(b.legs)
  const [fL, fR] = pair(a.feet ?? {})
  const [gL, gR] = pair(b.feet ?? {})
  const foot = (x: Foot, y: Foot): Foot => ({
    heel: lerp(x.heel ?? 0, y.heel ?? 0, t),
    out: lerp(x.out ?? 10, y.out ?? 10, t),
  })
  return {
    hip: lerp3(a.hip, b.hip, t),
    yaw: n('yaw'),
    lean: n('lean'),
    roll: n('roll'),
    bend: n('bend'),
    side: n('side'),
    twist: n('twist'),
    nod: n('nod'),
    turn: n('turn'),
    tilt: n('tilt'),
    level: n('level', 0.62),
    shrug: n('shrug'),
    arms: [mixLimb(aL, bL, t), mixLimb(aR, bR, t)],
    legs: [mixLimb(cL, dL, t), mixLimb(cR, dR, t)],
    feet: [foot(fL, gL), foot(fR, gR)],
  }
}

/** Blend two solved bodies, for moving from one movement to the next. */
export function mixSolved(a: Solved, b: Solved, t: number, out: Solved) {
  for (let i = 0; i < out.p.length; i++) {
    out.p[i].lerpVectors(a.p[i], b.p[i], t)
    out.q[i].slerpQuaternions(a.q[i], b.q[i], t)
  }
  return out
}
