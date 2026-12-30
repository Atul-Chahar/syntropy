/*
 * ChatGPT over the public Responses API, paid for by the person's own ChatGPT plan.
 * https://developers.openai.com/siwc/token-sharing-open-source/models-and-inference
 *
 * This route streams only, stores nothing, and refuses several everyday settings (temperature,
 * max_output_tokens and more), so none of those are ever sent.
 */
import {
  type AiClient,
  AiError,
  type AiErrorKind,
  asAiError,
  type FetchLike,
  type GenerateRequest,
  parseJSON,
  sse,
} from '../client'

export interface ChatGPTOptions {
  /** The current access token. `renew` asks for a new one after the old one was refused. */
  getToken: (renew?: boolean) => Promise<string | null | undefined>
  fetch?: FetchLike
  timeoutMs?: number
  baseUrl?: string
}

export type ChatGPTModel = { slug: string; name: string }

const BASE = 'https://api.openai.com/v1'
export const CHATGPT_USAGE_URL = 'https://chatgpt.com/settings/usage'

type Input = { role: 'user' | 'assistant'; content: object[] }

function inputOf(req: GenerateRequest): Input[] {
  return req.contents.map((c) => {
    const role = c.role === 'model' ? 'assistant' : 'user'
    return {
      role,
      content: c.parts.map((p) => {
        if ('text' in p)
          return { type: role === 'assistant' ? 'output_text' : 'input_text', text: p.text }
        const url = `data:${p.inline_data.mime_type};base64,${p.inline_data.data}`
        return p.inline_data.mime_type.startsWith('image/')
          ? {
              type: 'input_image',
              image_url: url,
              detail: req.imageDetail === 'low' ? 'low' : 'auto',
            }
          : { type: 'input_file', filename: 'file.pdf', file_data: url }
      }),
    }
  })
}

/** `plain` asks for JSON in words instead of with a schema, for a model that refuses one. */
function bodyOf(req: GenerateRequest, plain = false) {
  const words =
    plain && req.schema
      ? `\n\nAnswer with one JSON object and nothing else. It must match this JSON schema:\n${JSON.stringify(req.schema)}`
      : ''
  return JSON.stringify({
    model: req.model,
    instructions: `${req.system ?? 'You are a helpful assistant.'}${words}`,
    input: inputOf(req),
    store: false,
    stream: true,
    ...(!plain && req.thinkingLevel
      ? { reasoning: { effort: req.thinkingLevel === 'minimal' ? 'low' : req.thinkingLevel } }
      : {}),
    ...(!plain && req.schema
      ? {
          text: {
            format: { type: 'json_schema', name: 'answer', schema: req.schema, strict: false },
          },
        }
      : {}),
  })
}

const LIMIT = 'subscription_sharing_usage_limit_exceeded'
const NOT_ALLOWED = new Set([
  'subscription_sharing_user_not_eligible',
  'subscription_sharing_route_not_supported',
  'chatpass_v2_scope_not_authorized',
  'chatpass_v2_invalid_authorization_context',
])

function kindOf(status: number | undefined, code: string | undefined): AiErrorKind {
  if (code === LIMIT) return 'limit'
  if (code && NOT_ALLOWED.has(code)) return 'plan'
  if (status === 401) return 'auth'
  if (status === 403) return 'plan'
  if (status === 429 || code === 'rate_limit_exceeded') return 'quota'
  if (status === 400 || status === 404) return 'bad-output'
  return 'server'
}

/** Errors come either as `{error:{code,message}}` or, before a stream opens, `{detail}`. */
async function errorFrom(res: { status: number; text: () => Promise<string> }): Promise<AiError> {
  let msg = `HTTP ${res.status}`
  let code: string | undefined
  try {
    const j = JSON.parse(await res.text()) as {
      error?: { message?: string; code?: string; param?: string }
      detail?: unknown
    }
    code = j.error?.code
    msg =
      [code, j.error?.param, j.error?.message].filter(Boolean).join(': ') ||
      (typeof j.detail === 'string' ? j.detail : msg)
  } catch {}
  return new AiError(kindOf(res.status, code), msg, res.status)
}

type StreamEvent = {
  type: string
  delta?: string
  code?: string
  message?: string
  response?: {
    error?: { code?: string; message?: string } | null
    incomplete_details?: { reason?: string } | null
  }
}

export function createChatGPT(
  opts: ChatGPTOptions,
): AiClient & { models: () => Promise<ChatGPTModel[]> } {
  const doFetch: FetchLike = opts.fetch ?? ((url, init) => fetch(url, init))
  const base = opts.baseUrl ?? BASE
  const timeoutMs = opts.timeoutMs ?? 40000

  /** A request with the token, repeated once with a new token when the old one is refused. */
  async function authed(path: string, init: Omit<Parameters<FetchLike>[1], 'headers'>) {
    const go = async (renew: boolean) => {
      const token = await opts.getToken(renew)
      if (!token) throw new AiError('no-key', 'signed out')
      return doFetch(`${base}${path}`, {
        ...init,
        headers: {
          authorization: `Bearer ${token}`,
          ...(init.body ? { 'content-type': 'application/json' } : {}),
        },
      })
    }
    const res = await go(false)
    return res.status === 401 ? go(true) : res
  }

  async function open(req: GenerateRequest, signal?: AbortSignal) {
    const post = (plain: boolean) =>
      authed('/responses', { method: 'POST', body: bodyOf(req, plain), signal })
    const res = await post(false)
    if (res.ok) return res
    const err = await errorFrom(res)
    if (err.status !== 400 || !(req.schema || req.thinkingLevel)) throw err
    const again = await post(true)
    if (!again.ok) throw await errorFrom(again)
    return again
  }

  async function* raw(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<string> {
    let done = false
    for await (const d of sse(await open(req, signal))) {
      const ev = JSON.parse(d) as StreamEvent
      if (ev.type === 'response.output_text.delta' && ev.delta) yield ev.delta
      else if (ev.type === 'response.completed') {
        done = true
        break
      } else if (ev.type === 'response.incomplete')
        throw new AiError('blocked', ev.response?.incomplete_details?.reason ?? 'incomplete')
      else if (ev.type === 'response.failed' || ev.type === 'error') {
        const code = ev.response?.error?.code ?? ev.code
        throw new AiError(kindOf(undefined, code), code ?? ev.message ?? 'failed')
      }
    }
    // Text that stops without this event was cut off, and must not pass for a whole answer.
    if (!done) throw new AiError('network', 'the answer was cut off')
  }

  async function once(req: GenerateRequest): Promise<string> {
    const ctrl = new AbortController()
    const timer = setTimeout(() => ctrl.abort(), req.timeoutMs ?? timeoutMs)
    try {
      let out = ''
      for await (const t of raw(req, ctrl.signal)) out += t
      return out
    } catch (e) {
      throw asAiError(e)
    } finally {
      clearTimeout(timer)
    }
  }

  async function generate(req: GenerateRequest): Promise<string> {
    try {
      return await once(req)
    } catch (e) {
      if (!(e instanceof AiError) || !['network', 'server'].includes(e.kind)) throw e
      await new Promise((r) => setTimeout(r, 800))
      return once(req)
    }
  }

  async function* stream(req: GenerateRequest, signal?: AbortSignal): AsyncGenerator<string> {
    try {
      yield* raw(req, signal)
    } catch (e) {
      if (signal?.aborted) return
      throw asAiError(e)
    }
  }

  /** The models this account may use, in OpenAI's own order. */
  async function models(): Promise<ChatGPTModel[]> {
    try {
      const res = await authed('/models', { method: 'GET' })
      if (!res.ok) throw await errorFrom(res)
      const j = (await res.json()) as {
        models?: { slug?: string; display_name?: string; visibility?: string }[]
      }
      return (j.models ?? []).flatMap((m) =>
        m.slug && m.visibility === 'list' ? [{ slug: m.slug, name: m.display_name ?? m.slug }] : [],
      )
    } catch (e) {
      throw asAiError(e)
    }
  }

  return {
    provider: 'chatgpt',
    generate,
    generateJSON: async <T>(req: GenerateRequest & { schema: object }) =>
      parseJSON<T>(await generate(req)),
    stream,
    ping: async (model) =>
      /ok/i.test(
        await generate({
          model,
          contents: [{ role: 'user', parts: [{ text: 'Reply with the single word: ok' }] }],
        }),
      ),
    models,
  }
}
