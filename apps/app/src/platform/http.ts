'use client'

import { CapacitorHttp } from '@capacitor/core'
import type { FetchLike } from '@syntropy/ai'
import { isNative } from './native'

function abortPromise(signal?: AbortSignal): Promise<never> {
  return new Promise((_, reject) => {
    const err = () => new DOMException('Aborted', 'AbortError')
    if (signal?.aborted) return reject(err())
    signal?.addEventListener('abort', () => reject(err()), { once: true })
  })
}

async function nativeRequest(url: string, init: Parameters<FetchLike>[1]) {
  const req = CapacitorHttp.request({
    url,
    method: init.method,
    headers: init.headers,
    // A form body goes through as text; JSON as an object, which is what the bridge expects.
    data:
      init.body && init.headers['content-type']?.includes('json')
        ? JSON.parse(init.body)
        : init.body,
    responseType: 'json',
    connectTimeout: 20000,
    readTimeout: 45000,
  })
  const res = init.signal ? await Promise.race([req, abortPromise(init.signal)]) : await req
  const data = res.data as unknown
  return {
    ok: res.status >= 200 && res.status < 300,
    status: res.status,
    json: async () => (typeof data === 'string' ? JSON.parse(data) : data),
    text: async () => (typeof data === 'string' ? data : data == null ? '' : JSON.stringify(data)),
  }
}

/** The native client hands over a whole body at once, so it is no use for a streamed answer. */
const streams = (url: string, init: Parameters<FetchLike>[1]) =>
  url.includes('alt=sse') || !!init.body?.includes('"stream":true')

/**
 * Fetch for the AI services. Prefers WebView `window.fetch` (Chromium HTTP/2, Happy Eyeballs, AbortSignal,
 * and zero bridge serialization overhead for meal photos); falls back to native `CapacitorHttp`
 * only if WebView fetch hits a TypeError (e.g. CORS on a custom endpoint).
 */
export const aiFetch: FetchLike = async (url, init) => {
  try {
    return await window.fetch(url, init)
  } catch (e) {
    if (isNative() && !streams(url, init) && e instanceof TypeError) {
      return nativeRequest(url, init)
    }
    throw e
  }
}
