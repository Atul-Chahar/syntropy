'use client'

import { SpeechRecognition } from '@capacitor-community/speech-recognition'
import { isNative } from './native'

/*
 * Speech to text by the phone itself (Google's or Apple's own recogniser), so talking costs no
 * AI and starts at once. On the web it uses the browser's recogniser where there is one.
 */

export type EndReason = 'done' | 'silent' | 'denied' | 'unavailable'
export interface Listener {
  /** Everything heard since listening started. Called again and again while the person talks. */
  onText: (text: string) => void
  onEnd: (why: EndReason) => void
}
export interface Listening {
  /** Stop and keep what was heard. */
  stop: () => void
  /** Stop and forget. */
  cancel: () => void
}

type WebRecognition = {
  lang: string
  continuous: boolean
  interimResults: boolean
  onresult: (e: {
    results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>
  }) => void
  onerror: (e: { error: string }) => void
  onend: () => void
  start: () => void
  stop: () => void
  abort: () => void
}
const WebSpeech = () =>
  (window as unknown as { webkitSpeechRecognition?: new () => WebRecognition })
    .webkitSpeechRecognition

/** Food is read in English; Indian English knows "roti" and "paneer". */
export const speechLang = (indian: boolean) => {
  const l = navigator.language || 'en-US'
  return indian || !l.startsWith('en') ? 'en-IN' : l
}

export async function canListen(): Promise<boolean> {
  if (isNative())
    return SpeechRecognition.available()
      .then((r) => r.available)
      .catch(() => false)
  return !!WebSpeech()
}

const NOTHING_SAID = 9000

export async function listen(lang: string, on: Listener): Promise<Listening> {
  let over = false
  let heard = ''
  let quiet: ReturnType<typeof setTimeout> | undefined
  let release = () => {}
  const end = (why?: EndReason) => {
    if (over) return
    over = true
    clearTimeout(quiet)
    release()
    on.onEnd(why ?? (heard ? 'done' : 'silent'))
  }
  const text = (t: string) => {
    if (over || !t.trim()) return
    heard = t.trim()
    clearTimeout(quiet)
    on.onText(heard)
  }

  if (!isNative()) {
    const Rec = WebSpeech()
    if (!Rec) {
      end('unavailable')
      return { stop() {}, cancel() {} }
    }
    const r = new Rec()
    r.lang = lang
    r.continuous = false
    r.interimResults = true
    r.onresult = (e) => text(Array.from(e.results, (x) => x[0].transcript).join(' '))
    r.onerror = (e) =>
      end(e.error === 'not-allowed' ? 'denied' : e.error === 'network' ? 'unavailable' : undefined)
    r.onend = () => end()
    release = () => r.abort()
    r.start()
    return {
      stop: () => r.stop(),
      cancel: () => {
        over = true
        r.abort()
      },
    }
  }

  try {
    if (!(await SpeechRecognition.available()).available) {
      end('unavailable')
      return { stop() {}, cancel() {} }
    }
    let p = await SpeechRecognition.checkPermissions()
    if (p.speechRecognition !== 'granted') p = await SpeechRecognition.requestPermissions()
    if (p.speechRecognition !== 'granted') {
      end('denied')
      return { stop() {}, cancel() {} }
    }
    const subs = [
      await SpeechRecognition.addListener('partialResults', (d) => text(d.matches?.[0] ?? '')),
      // The last, best result arrives a moment after the recogniser says it has stopped.
      await SpeechRecognition.addListener('listeningState', (d) => {
        if (d.status === 'stopped') quiet = setTimeout(end, 700)
      }),
    ]
    release = () => {
      for (const s of subs) void s.remove()
    }
    quiet = setTimeout(() => {
      void SpeechRecognition.stop().catch(() => {})
      end('silent')
    }, NOTHING_SAID)
    await SpeechRecognition.start({
      language: lang,
      maxResults: 1,
      partialResults: true,
      popup: false,
    })
  } catch {
    end('unavailable')
  }
  // On Android `stop` never answers, so nothing here waits for it.
  return {
    stop: () => {
      void SpeechRecognition.stop().catch(() => {})
      clearTimeout(quiet)
      quiet = setTimeout(end, 900)
    },
    cancel: () => {
      over = true
      clearTimeout(quiet)
      release()
      void SpeechRecognition.stop().catch(() => {})
    },
  }
}
