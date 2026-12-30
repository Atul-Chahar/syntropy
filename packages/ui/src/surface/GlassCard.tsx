import type { CSSProperties, ReactNode } from 'react'
import { cx, UiLink } from '../link'
import styles from './GlassCard.module.css'

/** The coloured cards of the reference; without one a card is dark with a thin outline. */
export type CardTone = 'orange' | 'crimson' | 'red' | 'green' | 'blue' | 'brown'

type GlassCardProps = {
  children: ReactNode
  variant?: 'glass' | 'dark'
  tone?: CardTone
  /** How far the lit rim reaches in, in px (about 10 % of the card's width). */
  rim?: number
  radius?: number
  padding?: CSSProperties['padding']
  className?: string
  style?: CSSProperties
  as?: 'div' | 'section' | 'article' | 'li'
  href?: string
  onClick?: () => void
  'aria-label'?: string
  'aria-labelledby'?: string
}

/** Card surface. Renders a link with `href`, a button with `onClick`. */
export function GlassCard({
  children,
  variant = 'glass',
  tone,
  rim,
  radius = 32,
  padding,
  className,
  style,
  as: Tag = 'div',
  href,
  onClick,
  ...aria
}: GlassCardProps) {
  const surface = tone
    ? `sy-tone sy-tone--${tone}`
    : variant === 'dark'
      ? 'sy-glass-dark'
      : 'sy-glass'
  const cls = cx(styles.card, surface, (href || onClick) && styles.interactive, className)
  const st: CSSProperties = {
    borderRadius: `var(--sq-${radius}, ${radius}px)`,
    padding,
    ...(rim ? { '--rim': `${rim}px` } : null),
    ...style,
  } as CSSProperties
  if (href) {
    return (
      <UiLink href={href} className={cls} style={st} aria-label={aria['aria-label']}>
        {children}
      </UiLink>
    )
  }
  if (onClick) {
    return (
      <button
        type="button"
        className={cls}
        style={{ ...st, textAlign: 'left', width: '100%', font: 'inherit' }}
        onClick={onClick}
        {...aria}
      >
        {children}
      </button>
    )
  }
  return (
    <Tag className={cls} style={st} {...aria}>
      {children}
    </Tag>
  )
}
