import {
  AmbientLight,
  Bone,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  NeutralToneMapping,
  type Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  ShadowMaterial,
  Skeleton,
  SkinnedMesh,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  WebGLRenderer,
} from 'three'
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js'
import type { Figure, V3 } from './figure'
import { MOVES, type Move, type MoveId, type Prop } from './moves'
import { emptySolved, mixSolved, Rig, type Solved } from './rig'

/*
 * One small WebGL scene with the coach in it. Transparent background, so the coach stands on the
 * screen itself. It draws only while visible, and settles for 30 frames a second when idling.
 */

export interface StageOptions {
  /** 'live' = the coach in colour; 'form' = neutral body with the working muscles lit. */
  look?: 'live' | 'form'
  dark?: boolean
  still?: boolean
  shadow?: boolean
}

export const COACH = {
  skin: '#ff6234',
  tank: '#ffffff',
  shorts: '#23252b',
  shortsDark: '#f2f2f0',
  shoe: '#ffffff',
  sole: '#ff6234',
}
const HOT = '#ff4a17'

const D = Math.PI / 180
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)

export class CoachStage {
  readonly renderer: WebGLRenderer
  private scene = new Scene()
  private cam = new PerspectiveCamera(24, 1, 0.1, 30)
  private rig: Rig
  private bones: Bone[]
  private mesh: SkinnedMesh
  private uni = {
    uPart: { value: [new Color(), new Color(), new Color(), new Color(), new Color()] },
    uHot: { value: new Color(HOT) },
    uMuscle: { value: new Float32Array(16) },
    uRim: { value: new Color('#ffffff') },
    uRimK: { value: 0.3 },
  }
  private muscleTarget = new Float32Array(16)
  private cur: Solved = emptySolved()
  private from: Solved = emptySolved()
  private target: Solved = emptySolved()
  private id: MoveId = 'idle'
  private move: Move = MOVES.idle
  private t = 0
  private blend = 1
  private blendDur = 0.45
  private speed = 1
  private props = new Group()
  private updaters: ((s: Solved) => void)[] = []
  private eyes: { open: Mesh; happy: Mesh; shut: Mesh; side: number }[] = []
  private mouth!: Mesh
  private face: NonNullable<Move['face']> = 'open'
  private blinkAt = 2
  private clock = 0
  private view = { yaw: 24, pitch: 5, y: 0.94, h: 2.05, z: 0, w: 1.2 }
  private viewTo = { ...this.view }
  private spin = 0
  private raf = 0
  private last = 0
  private visible = true
  private paused = false
  private ink = new MeshStandardMaterial({ roughness: 0.55, metalness: 0.15 })
  private pad = new MeshStandardMaterial({ roughness: 0.85 })
  private steel = new MeshStandardMaterial({ roughness: 0.32, metalness: 0.55 })
  private ground: Mesh
  private opts: StageOptions
  onRep?: (n: number) => void
  private reps = 0
  private lit: Record<string, number> | null = null

  constructor(
    private canvas: HTMLCanvasElement,
    private fig: Figure,
    opts: StageOptions = {},
  ) {
    this.opts = opts
    this.renderer = new WebGLRenderer({
      canvas,
      alpha: true,
      antialias: true,
      powerPreference: 'low-power',
    })
    this.renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1))
    this.renderer.toneMapping = NeutralToneMapping
    this.renderer.toneMappingExposure = 1
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = PCFSoftShadowMap
    this.rig = new Rig(fig)

    // Light: soft sky, a warm key from the upper left, a cool rim behind.
    this.scene.add(
      new HemisphereLight('#ffffff', '#d8cfc9', 1.55),
      new AmbientLight('#ffffff', 0.35),
    )
    const key = new DirectionalLight('#fff6ee', 2.1)
    key.position.set(1.6, 3.6, 2.6)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.radius = 7
    key.shadow.bias = -0.0006
    key.shadow.normalBias = 0.02
    const c = key.shadow.camera
    c.left = c.bottom = -1.7
    c.right = c.top = 1.9
    c.near = 0.5
    c.far = 9
    const rim = new DirectionalLight('#dfeaff', 1.5)
    rim.position.set(-2.4, 2.4, -2.6)
    this.scene.add(key, rim)

    this.ground = new Mesh(new PlaneGeometry(8, 8), new ShadowMaterial({ opacity: 0.16 }))
    this.ground.rotation.x = -Math.PI / 2
    this.ground.receiveShadow = true
    this.ground.visible = opts.shadow !== false
    this.scene.add(this.ground, this.props)

    // Skin. Every bone hangs directly off the figure: the rig places each one itself.
    const rest: Record<string, Vector3> = {}
    const at = [
      'pelvis',
      'spine',
      'chest',
      'neck',
      'shoulderL',
      'elbowL',
      'wristL',
      'shoulderR',
      'elbowR',
      'wristR',
      'hipL',
      'kneeL',
      'ankleL',
      'hipR',
      'kneeR',
      'ankleR',
    ] as const
    this.bones = fig.bones.map((name, i) => {
      const b = new Bone()
      b.name = name
      rest[name] = fig.joints[at[i]]
      b.position.copy(rest[name])
      return b
    })
    const inv = this.bones.map((b) => new Matrix4().makeTranslation(b.position.clone().negate()))
    const mat = new MeshPhysicalMaterial({
      roughness: 0.5,
      clearcoat: 0.35,
      clearcoatRoughness: 0.45,
      sheen: 0.25,
      sheenRoughness: 0.6,
      sheenColor: new Color('#ffd9c8'),
    })
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uni)
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
attribute float aPart; attribute vec2 aMuscle; uniform float uMuscle[16];
varying float vPart; varying float vHot; varying vec3 vRest;`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
vPart = aPart; vRest = position; vHot = uMuscle[int(aMuscle.x + 0.5)] * smoothstep(0.0, 0.42, aMuscle.y);`,
        )
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
uniform vec3 uPart[5]; uniform vec3 uHot; uniform vec3 uRim; uniform float uRimK;
varying float vPart; varying float vHot; varying vec3 vRest;
float egg(vec3 p, vec3 c, vec3 r) { return (length((p - c) / r) - 1.0) * min(r.x, min(r.y, r.z)); }
// The tank top, cut out of the torso in rest space: always crisp, never clips the skin.
float tank(vec3 q) {
  vec3 p = vec3(abs(q.x), q.y, q.z);
  float d = max(max(0.9 - p.y, p.y - 1.45), p.x - 0.213);
  d = max(d, -egg(p, vec3(0.268, 1.375, 0.0), vec3(0.128, 0.2, 0.3)));
  d = max(d, -egg(p, vec3(0.0, 1.47, 0.14), vec3(0.092, 0.135, 0.16)));
  return max(d, -egg(p, vec3(0.0, 1.49, -0.14), vec3(0.09, 0.09, 0.16)));
}`,
        )
        .replace(
          '#include <color_fragment>',
          `int part = int(vPart + 0.5);
diffuseColor.rgb = part == 0 ? uPart[0] : part == 1 ? uPart[1] : part == 2 ? uPart[2] : part == 3 ? uPart[3] : uPart[4];
if (part == 0) {
  float d = tank(vRest);
  float w = max(fwidth(d), 0.0006);
  float in_ = 1.0 - smoothstep(-w, w, d);
  float hem = 1.0 - smoothstep(0.0055 - w, 0.0055 + w, abs(d + 0.0105));
  diffuseColor.rgb = mix(diffuseColor.rgb, uPart[4] * (1.0 - 0.13 * hem), in_);
}
diffuseColor.rgb = mix(diffuseColor.rgb, uHot, clamp(vHot, 0.0, 1.0) * (part <= 1 ? 1.0 : 0.0));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
float fres = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
totalEmissiveRadiance += (diffuseColor.rgb * 0.45 + uRim * 0.2) * fres * uRimK * 2.0;
totalEmissiveRadiance += diffuseColor.rgb * 0.06;`,
        )
    }
    this.mesh = new SkinnedMesh(fig.geometry, mat)
    this.mesh.add(...this.bones)
    this.mesh.bind(new Skeleton(this.bones, inv), new Matrix4())
    this.mesh.frustumCulled = false
    this.mesh.castShadow = true
    this.mesh.receiveShadow = true
    this.scene.add(this.mesh)
    this.buildFace()
    this.setLook(opts.look ?? 'live', !!opts.dark)
    this.play('idle', { cut: true })
  }

  /* ------------------------------------------------------------- appearance */
  setLook(look: 'live' | 'form', dark: boolean) {
    this.opts.look = look
    this.opts.dark = dark
    const p = this.uni.uPart.value
    if (look === 'live') {
      p[0].set(COACH.skin)
      p[1].set(dark ? COACH.shortsDark : COACH.shorts)
      p[2].set(COACH.shoe)
      p[3].set(COACH.sole)
      p[4].set(COACH.tank)
    } else {
      p[0].set(dark ? '#8d8f96' : '#cdcfd6')
      p[1].set(dark ? '#33353b' : '#2b2d33')
      p[2].set(dark ? '#e9eaee' : '#ffffff')
      p[3].set(dark ? '#5a5c63' : '#b9bbc2')
      p[4].set(dark ? '#a3a5ac' : '#e6e7eb')
    }
    this.uni.uRimK.value = dark ? 0.42 : 0.2
    this.ink.color.set(dark ? '#3a3c43' : '#26282d')
    this.pad.color.set(dark ? '#4a4c54' : '#c9cbd2')
    this.steel.color.set(dark ? '#8e919b' : '#a3a6af')
    ;(this.ground.material as ShadowMaterial).opacity = dark ? 0.5 : 0.15
    this.applyMuscles()
    this.kick()
  }

  private applyMuscles() {
    this.muscleTarget.fill(0)
    if (this.opts.look !== 'form') return
    const own = Object.fromEntries((this.move.muscles ?? []).map((m, k) => [m, k ? 0.62 : 1]))
    for (const [m, v] of Object.entries(this.lit ?? own)) {
      const i = this.fig.muscles.indexOf(m)
      if (i > 0) this.muscleTarget[i] = v
    }
  }

  /** Light a given set of muscles, 0..1 each, instead of the movement's own; null undoes it. */
  setMuscles(map: Record<string, number> | null) {
    this.lit = map
    this.applyMuscles()
    this.kick()
  }

  private buildFace() {
    const head = this.bones[3]
    const neck = this.fig.joints.neck
    const ink = new MeshStandardMaterial({ color: '#1d1512', roughness: 0.22 })
    const glint = new MeshBasicMaterial({ color: '#ffffff' })
    for (const side of [1, -1]) {
      const g = new Group()
      const { p, n } = this.fig.eye
      g.position.set(p[0] * side, p[1], p[2]).sub(neck)
      g.rotation.set(-Math.asin(n[1]) * 0.6, Math.atan2(n[0] * side, n[2]), 0)
      const open = new Mesh(new SphereGeometry(1, 24, 18), ink)
      open.scale.set(0.0245, 0.043, 0.012)
      const spark = new Mesh(new SphereGeometry(1, 12, 10), glint)
      spark.scale.set(0.3, 0.2, 0.3)
      spark.position.set(0.28, 0.46, 0.8)
      open.add(spark)
      const arc = (r: number) => new Mesh(new TorusGeometry(r, 0.0088, 10, 24, Math.PI), ink)
      const happy = arc(0.03)
      happy.position.y = -0.008
      happy.scale.set(1, 0.95, 0.7)
      const shut = arc(0.028)
      shut.rotation.z = Math.PI
      shut.position.y = 0.002
      shut.scale.set(1, 0.42, 0.7)
      g.add(open, happy, shut)
      head.add(g)
      this.eyes.push({ open, happy, shut, side })
    }
    // A small, easy smile.
    const m = this.fig.mouth
    this.mouth = new Mesh(new TorusGeometry(0.03, 0.0062, 10, 28, Math.PI * 0.62), ink)
    this.mouth.position.set(...m.p).sub(neck)
    this.mouth.position.y += 0.022
    this.mouth.rotation.set(-Math.asin(m.n[1]) * 0.8, 0, Math.PI * 1.19)
    head.add(this.mouth)
  }

  private paintFace(dt: number) {
    this.blinkAt -= dt
    let blink = 1
    if (this.blinkAt < 0) {
      const k = -this.blinkAt / 0.15
      blink = k < 1 ? Math.abs(1 - 2 * k) : 1
      if (k >= 1) this.blinkAt = 2.2 + ((this.clock * 7.13) % 1) * 3
    }
    const f = this.face
    this.mouth.scale.setScalar(f === 'happy' ? 1.25 : f === 'focus' ? 0.62 : 1)
    this.mouth.visible = this.id !== 'drink'
    for (const e of this.eyes) {
      e.open.visible = f === 'open' || f === 'focus'
      e.happy.visible = f === 'happy'
      e.shut.visible = f === 'closed'
      const tall = f === 'focus' ? 0.72 : 1
      e.open.scale.y = 0.043 * tall * Math.max(0.1, blink)
    }
  }

  /* -------------------------------------------------------------- equipment */
  private buildProps(list: Prop[]) {
    this.props.traverse((o) => {
      if ((o as Mesh).isMesh) (o as Mesh).geometry.dispose()
    })
    this.props.clear()
    this.updaters = []
    const add = (o: Object3D, parent: Object3D = this.props) => {
      o.traverse((x) => {
        x.castShadow = true
        x.receiveShadow = true
      })
      parent.add(o)
      return o
    }
    const tube = (r: number, l: number, m = this.steel) =>
      new Mesh(new CylinderGeometry(r, r, l, 18), m)
    const plate = (r: number, w: number) => {
      const g = new Mesh(new CylinderGeometry(r, r, w, 40), this.ink)
      const hub = new Mesh(new CylinderGeometry(0.045, 0.045, w * 1.15, 20), this.steel)
      g.add(hub)
      return g
    }
    const barbell = (plates: number, short: boolean) => {
      const g = new Group()
      const len = short ? 1.15 : 1.7
      const rod = tube(0.0135, len)
      rod.rotation.z = Math.PI / 2
      g.add(rod)
      const sizes = plates >= 2 ? [0.215, 0.215] : [short ? 0.1 : 0.15]
      for (const s of [1, -1]) {
        let x = len / 2 - (plates >= 2 ? 0.21 : 0.15)
        for (const r of sizes) {
          const p = plate(r, 0.045)
          p.rotation.z = Math.PI / 2
          p.position.x = s * x
          g.add(p)
          x += 0.052
        }
      }
      return g
    }
    const between = (s: Solved, o: Object3D) => {
      const l = this.rig.grip(s, 'L')
      const r = this.rig.grip(s, 'R')
      o.position.copy(l).add(r).multiplyScalar(0.5)
      o.quaternion.setFromUnitVectors(new Vector3(1, 0, 0), l.sub(r).normalize())
    }
    for (const p of list) {
      if (p.k === 'bar') {
        const b = add(barbell(p.plates ?? 1, !!p.short))
        this.updaters.push((s) => between(s, b))
      } else if (p.k === 'barOn') {
        const b = add(barbell(p.plates ?? 1, false))
        this.updaters.push((s) => {
          b.position.copy(this.rig.onChest(s, new Vector3(...p.at)))
          b.quaternion.copy(s.q[2])
        })
      } else if (p.k === 'dumbbells') {
        for (const side of p.one ? (['L'] as const) : (['L', 'R'] as const)) {
          const g = new Group()
          const rod = tube(0.013, 0.2)
          g.add(rod)
          for (const e of [1, -1]) {
            const h = new Mesh(new CylinderGeometry(0.058, 0.058, 0.075, 28), this.ink)
            h.position.y = e * 0.098
            g.add(h)
          }
          add(g)
          const axis = p.axis === 'x' ? new Vector3(1, 0, 0) : Z
          this.updaters.push((s) => {
            g.position.copy(this.rig.grip(s, side))
            const fore = new Vector3()
              .copy(s.p[side === 'L' ? 6 : 9])
              .sub(s.p[side === 'L' ? 5 : 8])
              .normalize()
            const a = axis.clone().addScaledVector(fore, -axis.dot(fore))
            if (a.lengthSq() < 0.05) a.set(1, 0, 0).addScaledVector(fore, -fore.x)
            g.quaternion.setFromUnitVectors(Y, a.normalize())
          })
        }
      } else if (p.k === 'kettlebell') {
        const g = new Group()
        const ball = new Mesh(new SphereGeometry(0.095, 28, 20), this.ink)
        ball.position.y = -0.1
        const ring = new Mesh(new TorusGeometry(0.052, 0.014, 12, 28), this.steel)
        g.add(ball, ring)
        add(g)
        this.updaters.push((s) => {
          between(s, g)
          g.quaternion.copy(s.q[2])
        })
      } else if (p.k === 'pad') {
        const m = new Mesh(
          new RoundedBoxGeometry(...p.size, 5, Math.min(0.045, Math.min(...p.size) / 2.05)),
          this.pad,
        )
        m.position.set(...p.at)
        m.rotation.x = (p.tilt ?? 0) * D
        add(m)
        // Legs down to the floor, so nothing floats.
        const low = p.at[1] - p.size[1] / 2
        if (!p.tilt && low > 0.08 && p.size[1] < 0.2) {
          for (const s of [1, -1]) {
            const l = new Mesh(
              new RoundedBoxGeometry(p.size[0] * 0.8, 0.035, 0.05, 3, 0.012),
              this.ink,
            )
            l.position.set(p.at[0], 0.02, p.at[2] + s * p.size[2] * 0.34)
            const u = tube(0.022, low, this.ink)
            u.position.set(p.at[0], low / 2, p.at[2] + s * p.size[2] * 0.34)
            add(l)
            add(u)
          }
        }
      } else if (p.k === 'rail') {
        const r = tube(0.017, p.w ?? 1.2)
        r.rotation.z = Math.PI / 2
        r.position.set(...p.at)
        add(r)
        if (p.posts)
          for (const s of [1, -1]) {
            const q = tube(0.022, p.at[1] + 0.02, this.ink)
            q.position.set((s * (p.w ?? 1.2)) / 2, p.at[1] / 2, p.at[2])
            add(q)
          }
      } else if (p.k === 'rails') {
        for (const s of [1, -1]) {
          const r = tube(0.019, 0.62)
          r.rotation.x = Math.PI / 2
          r.position.set(s * p.x, p.y, -0.02)
          add(r)
          for (const z of [-0.3, 0.26]) {
            const q = tube(0.02, p.y, this.ink)
            q.position.set(s * p.x, p.y / 2, z)
            add(q)
          }
        }
      } else if (p.k === 'cable') {
        const line = tube(0.0045, 1, this.ink)
        const h = tube(0.014, p.handle ?? 0.4)
        add(line)
        add(h)
        const from = new Vector3(...p.from)
        this.updaters.push((s) => {
          const l = this.rig.grip(s, 'L')
          const r = this.rig.grip(s, 'R')
          const m = l.clone().add(r).multiplyScalar(0.5)
          h.position.copy(m)
          h.quaternion.setFromUnitVectors(Y, l.sub(r).normalize())
          const d = from.clone().sub(m)
          line.scale.y = d.length()
          line.position.copy(m).addScaledVector(d, 0.5)
          line.quaternion.setFromUnitVectors(Y, d.normalize())
        })
      } else if (p.k === 'post') {
        const m = new Mesh(new RoundedBoxGeometry(0.08, p.h, 0.05, 4, 0.02), this.pad)
        m.position.set(p.at[0], p.h / 2, p.at[2])
        const f = new Mesh(new RoundedBoxGeometry(0.5, 0.03, 0.2, 4, 0.014), this.pad)
        f.position.set(p.at[0], 0.018, p.at[2])
        add(m)
        add(f)
      } else if (p.k === 'roller') {
        const r = new Mesh(new CapsuleGeometry(0.045, 0.3, 8, 20), this.pad)
        r.rotation.z = Math.PI / 2
        add(r)
        this.updaters.push((s) => {
          const k = s.p[11].clone().add(s.p[14]).multiplyScalar(0.5)
          const a = s.p[12].clone().add(s.p[15]).multiplyScalar(0.5)
          const d = a.clone().sub(k).normalize()
          const n = new Vector3(0, d.z, -d.y).normalize()
          r.position
            .copy(k)
            .addScaledVector(d, 0.31)
            .addScaledVector(n, p.at === 'shin' ? 0.085 : -0.095)
        })
      } else if (p.k === 'sled') {
        const m = new Mesh(new RoundedBoxGeometry(0.62, 0.05, 0.5, 4, 0.02), this.ink)
        add(m)
        this.updaters.push((s) => {
          const a = s.p[12].clone().add(s.p[15]).multiplyScalar(0.5)
          const n = Y.clone().applyQuaternion(s.q[12]).negate()
          n.x = 0
          n.normalize()
          m.position.copy(a).addScaledVector(n, 0.13)
          m.quaternion.setFromUnitVectors(Y, n)
        })
      }
    }
  }

  /* ----------------------------------------------------------------- acting */
  play(
    id: MoveId,
    o: { cut?: boolean; speed?: number; view?: Partial<CoachStage['view']>; at?: number } = {},
  ) {
    const same = id === this.id && this.blend === 1 && !o.cut
    this.speed = o.speed ?? 1
    if (!same) {
      mixSolved(this.cur, this.cur, 0, this.from)
      this.id = id
      this.move = MOVES[id]
      this.t = o.at ?? 0
      this.reps = 0
      this.blend = o.cut ? 1 : 0
      this.buildProps(this.move.props ?? [])
      this.face = this.move.face ?? 'open'
      this.applyMuscles()
    }
    this.viewTo = {
      yaw: 24,
      pitch: 5,
      y: 0.94,
      h: 2.05,
      z: 0,
      w: 1.2,
      ...this.move.view,
      ...o.view,
    }
    if (o.cut) this.view = { ...this.viewTo }
    this.kick()
  }

  /** Turn the coach by hand: degrees added to the camera. */
  orbit(deg: number) {
    this.spin = deg
    this.kick()
  }

  private place(s: Solved) {
    for (let i = 0; i < this.bones.length; i++) {
      this.bones[i].position.copy(s.p[i])
      this.bones[i].quaternion.copy(s.q[i])
    }
    for (const u of this.updaters) u(s)
  }

  private aim() {
    const { yaw, pitch, y, h, z, w } = this.view
    const a = (yaw + this.spin) * D
    const fov = this.cam.fov * D
    // Fit the height and the width, whichever needs the camera further back.
    const dist = Math.max(h / 2 / Math.tan(fov / 2), w / 2 / Math.tan(fov / 2) / this.cam.aspect)
    const c = new Vector3(0, y, z)
    this.cam.position.set(
      c.x + Math.sin(a) * Math.cos(pitch * D) * dist,
      c.y + Math.sin(pitch * D) * dist,
      c.z + Math.cos(a) * Math.cos(pitch * D) * dist,
    )
    this.cam.lookAt(c)
  }

  resize(w: number, h: number) {
    if (!w || !h) return
    this.renderer.setSize(w, h, false)
    this.cam.aspect = w / h
    this.cam.updateProjectionMatrix()
    this.kick()
  }

  /** Draw one exact frame: `at` is 0..1 through the movement. */
  frame(at: number) {
    this.t = at
    this.blend = 1
    this.view = { ...this.viewTo }
    this.uni.uMuscle.value.set(this.muscleTarget)
    this.step(0)
  }

  private step(dt: number) {
    this.clock += dt
    const m = this.move
    const nt = this.t + (dt * this.speed) / m.dur
    if (m.rep && Math.floor(nt) > Math.floor(this.t)) this.onRep?.(++this.reps)
    this.t = nt
    this.rig.solve(m.pose(this.t % 1), this.target)
    if (this.blend < 1) {
      this.blend = Math.min(1, this.blend + dt / this.blendDur)
      const k = this.blend * this.blend * (3 - 2 * this.blend)
      mixSolved(this.from, this.target, k, this.cur)
    } else mixSolved(this.target, this.target, 0, this.cur)
    this.place(this.cur)
    const ease = 1 - Math.exp(-dt * 5)
    for (const k of ['yaw', 'pitch', 'y', 'h', 'z', 'w'] as const)
      this.view[k] += (this.viewTo[k] - this.view[k]) * ease
    const mu = this.uni.uMuscle.value
    for (let i = 0; i < 16; i++) mu[i] += (this.muscleTarget[i] - mu[i]) * ease
    this.paintFace(dt)
    this.aim()
    this.renderer.render(this.scene, this.cam)
  }

  private loop = (now: number) => {
    this.raf = 0
    if (!this.visible || this.paused) return
    const dt = Math.min(0.05, (now - this.last) / 1000)
    // Quiet poses do not need 60 frames a second.
    const calm = this.blend === 1 && this.move.dur > 3 && !this.move.rep
    if (!calm || dt >= 0.03) {
      this.last = now
      this.step(dt)
    }
    this.raf = requestAnimationFrame(this.loop)
  }

  kick() {
    if (this.opts.still) {
      this.frame(this.move.still ?? 0)
      return
    }
    if (this.raf || !this.visible || this.paused) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  setVisible(v: boolean) {
    this.visible = v
    if (v) this.kick()
  }
  setPaused(v: boolean) {
    this.paused = v
    if (!v) this.kick()
  }

  dispose() {
    cancelAnimationFrame(this.raf)
    this.visible = false
    this.buildProps([])
    this.renderer.dispose()
  }
}

export type { V3 }
export { Quaternion }
