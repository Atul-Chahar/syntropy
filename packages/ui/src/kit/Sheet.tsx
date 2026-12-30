'use client'

import { AnimatePresence, animate, motion, useDragControls, useMotionValue } from 'motion/react'
import { type ReactNode, useEffect, useId, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from '../icons/Icon'
import { RoundButton } from './Button'
import { project, quick, settle } from './motion'
import s from './Sheet.module.css'

/** A sheet that follows the finger, and closes where a flick would have taken it. */
export function Sheet({
  open,
  onClose,
  title,
  hideTitle,
  foot,
  children,
}: {
  open: boolean
  onClose: () => void
  title: string
  hideTitle?: boolean
  foot?: ReactNode
  children: ReactNode
}) {
  // It sits above everything, the tab bar included, but keeps the light or dark it came from.
  const here = useRef<HTMLSpanElement>(null)
  const [theme, setTheme] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  useEffect(() => {
    if (!open) return
    const own = here.current?.closest<HTMLElement>('[data-theme]')
    setTheme(own && own !== document.documentElement ? (own.dataset.theme ?? null) : null)
    setReady(true)
  }, [open])
  return (
    <>
      <span ref={here} hidden />
      {ready
        ? createPortal(
            <AnimatePresence>
              {open ? (
                <SheetBody
                  onClose={onClose}
                  title={title}
                  hideTitle={hideTitle}
                  foot={foot}
                  theme={theme}
                >
                  {children}
                </SheetBody>
              ) : null}
            </AnimatePresence>,
            document.body,
          )
        : null}
    </>
  )
}

function SheetBody({
  onClose,
  title,
  hideTitle,
  foot,
  theme,
  children,
}: {
  onClose: () => void
  title: string
  hideTitle?: boolean
  foot?: ReactNode
  theme: string | null
  children: ReactNode
}) {
  const id = useId()
  const drag = useDragControls()
  const panel = useRef<HTMLDivElement>(null)
  const y = useMotionValue(0)
  const close = useRef(onClose)
  close.current = onClose

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    window.addEventListener('keydown', onKey)
    const prev = document.activeElement as HTMLElement | null
    panel.current?.focus({ preventScroll: true })
    const scroll = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = scroll
      prev?.focus?.({ preventScroll: true })
    }
  }, [])

  return (
    <div className={s.root} data-theme={theme ?? undefined}>
      <motion.div
        aria-hidden="true"
        className={s.scrim}
        onClick={onClose}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0 }}
        transition={{ duration: 0.22 }}
      />
      <motion.div
        ref={panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
        className={s.sheet}
        style={{ y }}
        drag="y"
        dragControls={drag}
        dragListener={false}
        dragConstraints={{ top: 0, bottom: 0 }}
        dragElastic={{ top: 0.08, bottom: 1 }}
        dragMomentum={false}
        onDragEnd={(_, i) => {
          const h = panel.current?.offsetHeight ?? 500
          if (i.offset.y + project(i.velocity.y, 0.99) > h * 0.42) onClose()
          else animate(y, 0, { ...settle, velocity: i.velocity.y })
        }}
        initial={{ y: '100%' }}
        animate={{ y: 0 }}
        exit={{ y: '100%' }}
        transition={settle}
      >
        <div className={s.grab} onPointerDown={(e) => drag.start(e)}>
          <span />
        </div>
        {hideTitle ? (
          <h2 id={id} className="k-sr">
            {title}
          </h2>
        ) : (
          <div className={s.head} onPointerDown={(e) => drag.start(e)}>
            <h2 id={id} className="k-title">
              {title}
            </h2>
            <RoundButton icon="close" iconSize={20} label="Close" onClick={onClose} />
          </div>
        )}
        <div className={s.body}>{children}</div>
        {foot ? <div className={s.foot}>{foot}</div> : null}
      </motion.div>
    </div>
  )
}

export type Toast = {
  id: number
  text: string
  icon?: IconName
  action?: { label: string; run: () => void }
}

/** Short news at the top of the screen, away from the thumb. */
export function Toasts({ toast, onDismiss }: { toast: Toast | null; onDismiss: () => void }) {
  return (
    <div className={s.toasts} aria-live="polite">
      <AnimatePresence mode="popLayout">
        {toast ? (
          <motion.div
            key={toast.id}
            className={s.toast}
            initial={{ y: -70, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -70, opacity: 0 }}
            transition={quick}
            drag="y"
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 1, bottom: 0.1 }}
            onDragEnd={(_, i) => i.offset.y < -16 && onDismiss()}
          >
            {toast.icon ? <Icon name={toast.icon} size={19} stroke={2.2} /> : null}
            <span>{toast.text}</span>
            {toast.action ? (
              <button
                type="button"
                className={s.toastAct}
                onClick={() => {
                  toast.action?.run()
                  onDismiss()
                }}
              >
                {toast.action.label}
              </button>
            ) : null}
          </motion.div>
        ) : null}
      </AnimatePresence>
    </div>
  )
}
