import { BufferAttribute, BufferGeometry, Vector3 } from 'three'

/*
 * The coach's body, built by scripts/build-figure.mjs. One small binary: a JSON header, then
 * positions, normals, skin indices, skin weights, material ids, muscle ids and triangles.
 */

export type V3 = [number, number, number]

export type JointName =
  | 'pelvis'
  | 'spine'
  | 'chest'
  | 'neck'
  | 'head'
  | `${'shoulder' | 'elbow' | 'wrist' | 'hand' | 'hip' | 'knee' | 'ankle' | 'toe'}${'L' | 'R'}`

export interface Figure {
  geometry: BufferGeometry
  bones: string[]
  joints: Record<JointName, Vector3>
  muscles: string[]
  /** Left eye and mouth: point on the head and the direction it faces. */
  eye: Anchor
  mouth: Anchor
}
export interface Anchor {
  p: V3
  n: V3
}

interface Header {
  verts: number
  tris: number
  scale: number
  bones: string[]
  joints: Record<JointName, V3>
  muscles: string[]
  eye: Anchor
  mouth: Anchor
}

export function parseFigure(buf: ArrayBuffer): Figure {
  const view = new DataView(buf)
  const hl = view.getUint32(0, true)
  const h = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, hl))) as Header
  let o = 4 + hl
  const n = h.verts
  const raw = new Int16Array(buf.slice(o, o + n * 6))
  o += n * 6
  const pos = new Float32Array(n * 3)
  for (let i = 0; i < pos.length; i++) pos[i] = raw[i] / h.scale
  const nor = new Int8Array(buf.slice(o, o + n * 3))
  o += n * 3
  const si = new Uint8Array(buf.slice(o, o + n * 4))
  o += n * 4
  const sw = new Uint8Array(buf.slice(o, o + n * 4))
  o += n * 4
  const mat = new Uint8Array(buf.slice(o, o + n))
  o += n
  const mus = new Uint8Array(buf.slice(o, o + n * 2))
  o += n * 2
  if (o % 2) o++
  const idx = new Uint16Array(buf.slice(o, o + h.tris * 6))

  const g = new BufferGeometry()
  g.setAttribute('position', new BufferAttribute(pos, 3))
  g.setAttribute('normal', new BufferAttribute(nor, 3, true))
  g.setAttribute('skinIndex', new BufferAttribute(si, 4))
  g.setAttribute('skinWeight', new BufferAttribute(sw, 4, true))
  const part = new Float32Array(n)
  const muscle = new Float32Array(n * 2)
  for (let i = 0; i < n; i++) {
    part[i] = mat[i]
    muscle[i * 2] = mus[i * 2]
    muscle[i * 2 + 1] = mus[i * 2 + 1] / 255
  }
  g.setAttribute('aPart', new BufferAttribute(part, 1))
  g.setAttribute('aMuscle', new BufferAttribute(muscle, 2))
  g.setIndex(new BufferAttribute(idx, 1))
  const joints = Object.fromEntries(
    Object.entries(h.joints).map(([k, v]) => [k, new Vector3(...v)]),
  ) as Figure['joints']
  return { geometry: g, bones: h.bones, joints, muscles: h.muscles, eye: h.eye, mouth: h.mouth }
}

let cached: Promise<Figure> | null = null
/** Loads the figure once per app run. */
export function loadFigure(url: string): Promise<Figure> {
  cached ??= fetch(url)
    .then((r) => {
      if (!r.ok) throw new Error(`figure ${r.status}`)
      return r.arrayBuffer()
    })
    .then(parseFigure)
    .catch((e) => {
      cached = null
      throw e
    })
  return cached
}
