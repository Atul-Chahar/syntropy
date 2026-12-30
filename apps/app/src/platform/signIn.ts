'use client'

import { registerPlugin } from '@capacitor/core'
import { isNative } from './native'

/**
 * Small native plugin (android: SignInPlugin.java, ios: SignInPlugin.swift). `start` opens a
 * listener on 127.0.0.1 and gives its port; `open` shows the system browser and resolves with the
 * address it came back to, or with nothing when the browser was closed.
 */
interface SignInPlugin {
  start: () => Promise<{ port: number }>
  open: (o: { url: string }) => Promise<{ url?: string }>
  stop: () => Promise<void>
}
const Native = registerPlugin<SignInPlugin>('SignIn')

export const canSignIn = isNative

export async function openSignIn(
  address: (redirectUri: string) => Promise<string>,
): Promise<string | null> {
  if (!isNative()) throw new Error('ChatGPT sign-in works in the phone app')
  try {
    const { port } = await Native.start()
    const { url } = await Native.open({
      url: await address(`http://127.0.0.1:${port}/auth/callback`),
    })
    return url ?? null
  } finally {
    void Native.stop().catch(() => {})
  }
}
