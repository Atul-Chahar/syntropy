'use client'

import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react'
import { Icon } from '../icons/Icon'
import { cx, UiLink } from '../link'
import { RoundButton } from './Button'
import s from './Page.module.css'

/**
 * One screen: a quiet top bar whose small title appears once the large one has scrolled away,
 * the content column, and an optional action bar at the bottom.
 */
export function Page({
  title,
  sub,
  back,
  close,
  end,
  foot,
  tabs,
  bare,
  children,
  className,
}: {
  title?: string
  sub?: ReactNode
  back?: () => void
  close?: () => void
  end?: ReactNode
  foot?: ReactNode
  tabs?: boolean
  /** No large title or top bar: the screen draws its own opening. */
  bare?: boolean
  children: ReactNode
  className?: string
}) {
  const mark = useRef<HTMLDivElement>(null)
  const [past, setPast] = useState(false)
  useEffect(() => {
    const el = mark.current
    if (!el) return
    const o = new IntersectionObserver(([e]) => setPast(!e.isIntersecting), {
      rootMargin: '-64px 0px 0px',
    })
    o.observe(el)
    return () => o.disconnect()
  }, [])
  const leave = back ?? close
  return (
    <div className={cx(s.page, className)}>
      {bare ? null : (
        <header className={s.top} style={{ '--shade': past ? 1 : 0 } as CSSProperties}>
          <div className={s.bar}>
            <span>
              {leave ? (
                <RoundButton
                  kind="plain"
                  icon={back ? 'chevronLeft' : 'close'}
                  iconSize={26}
                  label={back ? 'Back' : 'Close'}
                  onClick={leave}
                />
              ) : null}
            </span>
            <span
              className={cx(s.small, 'k-clip')}
              aria-hidden="true"
              style={{ opacity: past ? 1 : 0, transition: 'opacity 160ms' }}
            >
              {title}
            </span>
            <span>{end}</span>
          </div>
        </header>
      )}
      <main className={cx(s.main, tabs && s.tabs, foot != null && s.withFoot)}>
        {title && !bare ? (
          <div className={s.heading}>
            <h1 className="k-hero">{title}</h1>
            {sub ? <p className={s.sub}>{sub}</p> : null}
            <div ref={mark} />
          </div>
        ) : (
          <div ref={mark} />
        )}
        {children}
      </main>
      {foot ? (
        <div className={s.foot}>
          <div>{foot}</div>
        </div>
      ) : null}
    </div>
  )
}

/** A titled part of a screen. No box: spacing does the grouping. */
export function Section({
  title,
  link,
  children,
  gap,
}: {
  title?: ReactNode
  link?: { label: string; href?: string; onClick?: () => void }
  children: ReactNode
  gap?: number
}) {
  return (
    <section className={s.section} style={gap == null ? undefined : { gap }}>
      {title ? (
        <div className={s.sectionHead}>
          <h2 className="k-head">{title}</h2>
          {link ? (
            link.href ? (
              <UiLink href={link.href} className={s.link}>
                {link.label}
              </UiLink>
            ) : (
              <button type="button" className={s.link} onClick={link.onClick}>
                {link.label}
              </button>
            )
          ) : null}
        </div>
      ) : null}
      {children}
    </section>
  )
}

export function Panel({
  children,
  style,
  className,
}: {
  children: ReactNode
  style?: CSSProperties
  className?: string
}) {
  return (
    <div className={cx(s.panel, className)} style={style}>
      {children}
    </div>
  )
}

/** Rows that belong together. Give `inset` when rows start with a picture. */
export function List({
  children,
  inset,
  label,
}: {
  children: ReactNode
  inset?: number
  label?: string
}) {
  return (
    <div
      className={s.list}
      role="group"
      aria-label={label}
      style={inset ? ({ '--row-inset': `${inset}px` } as CSSProperties) : undefined}
    >
      {children}
    </div>
  )
}

export function Row({
  title,
  sub,
  lead,
  end,
  href,
  onClick,
  chevron,
  style,
  'aria-label': aria,
  'aria-pressed': pressed,
}: {
  title: ReactNode
  sub?: ReactNode
  lead?: ReactNode
  end?: ReactNode
  href?: string
  onClick?: () => void
  chevron?: boolean
  style?: CSSProperties
  'aria-label'?: string
  'aria-pressed'?: boolean
}) {
  const go = href || onClick
  const body = (
    <>
      {lead}
      <span className={s.rowText}>
        <span className={s.rowTitle}>{title}</span>
        {sub ? <span className={s.rowSub}>{sub}</span> : null}
      </span>
      {end != null || (go && chevron !== false) ? (
        <span className={s.rowEnd}>
          {end}
          {go && chevron !== false ? (
            <Icon name="chevronRight" size={18} stroke={2.2} className={s.chev} />
          ) : null}
        </span>
      ) : null}
    </>
  )
  if (href)
    return (
      <UiLink href={href} className={s.row} style={style} aria-label={aria}>
        {body}
      </UiLink>
    )
  if (onClick)
    return (
      <button
        type="button"
        className={s.row}
        style={style}
        onClick={onClick}
        aria-label={aria}
        aria-pressed={pressed}
      >
        {body}
      </button>
    )
  return (
    <div className={s.row} style={style}>
      {body}
    </div>
  )
}

/** Nothing here yet, and what to do about it. */
export function Empty({
  title,
  children,
  action,
}: {
  title: string
  children: ReactNode
  action?: ReactNode
}) {
  return (
    <div className={s.empty}>
      <h3 className="k-head">{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  )
}
