'use client'

import { SecureStorage } from '@aparajita/capacitor-secure-storage'
import type { ChatGPTSession } from '@syntropy/ai'
import { isNative } from './native'

/*
 * The Gemini key and the ChatGPT sign-in live in the phone's own secure storage (Android Keystore,
 * iOS Keychain) and nowhere else:
 * never in a store, an export, a log or the bundle. On the web (development and the demo)
 * it falls back to sessionStorage, which dies with the tab.
 */
const KEY = 'gemini-api-key'

export async function getApiKey(): Promise<string | null> {
  if (typeof window === 'undefined') return null
  try {
    if (isNative()) return ((await SecureStorage.get(KEY)) as string | null) ?? null
    return window.sessionStorage.getItem(`sy:${KEY}`)
  } catch {
    return null
  }
}

export async function setApiKey(value: string): Promise<void> {
  const v = value.trim()
  if (isNative()) await SecureStorage.set(KEY, v)
  else window.sessionStorage.setItem(`sy:${KEY}`, v)
}

export async function clearApiKey(): Promise<void> {
  if (isNative()) await SecureStorage.remove(KEY)
  else window.sessionStorage.removeItem(`sy:${KEY}`)
}

export const maskKey = (k: string) => (k.length > 10 ? `${k.slice(0, 4)}…${k.slice(-4)}` : '••••')

const CHATGPT = 'chatgpt-session'

export async function loadChatGPT(): Promise<ChatGPTSession | null> {
  if (typeof window === 'undefined') return null
  try {
    const v = isNative()
      ? ((await SecureStorage.get(CHATGPT)) as string | null)
      : window.sessionStorage.getItem(`sy:${CHATGPT}`)
    return v ? (JSON.parse(v) as ChatGPTSession) : null
  } catch {
    return null
  }
}

export async function saveChatGPT(s: ChatGPTSession): Promise<void> {
  const v = JSON.stringify(s)
  if (isNative()) await SecureStorage.set(CHATGPT, v)
  else window.sessionStorage.setItem(`sy:${CHATGPT}`, v)
}
