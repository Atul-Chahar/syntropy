/*
 * Minimal Gemini REST client used on the phone. The key is read at call time from the
 * platform's secure storage and travels only in the `x-goog-api-key` header.
 */

import {
  type AiClient,
  type AiContent,
  AiError,
  type AiErrorKind,
  type AiPart,
  asAiError,
  type FetchLike,
  type GenerateRequest,
  parseJSON,
  sse,
} from '../client'

export type { FetchLike, GenerateRequest }
export type GeminiPart = AiPart
export type GeminiContent = AiContent
export { AiError as GeminiError }

export interface GeminiOptions {
  getKey: () => Promise<string | null | undefined>
  fetch?: FetchLike
  /** Non-streaming fetch used on Android (CapacitorHttp avoids CORS). Defaults to `fetch`. */
  timeoutMs?: number
  baseUrl?: string
}

const BASE = 'https://generativelanguage.googleapis.com/v1beta'

/** `plain` leaves out everything a model may refuse, for the second try after a 400. */
function bodyOf(req: GenerateRequest, plain = false) {
  const flash3 = /^gemini-3\./i.test(req.model) && !/lite/i.test(req.model)
  // The full Flash models have no "minimal"; the Lite ones already default to it.
  const level = req.thinkingLevel === 'minimal' ? 'low' : req.thinkingLevel
  const hasImage = req.contents.some((c) => c.parts.some((p) => 'inline_data' in p))
  return JSON.stringify({
    ...(req.system ? { systemInstruction: { parts: [{ text: req.system }] } } : {}),
    contents: req.contents,
    generationConfig: {
      temperature: req.temperature ?? 0.4,
      ...(req.maxOutputTokens ? { maxOutputTokens: req.maxOutputTokens } : {}),
      ...(!plain && level && flash3 ? { thinkingConfig: { thinkingLevel: level } } : {}),
      ...(!plain && req.imageDetail && hasImage
        ? { mediaResolution: `MEDIA_RESOLUTION_${req.imageDetail.toUpperCase()}` }
        : {}),
      ...(req.schema
        ? { responseMimeType: 'application/json', responseJsonSchema: req.schema }
        : {}),
    },
  })
}
const hasExtras = (req: GenerateRequest) => bodyOf(req) !== bodyOf(req, true)

function kindForStatus(status: number): AiErrorKind {
  if (status === 400 || status === 401 || status === 403) return 'auth'
  if (status === 429) return 'quota'
  if (status === 404) return 'bad-output'
  return 'server'
}

async function errorFrom(res: { status: number; text: () => Promise<string> }): Promise<AiError> {
  let msg = `HTTP ${res.status}`
  try {
    const t = await res.text()
    const j = JSON.parse(t) as { error?: { message?: string; status?: string } }
    msg = j.error?.message ?? msg
    // A bad key comes back as 400 INVALID_ARGUMENT with "API key not valid".
    if (res.status === 400 && !/api key/i.test(msg))
      return new AiError('bad-output', msg, res.status)
  } catch {}
  return new AiError(kindForStatus(res.status), msg, res.status)
}

type Candidate = { content?: { parts?: { text?: string }[] }; finishReason?: string }
type GenResponse = { candidates?: Candidate[]; promptFeedback?: { blockReason?: string } }

function textOf(data: GenResponse): string {
  const cand = data.candidates?.[0]
  if (!cand) throw new AiError('blocked', data.promptFeedback?.blockReason ?? 'no candidates')
  if (cand.finishReason && !['STOP', 'MAX_TOKENS'].includes(cand.finishReason)) {
    throw new AiError('blocked', `stopped: ${cand.finishReason}`)
  }
  return (cand.content?.parts ?? []).map((p) => p.text ?? '').join('')
}

export function createGemini(opts: GeminiOptions): AiClient {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init))
  const base = opts.baseUrl ?? BASE
  const timeoutMs = opts.timeoutMs ?? 25000

  async function key() {
    const k = (await opts.getKey())?.trim()
    if (!k) throw new AiError('no-key', 'no API key')
    return k
  }

  /** Sends the request, and once more without the optional settings if the model refuses them. */
  async function send(req: GenerateRequest, method: string, signal?: AbortSignal) {
    const k = await key()
    const post = (plain: boolean) =>
      doFetch(`${base}/models/${encodeURIComponent(req.model)}:${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': k },
        body: bodyOf(req, plain),
        signal,
      })
    const res = await post(false)
    if (res.ok) return res
    const err = await errorFrom(res)
    if (err.status !== 400 || err.kind === 'auth' || !hasExtras(req)) throw err
    const again = await post(true)
    if (!again.ok) throw await errorFrom(again)
    return again
  }

  async function once(req: GenerateRequest): Promise<string> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), req.timeoutMs ?? timeoutMs)
    try {
      const res = await send(req, 'generateContent', ctrl.signal)
      return textOf((await res.json()) as GenResponse)
    } catch (e) {
      throw asAiError(e)
    } finally {
      clearTimeout(timer)
    }
  }

  /** One retry with brief backoff on network blips, 5xx, and short timeouts. */
  async function generate(req: GenerateRequest): Promise<string> {
    const limit = req.timeoutMs ?? timeoutMs
    try {
      return await once(req)
    } catch (e) {
      if (
        e instanceof AiError &&
        (['network', 'server'].includes(e.kind) || (e.kind === 'timeout' && limit <= 25000))
      ) {
        if (e.kind === 'server') await new Promise((r) => setTimeout(r, 800))
        return once(req)
      }
      throw e
    }
  }

  const generateJSON = async <T>(req: GenerateRequest & { schema: object }) =>
    parseJSON<T>(await generate(req))

  /** Text as it is written. Ends quietly when `signal` is aborted. */
  async function* stream(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<string> {
    try {
      const res = await send(req, 'streamGenerateContent?alt=sse', signal)
      for await (const d of sse(res)) {
        const chunk = textOf(JSON.parse(d) as GenResponse)
        if (chunk) yield chunk
      }
    } catch (e) {
      if (signal?.aborted) return
      throw asAiError(e)
    }
  }

  /** Cheap round trip used by "Test connection". */
  async function ping(model: string): Promise<boolean> {
    const t = await generate({
      model,
      contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }],
      temperature: 0,
      maxOutputTokens: 8,
    })
    return /ok/i.test(t)
  }

  return { provider: 'gemini', generate, generateJSON, stream, ping }
}

export type Gemini = AiClient
