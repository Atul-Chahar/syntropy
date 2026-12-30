'use client'

import type { CSSProperties, ReactNode, Ref } from 'react'
import { Icon, type IconName } from '../icons/Icon'
import { cx, UiLink } from '../link'
import s from './Button.module.css'

type Kind = 'solid' | 'soft' | 'plain' | 'coach' | 'surface' | 'danger'

export type ButtonProps = {
  children?: ReactNode
  kind?: Kind
  size?: 's' | 'm' | 'l'
  icon?: IconName
  iconSize?: number
  after?: IconName
  block?: boolean
  grow?: boolean
  busy?: boolean
  href?: string
  onClick?: () => void
  type?: 'button' | 'submit'
  disabled?: boolean
  className?: string
  style?: CSSProperties
  ref?: Ref<HTMLButtonElement>
  'aria-label'?: string
  'aria-pressed'?: boolean
  'aria-expanded'?: boolean
}

export function Button({
  children,
  kind = 'soft',
  size = 'm',
  icon,
  iconSize,
  after,
  block,
  grow,
  busy,
  href,
  onClick,
  type = 'button',
  disabled,
  className,
  style,
  ref,
  ...aria
}: ButtonProps) {
  const cls = cx(
    s.btn,
    size !== 'm' && s[size],
    kind !== 'soft' && s[kind],
    block && s.block,
    grow && s.grow,
    className,
  )
  const px = iconSize ?? (size === 's' ? 17 : 20)
  const body = (
    <>
      {busy ? <span className={s.spin} aria-hidden="true" /> : null}
      {icon && !busy ? <Icon name={icon} size={px} stroke={2} /> : null}
      {children}
      {after ? <Icon name={after} size={px} stroke={2} /> : null}
    </>
  )
  if (href && !disabled)
    return (
      <UiLink
        href={href}
        className={cls}
        style={style}
        aria-label={aria['aria-label']}
        onClick={onClick}
      >
        {body}
      </UiLink>
    )
  return (
    <button
      ref={ref}
      type={type}
      className={cls}
      style={style}
      onClick={onClick}
      disabled={disabled}
      data-busy={busy || undefined}
      {...aria}
    >
      {body}
    </button>
  )
}

/** A round 44 px button that is only an icon. */
export function RoundButton({
  icon,
  label,
  iconSize = 22,
  className,
  ...rest
}: Omit<ButtonProps, 'children' | 'icon' | 'aria-label'> & { icon: IconName; label: string }) {
  return (
    <Button
      {...rest}
      icon={icon}
      iconSize={iconSize}
      aria-label={label}
      className={cx(s.round, className)}
    />
  )
}
