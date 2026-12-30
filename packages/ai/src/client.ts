/*
 * What the app needs from an AI, whoever provides it. Gemini (the person's own free key) and
 * ChatGPT (their own plan, signed in) both implement `AiClient`, so no screen knows which one
 * is answering.
 */

export type AiPart = { text: string } | { inline_data: { mime_type: string; data: string } }
export type AiContent = { role: 'user' | 'model'; parts: AiPart[] }
export type Provider = 'gemini' | 'chatgpt'

export type AiErrorKind =
  | 'no-key'
  | 'auth'
  | 'quota'
  /** The person's ChatGPT plan, or their limit for this app, is used up. */
  | 'limit'
  /** This ChatGPT account cannot be used in other apps. */
  | 'plan'
  | 'blocked'
  | 'timeout'
  | 'network'
  | 'server'
  | 'bad-output'

export class AiError extends Error {
  constructor(
    public kind: AiErrorKind,
    message: string,
    public status?: number,
  ) {
    super(message)
    this.name = 'AiError'
  }
}

const COPY: Record<Provider, Record<AiErrorKind, string>> = {
  gemini: {
    'no-key': 'Add your Gemini key in Settings to use this.',
    auth: 'Gemini did not accept the key. Check it in Settings.',
    quota: 'The free Gemini quota is used up for now. Try again in a little while.',
    limit: 'The free Gemini quota is used up for now. Try again in a little while.',
    plan: 'Gemini did not accept the key. Check it in Settings.',
    blocked: 'Gemini could not answer this one. Say it another way, or use a clearer photo.',
    timeout: 'Gemini took too long. Check your connection and try again.',
    network: 'No connection to Gemini. Your data is safe on the phone.',
    server: 'Gemini is having trouble. Try again shortly.',
    'bad-output': 'Gemini could not run this. Check the model name in Settings.',
  },
  chatgpt: {
    'no-key': 'Sign in with ChatGPT in Settings to use this.',
    auth: 'Your ChatGPT sign-in has ended. Sign in again in Settings.',
    quota: 'ChatGPT is busy. Try again in a minute.',
    limit: 'You have reached your ChatGPT usage limit. You can check it in ChatGPT settings.',
    plan: 'This ChatGPT account cannot be used in other apps. A free Gemini key works instead.',
    blocked: 'ChatGPT could not answer this one. Say it another way, or use a clearer photo.',
    timeout: 'ChatGPT took too long. Check your connection and try again.',
    network: 'No connection to ChatGPT. Your data is safe on the phone.',
    server: 'ChatGPT is having trouble. Try again shortly.',
    'bad-output': 'ChatGPT could not run this. Pick another model in Settings.',
  },
}
export const errorCopy = (kind: AiErrorKind, provider: Provider = 'gemini') => COPY[provider][kind]

export type FetchLike = (
  url: string,
  init: { method: string; headers: Record<string, string>; body?: string; signal?: AbortSignal },
) => Promise<{
  ok: boolean
  status: number
  json: () => Promise<unknown>
  text: () => Promise<string>
  body?: ReadableStream<Uint8Array> | null
}>

export interface GenerateRequest {
  model: string
  system?: string
  contents: AiContent[]
  /** JSON schema for structured output. */
  schema?: object
  temperature?: number
  maxOutputTokens?: number
  /** Optional reasoning effort ("low" keeps vision and JSON fast). */
  thinkingLevel?: 'minimal' | 'low' | 'medium' | 'high'
  /** How closely to look at pictures. Medium reads a plate and costs half as much as high. */
  imageDetail?: 'low' | 'medium' | 'high'
  /** Per-request timeout override in ms. */
  timeoutMs?: number
}

export interface AiClient {
  provider: Provider
  generate(req: GenerateRequest): Promise<string>
  generateJSON<T>(req: GenerateRequest & { schema: object }): Promise<T>
  stream(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<string>
  ping(model: string): Promise<boolean>
}

export const stripFence = (t: string) =>
  t
    .trim()
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/```\s*$/, '')
    .trim()

export function parseJSON<T>(text: string): T {
  try {
    return JSON.parse(stripFence(text)) as T
  } catch {
    throw new AiError('bad-output', 'invalid JSON')
  }
}

/** Turns whatever a fetch threw into one of our kinds. */
export function asAiError(e: unknown): AiError {
  if (e instanceof AiError) return e
  const msg = (e as Error)?.message ?? 'network error'
  if ((e as Error)?.name === 'AbortError' || /timeout|timed out/i.test(msg))
    return new AiError('timeout', 'timed out')
  return new AiError('network', msg)
}

/** The `data:` payloads of a server-sent-events answer, live when the body can be read live. */
export async function* sse(res: Awaited<ReturnType<FetchLike>>): AsyncGenerator<string> {
  const payload = (line: string) => {
    const l = line.trim()
    if (!l.startsWith('data:')) return null
    const d = l.slice(5).trim()
    return d && d !== '[DONE]' ? d : null
  }
  if (!res.body) {
    for (const line of (await res.text()).split('\n')) {
      const d = payload(line)
      if (d) yield d
    }
    return
  }
  const reader = res.body.getReader()
  const dec = new TextDecoder()
  let buf = ''
  try {
    while (true) {
      const { value, done } = await reader.read()
      buf += done ? dec.decode() : dec.decode(value, { stream: true })
      let i = buf.indexOf('\n')
      while (i >= 0) {
        const d = payload(buf.slice(0, i))
        buf = buf.slice(i + 1)
        if (d) yield d
        i = buf.indexOf('\n')
      }
      if (done) {
        const d = payload(buf)
        if (d) yield d
        return
      }
    }
  } finally {
    // Stops the download when the reader walks away early.
    reader.cancel().catch(() => {})
  }
}
