'use client'

import { ChatGPTAuthError, createChatGPTAuth } from '@syntropy/ai'
import { aiFetch } from '@/platform/http'
import { loadChatGPT, saveChatGPT } from '@/platform/secrets'
import { openSignIn } from '@/platform/signIn'
import { useSettings } from '@/stores'

export const chatgptAuth = createChatGPTAuth({
  appName: 'Syntropy',
  store: { load: loadChatGPT, save: saveChatGPT },
  fetch: aiFetch,
  browser: openSignIn,
})

export async function chatgptToken(renew?: boolean): Promise<string | null> {
  const t = await chatgptAuth.token(renew)
  if (!t) useSettings.getState().set({ hasChatGPT: false })
  return t
}

export const SIGN_IN_COPY: Record<ChatGPTAuthError['kind'], string> = {
  cancelled: 'Sign-in was closed before it finished. Nothing changed.',
  'no-plan':
    'You are signed in, but ChatGPT did not let Syntropy use your plan. Try again and allow it, or use a Gemini key.',
  expired: 'Your ChatGPT sign-in has ended. Sign in again.',
  network: 'Could not reach ChatGPT. Check your connection and try again.',
  failed: 'ChatGPT sign-in did not finish. Try again.',
}

/** Null when it worked, else what to tell the person. */
export async function signInWithChatGPT(
  opts?: Parameters<typeof chatgptAuth.signIn>[0],
): Promise<string | null> {
  try {
    await chatgptAuth.signIn(opts)
    useSettings.getState().set({ hasChatGPT: true, chatgptModels: [], chatgptModel: null })
    return null
  } catch (e) {
    const kind = e instanceof ChatGPTAuthError ? e.kind : 'failed'
    console.warn('[ChatGPT sign-in]', kind, (e as Error)?.message)
    return SIGN_IN_COPY[kind]
  }
}
