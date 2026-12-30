'use client'

import { Shimmer } from '@syntropy/ui/kit'
import { useState } from 'react'
import MAP from '@/lib/exercisedb-map.json'

/*
 * The exercise's own animation, from ExerciseDB's free V1 API (non-commercial use, with the line
 * "Animation: ExerciseDB"). It streams from their CDN and is never stored in the repo or the app.
 */
const V1 = MAP as Record<string, string>
export const hasVideo = (id: string) => !!V1[id]

export function ExVideo({ id, onFail }: { id: string; onFail?: () => void }) {
  const [ok, setOk] = useState(false)
  return (
    <figure style={{ margin: 0, height: '100%', display: 'flex', flexDirection: 'column' }}>
      <div
        style={{
          position: 'relative',
          flex: 1,
          minHeight: 0,
          borderRadius: 'var(--k-r-l)',
          overflow: 'hidden',
          background: '#fff',
        }}
      >
        {ok ? null : <Shimmer h={420} r={0} />}
        {/* biome-ignore lint/performance/noImgElement: a remote animation, nothing to optimise */}
        <img
          src={`https://static.exercisedb.dev/media/${V1[id]}.gif`}
          alt="The exercise, animated"
          onLoad={() => setOk(true)}
          onError={onFail}
          style={{
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            opacity: ok ? 1 : 0,
            transition: 'opacity 220ms',
          }}
        />
      </div>
      <figcaption className="k-tiny k-2" style={{ paddingTop: 6, textAlign: 'center' }}>
        Animation: ExerciseDB
      </figcaption>
    </figure>
  )
}
