'use client'

import { Icon, RoundButton } from '@syntropy/ui/kit'
import { useEffect, useRef, useState } from 'react'
import { useDictation } from '@/lib/useDictation'
import s from './AskBar.module.css'

/** One line to say or type what you want. Speaking sends it when you stop. */
export function AskBar({
  onAsk,
  busy,
  placeholder,
  label,
}: {
  onAsk: (text: string) => void
  busy?: boolean
  placeholder: string
  label: string
}) {
  const [text, setText] = useState('')
  const box = useRef<HTMLTextAreaElement>(null)
  const send = (t: string) => {
    if (!t.trim() || busy) return
    setText('')
    onAsk(t.trim())
  }
  const mic = useDictation(text, setText, send)
  // biome-ignore lint/correctness/useExhaustiveDependencies: the box grows with what is in it
  useEffect(() => {
    const el = box.current
    if (!el) return
    el.style.height = '0'
    el.style.height = `${Math.min(120, el.scrollHeight)}px`
  }, [text])
  const typed = text.trim() && !mic.on
  return (
    <form
      className={s.bar}
      data-on={mic.on}
      onSubmit={(e) => {
        e.preventDefault()
        send(text)
      }}
    >
      <textarea
        ref={box}
        rows={1}
        aria-label={label}
        placeholder={mic.on ? 'I am listening' : placeholder}
        value={text}
        onChange={(e) => setText(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault()
            send(text)
          }
        }}
      />
      {busy ? (
        <span className={s.wait} role="status" aria-label="Working on it">
          <Icon name="loop" size={20} />
        </span>
      ) : (
        <RoundButton
          kind="coach"
          icon={typed ? 'arrowUp' : mic.on ? 'stop' : 'mic'}
          iconSize={21}
          type={typed ? 'submit' : 'button'}
          label={typed ? 'Send' : mic.on ? 'Stop listening' : 'Say it'}
          onClick={typed ? undefined : () => void mic.toggle()}
        />
      )}
    </form>
  )
}

/** What was asked, and what the coach made of it. */
export function Asked({ you, coach }: { you?: string; coach?: string }) {
  return you ? (
    <div className={s.asked}>
      <p className={s.you}>{you}</p>
      {coach ? <p className={s.coach}>{coach}</p> : null}
    </div>
  ) : null
}
