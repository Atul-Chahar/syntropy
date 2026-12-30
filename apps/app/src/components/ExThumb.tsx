'use client'

import { moveFor } from '@/coach/forExercise'
import { useTheme } from '@/lib/theme'

const base = process.env.NEXT_PUBLIC_BASE_PATH ?? ''

/** The coach doing the movement, with the working muscles lit. */
export function ExThumb({
  id,
  size = 62,
  bare,
  dark,
}: {
  id: string
  size?: number
  /** Without the tile, on a surface of its own. */
  bare?: boolean
  dark?: boolean
}) {
  const night = useTheme() === 'dark' || dark
  const src = `${base}/moves/${moveFor(id).move}${night ? '-dark' : ''}.webp`
  return (
    <span
      style={{
        flexShrink: 0,
        width: size,
        height: size,
        borderRadius: size * 0.27,
        background: bare ? 'none' : 'var(--k-ground)',
        overflow: 'hidden',
        display: 'grid',
        placeItems: 'center',
      }}
    >
      {/* biome-ignore lint/performance/noImgElement: a small static picture in an exported app */}
      <img
        src={src}
        alt=""
        width={size}
        height={size}
        loading="lazy"
        decoding="async"
        style={{ width: '112%', height: '112%', objectFit: 'contain', maxWidth: 'none' }}
      />
    </span>
  )
}
