'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { thud } from '@/platform/haptics'
import { type EndReason, type Listening, listen, speechLang } from '@/platform/speech'
import { toast, useProfile } from '@/stores'

const SAY: Record<Exclude<EndReason, 'done'>, string> = {
  silent: 'I did not hear anything',
  denied: 'Allow the microphone for Syntropy in your phone’s settings',
  unavailable: 'This phone cannot turn speech into text right now',
}

/** Speaking into a text field: adds what is said after what is there. */
export function useDictation(
  text: string,
  setText: (t: string) => void,
  onDone?: (t: string) => void,
) {
  const [on, setOn] = useState(false)
  const mic = useRef<Listening | null>(null)
  const done = useRef(onDone)
  done.current = onDone
  const indian = useProfile((p) => p.cuisine) !== 'global'
  useEffect(() => () => mic.current?.cancel(), [])
  const toggle = useCallback(async () => {
    if (mic.current) return mic.current.stop()
    thud()
    setOn(true)
    let all = text.trim()
    const had = all
    mic.current = await listen(speechLang(indian), {
      onText: (t) => {
        all = had ? `${had} ${t}` : t
        setText(all)
      },
      onEnd: (why) => {
        mic.current = null
        setOn(false)
        if (why === 'done') done.current?.(all)
        else toast(SAY[why], { icon: 'mic' })
      },
    })
  }, [text, setText, indian])
  return { on, toggle }
}
