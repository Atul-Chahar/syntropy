'use client'

import type { Toast as ToastMessage } from '@syntropy/ui/kit'
import { create } from 'zustand'

type UiStore = {
  hydrated: boolean
  unlocked: boolean
  toast: ToastMessage | null
  rest: { endsAt: number; total: number; label: string } | null
  /** The talk sheet: closed, or open and either listening or typing. */
  talk: {
    mode: 'voice' | 'type'
    seed?: string
    hint?: 'food' | 'plan'
    date?: string
    add?: boolean
  } | null
  /** Something to ask the coach as soon as the chat opens. */
  ask: { text: string; photo?: string } | null
  showToast: (text: string, opts?: Omit<ToastMessage, 'id' | 'text'>) => void
  dismissToast: () => void
  setRest: (r: UiStore['rest']) => void
  set: (p: Partial<Pick<UiStore, 'hydrated' | 'unlocked' | 'talk' | 'ask'>>) => void
}

let n = 0
let timer: ReturnType<typeof setTimeout> | undefined

export const useUi = create<UiStore>((set) => ({
  hydrated: false,
  unlocked: false,
  toast: null,
  rest: null,
  talk: null,
  ask: null,
  showToast: (text, opts) => {
    clearTimeout(timer)
    set({ toast: { id: ++n, text, ...opts } })
    timer = setTimeout(() => set({ toast: null }), opts?.action ? 6000 : 2800)
  },
  dismissToast: () => set({ toast: null }),
  setRest: (rest) => set({ rest }),
  set: (p) => set(p),
}))

export const toast = (text: string, opts?: Omit<ToastMessage, 'id' | 'text'>) =>
  useUi.getState().showToast(text, opts)
