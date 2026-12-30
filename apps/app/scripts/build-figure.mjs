/*
 * Builds the coach: a smooth, soft-vinyl athlete, sculpted in code.
 *
 * The body is a signed distance field (tapered capsules blended together), meshed with surface
 * nets, then skinned to a small skeleton. Nothing here is third-party: the figure is ours and
 * ships under the repo's licence. Output: public/figure.bin (see `src/coach3d/figure.ts`).
 *
 *   node scripts/build-figure.mjs
 */
import { writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))

/* ------------------------------------------------------------------ vectors */
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s]
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a) => Math.hypot(a[0], a[1], a[2])
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v))
const mirror = (p) => [-p[0], p[1], p[2]]

/* ---------------------------------------------------------------- primitives */
/** Tapered capsule from a (radius r1) to b (radius r2). After Inigo Quilez, sdRoundCone. */
function roundCone(p, a, b, r1, r2) {
  const ba = sub(b, a)
  const l2 = dot(ba, ba)
  const rr = r1 - r2
  const a2 = l2 - rr * rr
  const il2 = 1 / l2
  const pa = sub(p, a)
  const y = dot(pa, ba)
  const z = y - l2
  const x = sub(mul(pa, l2), mul(ba, y))
  const x2 = dot(x, x)
  const y2 = y * y * l2
  const z2 = z * z * l2
  const k = Math.sign(rr) * rr * rr * x2
  if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2
  if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1
  return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1
}
function ellipsoid(p, c, r) {
  const q = sub(p, c)
  const k0 = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2])
  const k1 = Math.hypot(q[0] / r[0] ** 2, q[1] / r[1] ** 2, q[2] / r[2] ** 2)
  return k1 === 0 ? -Math.min(...r) : (k0 * (k0 - 1)) / k1
}
const smin = (a, b, k) => {
  const h = Math.max(k - Math.abs(a - b), 0) / k
  return Math.min(a, b) - h * h * k * 0.25
}

/* ------------------------------------------------------------- rest skeleton */
/* Metres, Y up, facing +Z; the figure's left is +X. An A-pose keeps arms clear of the body. */
export const J = {
  pelvis: [0, 0.9, 0],
  spine: [0, 1.04, 0],
  chest: [0, 1.2, 0],
  neck: [0, 1.42, -0.005],
  head: [0, 1.49, 0],
  shoulderL: [0.195, 1.345, -0.005],
  elbowL: [0.375, 1.135, -0.02],
  wristL: [0.53, 0.94, 0.02],
  handL: [0.572, 0.886, 0.034],
  hipL: [0.098, 0.865, 0],
  kneeL: [0.125, 0.475, 0.015],
  ankleL: [0.14, 0.095, -0.01],
  toeL: [0.15, 0.04, 0.15],
}
for (const k of Object.keys(J)) if (k.endsWith('L')) J[`${k.slice(0, -1)}R`] = mirror(J[k])

/* Bones, in the order the runtime expects. */
export const BONES = [
  'pelvis',
  'spine',
  'chest',
  'head',
  'upperArmL',
  'foreArmL',
  'handL',
  'upperArmR',
  'foreArmR',
  'handR',
  'thighL',
  'shinL',
  'footL',
  'thighR',
  'shinR',
  'footR',
]
const PARENT = [-1, 0, 1, 2, 2, 4, 5, 2, 7, 8, 0, 10, 11, 0, 13, 14]
const bi = Object.fromEntries(BONES.map((b, i) => [b, i]))

/* ------------------------------------------------------------------- body SDF */
const side = (s) => (p) => (s === 'L' ? p : mirror(p))
const armParts = (p) => ({
  upper: smin(
    roundCone(p, J.shoulderL, J.elbowL, 0.072, 0.05),
    // Deltoid cap and a hint of biceps.
    smin(
      ellipsoid(p, add(J.shoulderL, [0.022, 0.004, 0.004]), [0.078, 0.08, 0.076]),
      ellipsoid(p, add(mul(add(J.shoulderL, J.elbowL), 0.5), [0.006, 0.006, 0.016]), [
        0.056, 0.068, 0.056,
      ]),
      0.05,
    ),
    0.05,
  ),
  fore: smin(
    roundCone(p, J.elbowL, J.wristL, 0.05, 0.036),
    ellipsoid(p, add(mul(add(mul(J.elbowL, 2), J.wristL), 1 / 3), [0.004, 0, 0.004]), [
      0.052, 0.064, 0.05,
    ]),
    0.04,
  ),
  hand: smin(
    ellipsoid(p, J.handL, [0.05, 0.062, 0.056]),
    // Thumb.
    roundCone(p, add(J.handL, [-0.016, 0.026, 0.034]), add(J.handL, [-0.014, -0.014, 0.066]), 0.02, 0.017),
    0.022,
  ),
})
const legParts = (p) => ({
  thigh: smin(
    roundCone(p, J.hipL, J.kneeL, 0.108, 0.066),
    // Quad sweep.
    ellipsoid(p, [0.13, 0.69, 0.03], [0.08, 0.17, 0.08]),
    0.06,
  ),
  shin: smin(
    roundCone(p, J.kneeL, J.ankleL, 0.064, 0.042),
    // Calf.
    ellipsoid(p, [0.134, 0.345, -0.028], [0.058, 0.115, 0.056]),
    0.05,
  ),
  foot: ellipsoid(p, [0.143, 0.06, 0.03], [0.05, 0.05, 0.1]),
})
const torso = (p) => {
  const pelvis = smin(
    ellipsoid(p, [0, 0.9, -0.004], [0.152, 0.115, 0.112]),
    ellipsoid(p, [0.066, 0.872, -0.05], [0.088, 0.09, 0.08]),
    0.05,
  )
  const pelvis2 = smin(pelvis, ellipsoid(p, [-0.066, 0.872, -0.05], [0.088, 0.09, 0.08]), 0.05)
  const waist = ellipsoid(p, [0, 1.05, 0.002], [0.122, 0.14, 0.094])
  const ribs = ellipsoid(p, [0, 1.225, -0.004], [0.172, 0.165, 0.118])
  const lats = smin(
    ellipsoid(p, [0.105, 1.24, -0.03], [0.09, 0.135, 0.084]),
    ellipsoid(p, [-0.105, 1.24, -0.03], [0.09, 0.135, 0.084]),
    0.05,
  )
  const pecs = smin(
    ellipsoid(p, [0.077, 1.282, 0.062], [0.088, 0.064, 0.056]),
    ellipsoid(p, [-0.077, 1.282, 0.062], [0.088, 0.064, 0.056]),
    0.018,
  )
  const traps = smin(
    roundCone(p, [0, 1.42, -0.024], [0.15, 1.365, -0.014], 0.056, 0.05),
    roundCone(p, [0, 1.42, -0.024], [-0.15, 1.365, -0.014], 0.056, 0.05),
    0.04,
  )
  return {
    pelvis: pelvis2,
    spine: waist,
    chest: smin(smin(smin(ribs, lats, 0.05), pecs, 0.035), traps, 0.05),
  }
}
const headSdf = (p) =>
  smin(
    ellipsoid(p, [0, 1.655, 0.006], [0.168, 0.182, 0.17]),
    ellipsoid(p, [0, 1.6, 0.022], [0.142, 0.132, 0.144]),
    0.08,
  )
const neckSdf = (p) => roundCone(p, [0, 1.38, -0.012], [0, 1.53, 0], 0.066, 0.06)

function parts(p) {
  const t = torso(p)
  const L = side('L')(p)
  const R = side('R')(p)
  const aL = armParts(L)
  const aR = armParts(R)
  const lL = legParts(L)
  const lR = legParts(R)
  return [
    t.pelvis,
    t.spine,
    t.chest,
    Math.min(headSdf(p), neckSdf(p) + 0.01),
    aL.upper,
    aL.fore,
    aL.hand,
    aR.upper,
    aR.fore,
    aR.hand,
    lL.thigh,
    lL.shin,
    lL.foot,
    lR.thigh,
    lR.shin,
    lR.foot,
  ]
}
const arm = (a) => smin(smin(a.upper, a.fore, 0.035), a.hand, 0.022)
const leg = (l) => smin(smin(l.thigh, l.shin, 0.04), l.foot, 0.035)
function body(p) {
  const t = torso(p)
  let d = smin(smin(t.pelvis, t.spine, 0.09), t.chest, 0.09)
  d = smin(d, neckSdf(p), 0.05)
  d = smin(d, headSdf(p), 0.03)
  const L = p
  const R = mirror(p)
  d = smin(d, arm(armParts(L)), 0.045)
  d = smin(d, arm(armParts(R)), 0.045)
  const legs = Math.min(leg(legParts(L)), leg(legParts(R)))
  return smin(d, legs, 0.05)
}

/* ----------------------------------------------------------------- the outfit */
/** Shorts: a thin shell over hips and upper thighs, open at waist and hem. */
function shorts(p) {
  const t = torso(p)
  const lower = smin(
    smin(t.pelvis, t.spine, 0.09),
    smin(legParts(p).thigh, legParts(mirror(p)).thigh, 0.012),
    0.05,
  )
  const loose = 0.012 + clamp((0.86 - p[1]) * 0.05, 0, 0.012)
  return Math.max(lower - loose, p[1] - 0.985, 0.655 + Math.abs(p[0]) * 0.1 - p[1])
}
/** Headband. */
function band(p) {
  const y = p[1] - 1.722 + p[2] * 0.16
  return Math.max(headSdf(p) - 0.011, Math.abs(y) - 0.026)
}
/** Trainers: a rounded upper on a flat, slightly rockered sole. */
function shoe(pp) {
  const p = [Math.abs(pp[0]), pp[1], pp[2]]
  const upper = smin(
    roundCone(p, [0.142, 0.064, -0.035], [0.152, 0.05, 0.13], 0.062, 0.05),
    roundCone(p, [0.141, 0.06, -0.03], [0.14, 0.125, -0.022], 0.058, 0.052),
    0.05,
  )
  return Math.max(upper, 0.03 - p[1], p[1] - 0.142)
}
function sole(pp) {
  const p = [Math.abs(pp[0]), pp[1], pp[2]]
  const flat = [p[0], 0.05, p[2]]
  const plan = roundCone(flat, [0.142, 0.05, -0.036], [0.152, 0.05, 0.132], 0.068, 0.058)
  const y = p[1] - 0.019 - Math.max(0, p[2] - 0.1) * 0.12
  const q = [Math.max(plan + 0.012, 0), Math.max(Math.abs(y) - 0.007, 0)]
  return Math.hypot(q[0], q[1]) - 0.012
}

/* ---------------------------------------------------------------- surface nets */
function grad(f, p, e = 0.0015) {
  return [
    f([p[0] + e, p[1], p[2]]) - f([p[0] - e, p[1], p[2]]),
    f([p[0], p[1] + e, p[2]]) - f([p[0], p[1] - e, p[2]]),
    f([p[0], p[1], p[2] + e]) - f([p[0], p[1], p[2] - e]),
  ]
}
function mesh(f, lo, hi, h) {
  const n = [0, 1, 2].map((i) => Math.ceil((hi[i] - lo[i]) / h) + 1)
  const at = (i, j, k) => i + n[0] * (j + n[1] * k)
  const v = new Float32Array(n[0] * n[1] * n[2])
  for (let k = 0; k < n[2]; k++)
    for (let j = 0; j < n[1]; j++)
      for (let i = 0; i < n[0]; i++) v[at(i, j, k)] = f([lo[0] + i * h, lo[1] + j * h, lo[2] + k * h])
  const id = new Int32Array(v.length).fill(-1)
  const pos = []
  const nor = []
  const C = [0, 1, 2, 3, 4, 5, 6, 7].map((c) => [c & 1, (c >> 1) & 1, (c >> 2) & 1])
  const E = []
  for (let a = 0; a < 8; a++) for (const b of [1, 2, 4]) if (!(a & b)) E.push([a, a | b])
  for (let k = 0; k < n[2] - 1; k++)
    for (let j = 0; j < n[1] - 1; j++)
      for (let i = 0; i < n[0] - 1; i++) {
        const c = C.map(([x, y, z]) => v[at(i + x, j + y, k + z)])
        const neg = c.filter((x) => x < 0).length
        if (neg === 0 || neg === 8) continue
        let q = [0, 0, 0]
        let m = 0
        for (const [a, b] of E) {
          if (c[a] < 0 === c[b] < 0) continue
          const t = c[a] / (c[a] - c[b])
          q = add(q, [0, 1, 2].map((d) => C[a][d] + (C[b][d] - C[a][d]) * t))
          m++
        }
        q = mul(q, 1 / m)
        let p = [lo[0] + (i + q[0]) * h, lo[1] + (j + q[1]) * h, lo[2] + (k + q[2]) * h]
        // Pull the vertex onto the true surface.
        for (let s = 0; s < 3; s++) {
          const g = grad(f, p)
          const gl = len(g) || 1
          const d = clamp(f(p), -h * 0.5, h * 0.5)
          p = sub(p, mul(g, d / gl))
        }
        const g = grad(f, p, 0.004)
        const gl = len(g) || 1
        id[at(i, j, k)] = pos.length
        pos.push(p)
        nor.push(mul(g, 1 / gl))
      }
  const tri = []
  const quad = (a, b, c, d, flip) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return
    if (flip) tri.push([a, c, b], [a, d, c])
    else tri.push([a, b, c], [a, c, d])
  }
  for (let k = 1; k < n[2] - 1; k++)
    for (let j = 1; j < n[1] - 1; j++)
      for (let i = 1; i < n[0] - 1; i++) {
        const s = v[at(i, j, k)] < 0
        if (s !== v[at(i + 1, j, k)] < 0)
          quad(id[at(i, j - 1, k - 1)], id[at(i, j, k - 1)], id[at(i, j, k)], id[at(i, j - 1, k)], !s)
        if (s !== v[at(i, j + 1, k)] < 0)
          quad(id[at(i - 1, j, k - 1)], id[at(i - 1, j, k)], id[at(i, j, k)], id[at(i, j, k - 1)], !s)
        if (s !== v[at(i, j, k + 1)] < 0)
          quad(id[at(i - 1, j - 1, k)], id[at(i, j - 1, k)], id[at(i, j, k)], id[at(i - 1, j, k)], !s)
      }
  return { pos, nor, tri }
}

/* -------------------------------------------------------------------- skinning */
function weights(p) {
  const d = parts(p)
  let near = 0
  for (let i = 1; i < d.length; i++) if (d[i] < d[near]) near = i
  // Only a bone's direct relatives may share a vertex, so arms never drag the ribs around.
  const ok = new Set([near, PARENT[near], ...PARENT.flatMap((q, i) => (q === near ? [i] : []))])
  const w = d.map((x, i) => (ok.has(i) ? Math.exp(-(x - d[near]) / 0.02) : 0))
  // The spine bends as one smooth curve: blend pelvis, spine and chest by height instead.
  if (near <= 2) {
    const y = p[1]
    const s1 = clamp((y - 0.94) / 0.12, 0, 1)
    const s2 = clamp((y - 1.07) / 0.13, 0, 1)
    const sm = (x) => x * x * (3 - 2 * x)
    const share = w[0] + w[1] + w[2]
    w[0] = share * (1 - sm(s1))
    w[1] = share * sm(s1) * (1 - sm(s2))
    w[2] = share * sm(s2)
  }
  const top = w
    .map((x, i) => [x, i])
    .sort((a, b) => b[0] - a[0])
    .slice(0, 4)
  const sum = top.reduce((a, [x]) => a + x, 0)
  return top.map(([x, i]) => [i, x / sum])
}

/* Which muscle a point on the body belongs to, and how strongly (for highlights). */
const M = [
  'none',
  'chest',
  'abs',
  'obliques',
  'deltoids',
  'biceps',
  'triceps',
  'forearm',
  'trapezius',
  'upper-back',
  'lower-back',
  'gluteal',
  'quadriceps',
  'hamstring',
  'calves',
  'adductors',
]
const BLOBS = [
  ['chest', [0.077, 1.282, 0.1], [0.105, 0.075, 0.07]],
  ['abs', [0, 1.09, 0.1], [0.075, 0.15, 0.07]],
  ['obliques', [0.115, 1.06, 0.045], [0.05, 0.11, 0.075]],
  ['deltoids', [0.225, 1.355, 0], [0.085, 0.09, 0.1]],
  ['biceps', [0.29, 1.235, 0.045], [0.06, 0.1, 0.05]],
  ['triceps', [0.29, 1.235, -0.055], [0.06, 0.105, 0.05]],
  ['forearm', [0.445, 1.045, 0], [0.09, 0.115, 0.08]],
  ['trapezius', [0.05, 1.395, -0.06], [0.11, 0.075, 0.06]],
  ['upper-back', [0.09, 1.24, -0.115], [0.115, 0.13, 0.06]],
  ['lower-back', [0.03, 1.045, -0.1], [0.085, 0.085, 0.055]],
  ['gluteal', [0.075, 0.865, -0.12], [0.095, 0.09, 0.07]],
  ['quadriceps', [0.125, 0.69, 0.085], [0.09, 0.19, 0.08]],
  ['hamstring', [0.115, 0.68, -0.075], [0.085, 0.18, 0.07]],
  ['calves', [0.135, 0.34, -0.065], [0.07, 0.13, 0.065]],
  ['adductors', [0.045, 0.74, 0.02], [0.045, 0.11, 0.07]],
]
function muscle(pp) {
  const p = [Math.abs(pp[0]), pp[1], pp[2]]
  if (p[1] > 1.46) return [0, 0]
  let best = [0, 0]
  for (const [name, c, r] of BLOBS) {
    const q = sub(p, c)
    const d = Math.hypot(q[0] / r[0], q[1] / r[1], q[2] / r[2])
    const s = clamp(1.35 - d, 0, 1)
    if (s > best[1]) best = [M.indexOf(name), s]
  }
  return best
}

/* ------------------------------------------------------------------- assemble */
/* material: 0 skin, 1 kit (shorts, band), 2 shoe, 3 sole */
const out = { pos: [], nor: [], skin: [], w: [], mat: [], mus: [], tri: [] }
function push(m, mat, bone) {
  const base = out.pos.length
  m.pos.forEach((p, i) => {
    out.pos.push(p)
    out.nor.push(m.nor[i])
    const ws = bone ? [[bone(p), 1]] : weights(p)
    while (ws.length < 4) ws.push([0, 0])
    out.skin.push(ws.map((x) => x[0]))
    out.w.push(ws.map((x) => x[1]))
    out.mat.push(mat)
    out.mus.push(mat === 0 || mat === 1 ? muscle(p) : [0, 0])
  })
  for (const t of m.tri) out.tri.push(t.map((i) => i + base))
}
const t0 = Date.now()
// The body stops inside the shoes, so skin never pokes through the soles.
const bodyCut = (p) => Math.max(body(p), 0.07 - p[1])
push(mesh(bodyCut, [-0.7, 0.03, -0.24], [0.7, 1.88, 0.26], 0.0165), 0)
push(mesh(shorts, [-0.3, 0.62, -0.24], [0.3, 1.02, 0.22], 0.0125), 1)
push(mesh(band, [-0.21, 1.64, -0.21], [0.21, 1.8, 0.22], 0.0095), 1, () => bi.head)
const foot = (p) => (p[0] > 0 ? bi.footL : bi.footR)
push(mesh(shoe, [-0.25, 0, -0.14], [0.25, 0.17, 0.21], 0.0105), 2, foot)
push(mesh(sole, [-0.26, -0.02, -0.15], [0.26, 0.07, 0.23], 0.0085), 3, foot)

/* Joint balls keep elbows and knees full when a limb folds hard. */
function ball(c, r, bone, seg = 14) {
  const pos = []
  const nor = []
  const tri = []
  for (let i = 0; i <= seg; i++)
    for (let j = 0; j <= seg; j++) {
      const a = (i / seg) * Math.PI
      const b = (j / seg) * Math.PI * 2
      const d = [Math.sin(a) * Math.cos(b), Math.cos(a), Math.sin(a) * Math.sin(b)]
      nor.push(d)
      pos.push(add(c, mul(d, r)))
    }
  for (let i = 0; i < seg; i++)
    for (let j = 0; j < seg; j++) {
      const a = i * (seg + 1) + j
      tri.push([a, a + 1, a + seg + 1], [a + 1, a + seg + 2, a + seg + 1])
    }
  push({ pos, nor, tri }, 0, () => bone)
}
for (const s of ['L', 'R']) {
  ball(J[`elbow${s}`], 0.049, bi[`foreArm${s}`])
  ball(J[`knee${s}`], 0.064, bi[`shin${s}`])
}

/* --------------------------------------------------------------------- binary */
const N = out.pos.length
const T = out.tri.length
const S = 16000 // metres -> int16
const header = {
  v: 1,
  verts: N,
  tris: T,
  scale: S,
  bones: BONES,
  parents: PARENT,
  joints: J,
  muscles: M,
}
let head = JSON.stringify(header)
while ((head.length + 4) % 4) head += ' '
const size = 4 + head.length + N * (6 + 3 + 4 + 4 + 1 + 2) + 8 + T * 3 * 2
const buf = Buffer.alloc(size + 16)
let o = 0
buf.writeUInt32LE(head.length, o)
o += 4
o += buf.write(head, o, 'latin1')
for (const p of out.pos) for (const x of p) o = buf.writeInt16LE(Math.round(x * S), o)
for (const p of out.nor) for (const x of p) o = buf.writeInt8(clamp(Math.round(x * 127), -127, 127), o)
for (const p of out.skin) for (const x of p) o = buf.writeUInt8(x, o)
for (const p of out.w) for (const x of p) o = buf.writeUInt8(Math.round(x * 255), o)
for (const x of out.mat) o = buf.writeUInt8(x, o)
for (const [m, s] of out.mus) {
  o = buf.writeUInt8(m, o)
  o = buf.writeUInt8(Math.round(s * 255), o)
}
if (o % 2) o++
for (const t of out.tri) for (const x of t) o = buf.writeUInt16LE(x, o)
if (N > 65535) throw new Error(`too many vertices for 16-bit indices: ${N}`)
const file = join(here, '../public/figure.bin')
writeFileSync(file, buf.subarray(0, o))
console.log(`figure.bin: ${N} vertices, ${T} triangles, ${(o / 1024).toFixed(0)} KB, ${Date.now() - t0} ms`)
