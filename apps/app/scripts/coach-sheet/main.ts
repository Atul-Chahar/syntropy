import { loadFigure } from '../../src/coach3d/figure'
import { MOVES, type MoveId } from '../../src/coach3d/moves'
import { CoachStage } from '../../src/coach3d/stage'

/* Draws every movement at a few moments, for checking poses by eye. Driven by sheet.mjs. */
const q = new URLSearchParams(location.search)
const ids = (q.get('ids')?.split(',').filter(Boolean) ?? Object.keys(MOVES)) as MoveId[]
const at = (q.get('at') ?? '0,0.25,0.45').split(',').map(Number)
const look = (q.get('look') ?? 'form') as 'live' | 'form'
const dark = q.get('dark') === '1'
const w = Number(q.get('w') ?? 220)
const h = Number(q.get('h') ?? 260)
const cols = Number(q.get('cols') ?? 3)
const yaw = q.get('yaw')

const gl = document.getElementById('gl') as HTMLCanvasElement
const sheet = document.getElementById('sheet') as HTMLCanvasElement
const cw = w * at.length
sheet.width = cw * cols
sheet.height = Math.ceil(ids.length / cols) * h
const ctx = sheet.getContext('2d') as CanvasRenderingContext2D
ctx.fillStyle = dark ? '#000' : '#f4f4f6'
ctx.fillRect(0, 0, sheet.width, sheet.height)

const fig = await loadFigure('/figure.bin')
const stage = new CoachStage(gl, fig, { look, dark, still: true })
stage.renderer.setPixelRatio(1)
stage.resize(w, h)
ids.forEach((id, i) => {
  stage.play(id, { cut: true, view: yaw ? { yaw: Number(yaw) } : undefined })
  at.forEach((t, k) => {
    stage.frame(t)
    ctx.drawImage(gl, (i % cols) * cw + k * w, Math.floor(i / cols) * h, w, h)
  })
  ctx.fillStyle = dark ? '#fff' : '#000'
  ctx.font = '500 13px system-ui'
  ctx.fillText(id, (i % cols) * cw + 8, Math.floor(i / cols) * h + 18)
})
document.title = 'ready'

/* One pose at a time on a transparent ground, for design boards: see cut.mjs. */
Object.assign(window, {
  cut(j: {
    id: MoveId
    at?: number
    w: number
    h: number
    look?: 'live' | 'form'
    dark?: boolean
    view?: Record<string, number>
    muscles?: Record<string, number>
    shadow?: boolean
  }) {
    const c = document.createElement('canvas')
    const s = new CoachStage(c, fig, {
      look: j.look ?? 'live',
      dark: j.dark,
      still: true,
      shadow: j.shadow,
    })
    s.renderer.setPixelRatio(2)
    s.resize(j.w, j.h)
    s.play(j.id, { cut: true, view: j.view })
    if (j.muscles) s.setMuscles(j.muscles)
    s.frame(j.at ?? 0)
    s.frame(j.at ?? 0)
    const url = c.toDataURL('image/png')
    s.renderer.dispose()
    s.renderer.forceContextLoss()
    return url
  },
})
/* Every exercise movement at its most telling moment, square, on a transparent ground. */
Object.assign(window, {
  stills(px: number) {
    const out: Record<string, string> = {}
    const big = px * 2
    const small = document.createElement('canvas')
    small.width = px
    small.height = px
    const c2 = small.getContext('2d') as CanvasRenderingContext2D
    c2.imageSmoothingQuality = 'high'
    for (const isDark of [false, true]) {
      const c = document.createElement('canvas')
      const st = new CoachStage(c, fig, { look: 'form', dark: isDark, still: true, shadow: false })
      st.renderer.setPixelRatio(1)
      st.resize(big, big)
      for (const id of Object.keys(MOVES) as MoveId[]) {
        const m = MOVES[id]
        if (!m.muscles?.length && !['run', 'walk'].includes(id)) continue
        st.play(id, { cut: true })
        st.setMuscles(null)
        st.frame(m.still ?? 0)
        c2.clearRect(0, 0, px, px)
        c2.drawImage(c, 0, 0, px, px)
        out[isDark ? `${id}-dark` : id] = small.toDataURL('image/webp', 0.86)
      }
      st.dispose()
    }
    return out
  },
})
document.title = 'ready to cut'
