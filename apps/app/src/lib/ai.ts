'use client'

import {
  type AiClient,
  AiError,
  type AiErrorKind,
  createChatGPT,
  createGemini,
  errorCopy,
} from '@syntropy/ai'
import { aiFetch } from '@/platform/http'
import { isDemoBuild } from '@/platform/native'
import { getApiKey } from '@/platform/secrets'
import { toast, useSettings } from '@/stores'
import { chatgptToken } from './chatgpt'
import { demoAi } from './demoAi'

/** What a request is for; each has its own Gemini model. ChatGPT uses one model for all. */
export type Job = 'vision' | 'chat' | 'text'

export const gemini = createGemini({ getKey: getApiKey, fetch: aiFetch, timeoutMs: 25000 })
export const chatgpt = createChatGPT({
  getToken: chatgptToken,
  fetch: aiFetch,
  timeoutMs: 45000,
})

export type Ai = { client: AiClient; model: string }

/** Who can answer this, best first. Empty when nothing is set up. */
async function options(job: Job): Promise<Ai[]> {
  const s = useSettings.getState()
  const out: Ai[] = []
  if (await getApiKey()) {
    out.push({ client: gemini, model: s.models[job] })
    // The larger model is busy now and then; the small one is better than no answer.
    if (job === 'vision' && s.models.text !== s.models.vision)
      out.push({ client: gemini, model: s.models.text })
  }
  if (s.hasChatGPT) {
    const model = s.chatgptModel ?? (await pickModel())
    if (model) out[s.prefer === 'chatgpt' ? 'unshift' : 'push']({ client: chatgpt, model })
  }
  if (!out.length && isDemoBuild) out.push({ client: demoAi, model: 'demo' })
  return out
}

/** ChatGPT accounts see different models, so the list comes from OpenAI and its first is used. */
async function pickModel(): Promise<string | null> {
  const known = useSettings.getState().chatgptModels
  if (known.length) return known[0].slug
  try {
    const list = await chatgpt.models()
    useSettings.getState().set({ chatgptModels: list })
    return list[0]?.slug ?? null
  } catch {
    return null
  }
}

export type AiFail = 'no-key' | 'cap' | 'offline' | AiErrorKind

export const hasAi = () => {
  const s = useSettings.getState()
  return s.hasKey || s.hasChatGPT || isDemoBuild
}

export const GATE_COPY = {
  'no-key': 'Connect ChatGPT or add a free Gemini key, and I can answer this.',
  cap: 'That is today’s AI limit. It starts again at midnight, or raise it in settings.',
  offline: 'You are offline. Logging still works; I need a connection to think about this one.',
}

export type AiResult<T> =
  | { ok: true; value: T; provider: AiClient['provider'] }
  | { ok: false; message: string; kind: AiFail; provider?: AiClient['provider']; detail?: string }

const TRY_NEXT: AiErrorKind[] = ['server', 'quota', 'limit', 'plan', 'timeout', 'auth', 'no-key']

/** Runs an AI task: checks the connection and the daily cap, and moves on if one is busy. */
export async function withAi<T>(job: Job, task: (ai: Ai) => Promise<T>): Promise<AiResult<T>> {
  const gate = (kind: keyof typeof GATE_COPY) => ({
    ok: false as const,
    message: GATE_COPY[kind],
    kind,
  })
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return gate('offline')
  const list = await options(job)
  if (!list.length) return gate('no-key')
  if (useSettings.getState().remaining() <= 0) return gate('cap')
  useSettings.getState().countUse()
  let last: AiResult<T> = gate('no-key')
  for (const [i, ai] of list.entries()) {
    try {
      return { ok: true, value: await task(ai), provider: ai.client.provider }
    } catch (e) {
      const kind = e instanceof AiError ? e.kind : 'network'
      const detail = e instanceof Error ? e.message : String(e)
      console.warn('[Syntropy AI]', ai.client.provider, kind, detail)
      const provider = ai.client.provider
      // What went wrong with the first choice is what the person needs to hear about.
      if (i === 0) last = { ok: false, message: errorCopy(kind, provider), kind, provider, detail }
      if (!TRY_NEXT.includes(kind)) break
    }
  }
  return last
}

export const aiToast = (message: string) => toast(message, { icon: 'sparkle' })
