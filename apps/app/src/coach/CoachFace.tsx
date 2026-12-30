import s from './CoachFace.module.css'

export type Mood = 'open' | 'happy' | 'think' | 'listen' | 'sleep'

/** The coach's head, drawn flat: for the tab bar, chat and anywhere too small for the real one. */
export function CoachFace({ size = 40, mood = 'open' }: { size?: number; mood?: Mood }) {
  const line = {
    fill: 'none',
    stroke: '#17120f',
    strokeWidth: 4.6,
    strokeLinecap: 'round' as const,
  }
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 100 100"
      aria-hidden="true"
      className={`${s.face} ${mood === 'think' ? s.think : mood === 'listen' ? s.listen : ''}`}
    >
      <circle cx="50" cy="51" r="46" fill="#ff6234" />
      <path
        d="M8 33a46 46 0 0 0-3.300 11.500c13 5.200 28.500 8 45.300 8s32.300-2.800 45.300-8A46 46 0 0 0 92 33c-12.400 4.700-26.700 7.300-42 7.300S20.400 37.700 8 33z"
        fill="#17120f"
        className={s.band}
        transform="translate(0 -9)"
      />
      {mood === 'happy' || mood === 'sleep' ? (
        <path
          d={
            mood === 'happy'
              ? 'M29 64q5.500-9 11 0M60 64q5.500-9 11 0'
              : 'M29 60q5.500 6 11 0M60 60q5.500 6 11 0'
          }
          {...line}
        />
      ) : (
        <g className={s.eyes}>
          <ellipse cx="35" cy="61" rx="5.400" ry="8.200" fill="#17120f" />
          <ellipse cx="65" cy="61" rx="5.400" ry="8.200" fill="#17120f" />
          <circle cx="36.800" cy="57.800" r="1.900" fill="#fff" />
          <circle cx="66.800" cy="57.800" r="1.900" fill="#fff" />
        </g>
      )}
      {mood === 'listen' ? (
        <ellipse cx="50" cy="78" rx="4" ry="4.600" fill="#17120f" />
      ) : (
        <path d={mood === 'think' ? 'M46 78h8' : 'M43 76q7 6.500 14 0'} {...line} strokeWidth={4} />
      )}
    </svg>
  )
}
