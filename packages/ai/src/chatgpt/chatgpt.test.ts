import { beforeAll, describe, expect, it, vi } from 'vitest'
import type { FetchLike } from '../client'
import { type ChatGPTSession, createChatGPTAuth } from './auth'
import { createChatGPT } from './client'

const res = (status: number, body: unknown) => ({
  ok: status < 300,
  status,
  json: async () => body,
  text: async () => (typeof body === 'string' ? body : JSON.stringify(body)),
})
const events = (...e: object[]) => res(200, e.map((x) => `data: ${JSON.stringify(x)}\n\n`).join(''))
const delta = (t: string) => ({ type: 'response.output_text.delta', delta: t })
const DONE = { type: 'response.completed' }
const ask = { model: 'gpt-x', contents: [{ role: 'user' as const, parts: [{ text: 'hi' }] }] }

describe('ChatGPT client', () => {
  const make = (f: FetchLike) => createChatGPT({ getToken: async () => 'tok', fetch: f })

  it('sends only what this route accepts', async () => {
    const f = vi.fn<FetchLike>(async () => events(delta('ok'), DONE))
    await make(f).generate({
      ...ask,
      system: 'Be brief',
      temperature: 0.2,
      maxOutputTokens: 50,
      thinkingLevel: 'minimal',
      schema: { type: 'object' },
      contents: [
        {
          role: 'user',
          parts: [
            { inline_data: { mime_type: 'image/jpeg', data: 'AA' } },
            { text: 'What is it?' },
          ],
        },
        { role: 'model', parts: [{ text: 'Rice' }] },
      ],
    })
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://api.openai.com/v1/responses')
    expect(init.headers.authorization).toBe('Bearer tok')
    const body = JSON.parse(init.body!)
    expect(Object.keys(body).sort()).toEqual(
      ['input', 'instructions', 'model', 'reasoning', 'store', 'stream', 'text'].sort(),
    )
    expect(body.store).toBe(false)
    expect(body.stream).toBe(true)
    expect(body.input[0].content[0]).toMatchObject({
      type: 'input_image',
      image_url: 'data:image/jpeg;base64,AA',
    })
    expect(body.input[1]).toEqual({
      role: 'assistant',
      content: [{ type: 'output_text', text: 'Rice' }],
    })
  })

  it('does not take a cut-off answer for a whole one', async () => {
    const f = vi.fn<FetchLike>(async () => events(delta('half')))
    await expect(make(f).generate(ask)).rejects.toMatchObject({ kind: 'network' })
  })

  it('names a used-up plan, before and during an answer', async () => {
    const code = 'subscription_sharing_usage_limit_exceeded'
    await expect(
      make(async () => res(429, { error: { code, message: 'x' } })).generate(ask),
    ).rejects.toMatchObject({ kind: 'limit' })
    await expect(
      make(async () => events({ type: 'response.failed', response: { error: { code } } })).generate(
        ask,
      ),
    ).rejects.toMatchObject({ kind: 'limit' })
    await expect(
      make(async () => res(403, { detail: 'not here' })).generate(ask),
    ).rejects.toMatchObject({ kind: 'plan', message: 'not here' })
  })

  it('asks for a new token once when the old one is refused', async () => {
    const getToken = vi.fn(async (renew?: boolean) => (renew ? 'new' : 'old'))
    const f = vi.fn<FetchLike>(async (_u, i) =>
      i.headers.authorization === 'Bearer new' ? events(delta('ok'), DONE) : res(401, {}),
    )
    await expect(createChatGPT({ getToken, fetch: f }).generate(ask)).resolves.toBe('ok')
    expect(f).toHaveBeenCalledTimes(2)
  })

  it('asks for JSON in words when a model refuses the schema', async () => {
    const f = vi.fn<FetchLike>(async (_u, i) =>
      JSON.parse(i.body!).text
        ? res(400, {
            error: { code: 'subscription_sharing_unsupported_capability', param: 'text' },
          })
        : events(delta('{"a":1}'), DONE),
    )
    await expect(make(f).generateJSON({ ...ask, schema: { type: 'object' } })).resolves.toEqual({
      a: 1,
    })
  })

  it('lists the models meant to be shown', async () => {
    const f: FetchLike = async () =>
      res(200, {
        models: [
          { slug: 'a', display_name: 'A', visibility: 'list' },
          { slug: 'b', display_name: 'B', visibility: 'hide' },
        ],
      })
    await expect(make(f).models()).resolves.toEqual([{ slug: 'a', name: 'A' }])
  })
})

describe('Continue with ChatGPT', () => {
  const alg = {
    name: 'RSASSA-PKCS1-v1_5',
    hash: 'SHA-256',
    modulusLength: 2048,
    publicExponent: new Uint8Array([1, 0, 1]),
  }
  let keys: CryptoKeyPair
  let jwk: JsonWebKey
  beforeAll(async () => {
    keys = await crypto.subtle.generateKey(alg, true, ['sign', 'verify'])
    jwk = await crypto.subtle.exportKey('jwk', keys.publicKey)
  })
  const b64 = (o: object | ArrayBuffer) => {
    const bytes =
      o instanceof ArrayBuffer ? new Uint8Array(o) : new TextEncoder().encode(JSON.stringify(o))
    return btoa(String.fromCharCode(...bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '')
  }
  const idToken = async (claims: object) => {
    const head = `${b64({ alg: 'RS256', kid: 'k1' })}.${b64(claims)}`
    const sig = await crypto.subtle.sign(alg.name, keys.privateKey, new TextEncoder().encode(head))
    return `${head}.${b64(sig)}`
  }
  const T0 = 1_800_000_000_000
  const PLAN = 'openid email chatgpt.tokens.use.direct'

  function world(
    over: { scope?: string; claims?: object; callback?: Record<string, string> } = {},
  ) {
    let saved: ChatGPTSession | null = null
    let nonce = ''
    const asked: URL[] = []
    const posts: { url: string; body: URLSearchParams }[] = []
    const clock = { now: T0 }
    let refreshReply = () =>
      res(200, { access_token: 'at2', refresh_token: 'rt2', expires_in: 3600, scope: PLAN })
    const auth = createChatGPTAuth({
      appName: 'Syntropy',
      now: () => clock.now,
      store: {
        load: async () => saved,
        save: async (s) => {
          saved = s
        },
      },
      browser: async (make) => {
        const u = new URL(await make('http://127.0.0.1:5123/auth/callback'))
        asked.push(u)
        nonce = u.searchParams.get('nonce')!
        const back = new URLSearchParams({
          code: 'c1',
          state: u.searchParams.get('state')!,
          client_id: 'oaiapp_1',
          ...over.callback,
        })
        return `http://127.0.0.1:5123/auth/callback?${back}`
      },
      fetch: async (url, init) => {
        if (url.endsWith('jwks.json')) return res(200, { keys: [{ ...jwk, kid: 'k1' }] })
        const body = new URLSearchParams(init.body)
        posts.push({ url, body })
        if (url.endsWith('/revoke')) return res(200, '')
        if (body.get('grant_type') === 'refresh_token') return refreshReply()
        return res(200, {
          access_token: 'at1',
          refresh_token: 'rt1',
          expires_in: 3600,
          scope: over.scope ?? PLAN,
          id_token: await idToken({
            iss: 'https://auth.openai.com',
            aud: 'oaiapp_1',
            exp: T0 / 1000 + 600,
            sub: 'u1',
            email: 'a@example.com',
            nonce,
            ...over.claims,
          }),
        })
      },
    })
    return {
      auth,
      asked,
      posts,
      clock,
      session: () => saved,
      onRefresh: (f: typeof refreshReply) => {
        refreshReply = f
      },
    }
  }

  it('registers the first time and reuses the issued id afterwards', async () => {
    const w = world()
    await expect(w.auth.signIn()).resolves.toEqual({
      email: 'a@example.com',
      name: undefined,
      plan: true,
    })
    const first = w.asked[0].searchParams
    expect(first.get('client_id')).toBe('dynamic_agent_client')
    expect(first.get('agent_name_hint')).toBe('Syntropy')
    expect(first.get('code_challenge_method')).toBe('S256')
    expect(first.get('ext_agent_host_id')).toMatch(/^urn:uuid:/)
    expect(w.posts[0].body.get('client_id')).toBe('oaiapp_1')
    expect(w.posts[0].body.get('redirect_uri')).toBe('http://127.0.0.1:5123/auth/callback')

    await w.auth.signIn()
    const second = w.asked[1].searchParams
    expect(second.get('client_id')).toBe('oaiapp_1')
    expect(second.get('agent_name_hint')).toBeNull()
    expect(second.get('login_hint')).toBe('a@example.com')
    expect(second.get('ext_agent_host_id')).toBe(first.get('ext_agent_host_id'))
  })

  it('refuses a callback or an ID token that is not for this attempt', async () => {
    await expect(world({ callback: { state: 'other' } }).auth.signIn()).rejects.toMatchObject({
      kind: 'failed',
    })
    await expect(
      world({ callback: { error: 'access_denied' } }).auth.signIn(),
    ).rejects.toMatchObject({ kind: 'cancelled' })
    for (const claims of [{ aud: 'x' }, { iss: 'x' }, { nonce: 'x' }, { exp: 1 }]) {
      const w = world({ claims })
      await expect(w.auth.signIn()).rejects.toMatchObject({ kind: 'failed' })
      expect(w.session()?.access).toBeUndefined()
    }
  })

  it('says so when plan usage was not allowed, and never hands out that token', async () => {
    const w = world({ scope: 'openid email' })
    await expect(w.auth.signIn()).rejects.toMatchObject({ kind: 'no-plan' })
    await expect(w.auth.token()).resolves.toBeNull()
  })

  it('renews once for many callers and keeps the replacement', async () => {
    const w = world()
    await w.auth.signIn()
    await expect(w.auth.token()).resolves.toBe('at1')
    w.clock.now += 3600_000
    const all = await Promise.all([w.auth.token(), w.auth.token(), w.auth.token()])
    expect(all).toEqual(['at2', 'at2', 'at2'])
    expect(w.posts.filter((p) => p.body.get('grant_type') === 'refresh_token')).toHaveLength(1)
    expect(w.session()?.refresh).toBe('rt2')
  })

  it('forgets a dead sign-in but not one that only failed to connect', async () => {
    const w = world()
    await w.auth.signIn()
    w.clock.now += 3600_000
    w.onRefresh(() => res(503, {}))
    await expect(w.auth.token()).rejects.toMatchObject({ kind: 'network' })
    expect(w.session()?.refresh).toBe('rt1')
    w.onRefresh(() => res(400, { error: 'refresh_token_expired' }))
    await expect(w.auth.token()).resolves.toBeNull()
    expect(w.session()?.refresh).toBeUndefined()
  })

  it('signs out here and at OpenAI, and keeps the registration', async () => {
    const w = world()
    await w.auth.signIn()
    await expect(w.auth.signOut()).resolves.toBe(true)
    expect(w.posts.at(-1)?.body.get('token')).toBe('rt1')
    expect(w.session()).toEqual({ hostId: expect.any(String), clientId: 'oaiapp_1' })
    await expect(w.auth.account()).resolves.toBeNull()
  })
})
