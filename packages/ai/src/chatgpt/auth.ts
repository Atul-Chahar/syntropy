/*
 * "Continue with ChatGPT" for an app with no server: a public OAuth client that registers itself
 * the first time, signs in through the system browser and comes back to a listener on 127.0.0.1.
 * https://developers.openai.com/siwc/token-sharing-open-source/sign-in
 *
 * Tokens only ever pass through `store` (the phone's secure storage). They are never logged, put
 * in a URL or kept in app state.
 */
import type { FetchLike } from '../client'

const AUTH = 'https://auth.openai.com'
const AUTHORIZE = `${AUTH}/api/accounts/authorize`
const TOKEN = `${AUTH}/api/accounts/oauth/token`
const REVOKE = `${AUTH}/api/accounts/oauth/revoke`
const JWKS = `${AUTH}/.well-known/jwks.json`
const RESOURCE = 'https://api.openai.com/v1'
const FIRST_TIME = 'dynamic_agent_client'
const PLAN_SCOPE = 'chatgpt.tokens.use.direct'
const SCOPES = `openid profile email offline_access resource.invoke ${PLAN_SCOPE}`

export interface ChatGPTSession {
  /** This install, as OpenAI knows it. Kept after signing out. */
  hostId: string
  /** The client id issued at the first sign-in. Kept after signing out. */
  clientId?: string
  sub?: string
  email?: string
  name?: string
  idToken?: string
  access?: string
  refresh?: string
  /** Epoch ms. */
  expiresAt?: number
  scopes?: string[]
}

export type AuthErrorKind =
  /** The person closed the browser or said no. */
  | 'cancelled'
  /** Signed in, but did not allow the app to use the plan. */
  | 'no-plan'
  | 'expired'
  | 'network'
  | 'failed'

export class ChatGPTAuthError extends Error {
  constructor(
    public kind: AuthErrorKind,
    message: string,
  ) {
    super(message)
    this.name = 'ChatGPTAuthError'
  }
}

export interface AuthDeps {
  store: {
    load: () => Promise<ChatGPTSession | null>
    save: (s: ChatGPTSession) => Promise<void>
  }
  fetch: FetchLike
  /**
   * Starts a listener on 127.0.0.1, builds the address with its port, opens the system browser
   * and resolves with the full callback URL. Resolves null when the browser is closed.
   */
  browser: (url: (redirectUri: string) => Promise<string>) => Promise<string | null>
  appName: string
  now?: () => number
  crypto?: Crypto
}

export type Account = { email?: string; name?: string; plan: boolean }

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '')
const unb64url = (s: string) =>
  Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0))
const text = (s: string) => new TextEncoder().encode(s)
const form = (o: Record<string, string | undefined>) =>
  new URLSearchParams(
    Object.entries(o).filter((e): e is [string, string] => e[1] !== undefined),
  ).toString()

/** Codes after which a refresh token will never work again. */
const DEAD = new Set([
  'invalid_grant',
  'invalid_refresh_token',
  'token_expired',
  'refresh_token_expired',
  'refresh_token_invalidated',
  'refresh_token_reused',
])

type TokenResponse = {
  access_token?: string
  refresh_token?: string
  id_token?: string
  expires_in?: number
  scope?: string
}
type Claims = {
  iss?: string
  aud?: string | string[]
  exp?: number
  nonce?: string
  sub?: string
  email?: string
  name?: string
}

export function createChatGPTAuth(deps: AuthDeps) {
  const now = deps.now ?? Date.now
  const c = deps.crypto ?? globalThis.crypto
  const random = (n = 32) => b64url(c.getRandomValues(new Uint8Array(n)))
  let refreshing: Promise<string | null> | null = null

  async function post(url: string, body: Record<string, string | undefined>) {
    let res: Awaited<ReturnType<FetchLike>>
    try {
      res = await deps.fetch(url, {
        method: 'POST',
        headers: {
          'content-type': 'application/x-www-form-urlencoded',
          accept: 'application/json',
        },
        body: form(body),
      })
    } catch (e) {
      throw new ChatGPTAuthError('network', (e as Error)?.message ?? 'network error')
    }
    const raw = await res.text()
    let json: TokenResponse & { error?: string | { code?: string }; code?: string } = {}
    try {
      json = raw ? JSON.parse(raw) : {}
    } catch {}
    const code = typeof json.error === 'string' ? json.error : (json.error?.code ?? json.code)
    return { ok: res.ok, status: res.status, json, code }
  }

  async function verify(idToken: string, clientId: string, nonce: string): Promise<Claims> {
    const bad = (why: string) => new ChatGPTAuthError('failed', `ID token: ${why}`)
    const [h, p, s] = idToken.split('.')
    if (!h || !p || !s) throw bad('unreadable')
    const read = <T>(part: string) => JSON.parse(new TextDecoder().decode(unb64url(part))) as T
    const head = read<{ kid?: string; alg?: string }>(h)
    if (head.alg !== 'RS256') throw bad(`unexpected ${head.alg}`)
    let keys: (JsonWebKey & { kid?: string })[]
    try {
      const res = await deps.fetch(JWKS, { method: 'GET', headers: {} })
      keys = ((await res.json()) as { keys: typeof keys }).keys
    } catch (e) {
      throw new ChatGPTAuthError('network', (e as Error)?.message ?? 'network error')
    }
    const jwk = keys?.find((k) => k.kid === head.kid)
    if (!jwk) throw bad('unknown key')
    const alg = { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }
    const key = await c.subtle.importKey('jwk', jwk, alg, false, ['verify'])
    if (!(await c.subtle.verify(alg.name, key, unb64url(s), text(`${h}.${p}`))))
      throw bad('wrong signature')
    const claims = read<Claims>(p)
    if (claims.iss !== AUTH) throw bad('wrong issuer')
    if (![claims.aud].flat().includes(clientId)) throw bad('wrong audience')
    if (!claims.exp || claims.exp * 1000 < now() - 60_000) throw bad('expired')
    if (claims.nonce !== nonce) throw bad('wrong nonce')
    if (!claims.sub) throw bad('no subject')
    return claims
  }

  const fill = (t: TokenResponse): Partial<ChatGPTSession> => ({
    access: t.access_token,
    refresh: t.refresh_token,
    expiresAt: now() + (t.expires_in ?? 3600) * 1000,
    ...(t.scope ? { scopes: t.scope.split(/\s+/) } : {}),
    ...(t.id_token ? { idToken: t.id_token } : {}),
  })

  const accountOf = (s: ChatGPTSession | null): Account | null =>
    s?.access || s?.refresh
      ? { email: s.email, name: s.name, plan: !!s.scopes?.includes(PLAN_SCOPE) }
      : null

  /** Opens the browser and signs in. The first time, this also registers the app. */
  async function signIn(
    opts: { askAgain?: boolean; otherAccount?: boolean } = {},
  ): Promise<Account> {
    let saved: ChatGPTSession = (await deps.store.load()) ?? {
      hostId: `urn:uuid:${c.randomUUID()}`,
    }
    // A registration belongs to one account, so another account starts a new one.
    if (opts.otherAccount) saved = { hostId: saved.hostId }
    else await deps.store.save(saved)
    const known = saved.clientId
    const state = random()
    const nonce = random()
    const verifier = random(48)
    const challenge = b64url(new Uint8Array(await c.subtle.digest('SHA-256', text(verifier))))
    let redirectUri = ''
    const back = await deps.browser(async (uri) => {
      redirectUri = uri
      return `${AUTHORIZE}?${form({
        client_id: known ?? FIRST_TIME,
        agent_name_hint: known ? undefined : deps.appName,
        ext_agent_host_id: saved.hostId,
        id_token_hint: known ? saved.idToken : undefined,
        login_hint: known ? saved.email : undefined,
        response_type: 'code',
        redirect_uri: uri,
        scope: SCOPES,
        resource: RESOURCE,
        state,
        nonce,
        code_challenge: challenge,
        code_challenge_method: 'S256',
        prompt: opts.askAgain ? 'consent' : undefined,
      })}`
    })
    if (!back) throw new ChatGPTAuthError('cancelled', 'closed')
    const q = new URL(back).searchParams
    if (q.get('state') !== state) throw new ChatGPTAuthError('failed', 'state does not match')
    const error = q.get('error')
    if (error) throw new ChatGPTAuthError(error === 'access_denied' ? 'cancelled' : 'failed', error)
    const issued = q.get('client_id')
    if (known && issued && issued !== known)
      throw new ChatGPTAuthError('failed', 'a different registration came back')
    const clientId = known ?? issued
    const code = q.get('code')
    if (!clientId || clientId === FIRST_TIME || !code)
      throw new ChatGPTAuthError('failed', 'registration is incomplete')
    // Keep the registration even if the exchange fails, so the next try does not register again.
    await deps.store.save({ ...saved, clientId })

    const r = await post(TOKEN, {
      grant_type: 'authorization_code',
      client_id: clientId,
      code,
      code_verifier: verifier,
      redirect_uri: redirectUri,
      resource: RESOURCE,
    })
    if (!r.ok || !r.json.access_token || !r.json.id_token)
      throw new ChatGPTAuthError('failed', r.code ?? `HTTP ${r.status}`)
    const claims = await verify(r.json.id_token, clientId, nonce)
    if (saved.sub && saved.sub !== claims.sub)
      throw new ChatGPTAuthError('failed', 'a different account came back')
    const next: ChatGPTSession = {
      ...saved,
      clientId,
      ...fill(r.json),
      sub: claims.sub,
      email: claims.email,
      name: claims.name,
    }
    await deps.store.save(next)
    const account = accountOf(next)
    if (!account?.plan) throw new ChatGPTAuthError('no-plan', 'plan usage was not allowed')
    return account
  }

  async function renew(): Promise<string | null> {
    const s = await deps.store.load()
    if (!s?.refresh || !s.clientId) return null
    const r = await post(TOKEN, {
      grant_type: 'refresh_token',
      client_id: s.clientId,
      refresh_token: s.refresh,
      resource: RESOURCE,
    })
    if (r.ok && r.json.access_token) {
      // The old refresh token is dead now, so both new tokens are saved in one write.
      const next = { ...s, ...fill(r.json), refresh: r.json.refresh_token ?? s.refresh }
      await deps.store.save(next)
      return next.access ?? null
    }
    if (r.code && DEAD.has(r.code)) {
      await deps.store.save({ ...s, access: undefined, refresh: undefined, expiresAt: undefined })
      return null
    }
    throw new ChatGPTAuthError(r.status >= 500 ? 'network' : 'failed', r.code ?? `HTTP ${r.status}`)
  }

  /** A token that is good for at least another minute, or null when signed out. */
  async function token(force = false): Promise<string | null> {
    if (refreshing) return refreshing
    const s = await deps.store.load()
    if (!s?.access && !s?.refresh) return null
    if (!s.scopes?.includes(PLAN_SCOPE)) return null
    if (!force && s.access && (s.expiresAt ?? 0) > now() + 60_000) return s.access
    refreshing ??= renew().finally(() => {
      refreshing = null
    })
    return refreshing
  }

  /** Signs out here and at OpenAI. False when OpenAI could not be told. */
  async function signOut(): Promise<boolean> {
    const s = await deps.store.load()
    if (!s) return true
    await deps.store.save({ hostId: s.hostId, clientId: s.clientId })
    if (!s.refresh || !s.clientId) return true
    for (let i = 0; i < 2; i++) {
      try {
        const r = await post(REVOKE, {
          token: s.refresh,
          token_type_hint: 'refresh_token',
          client_id: s.clientId,
        })
        if (r.ok) return true
        if (r.status < 500) return false
      } catch {}
    }
    return false
  }

  return {
    signIn,
    signOut,
    token,
    account: async () => accountOf(await deps.store.load()),
  }
}

export type ChatGPTAuth = ReturnType<typeof createChatGPTAuth>
