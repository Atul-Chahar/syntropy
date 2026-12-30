'use client'

import { Capacitor, registerPlugin } from '@capacitor/core'
import { Geolocation } from '@capacitor/geolocation'
import { isNative } from './native'

/*
 * Positions during a run. Android: a small service of our own (RunService.java) that keeps the
 * GPS on with the screen off and holds the readings until we fetch them. Elsewhere: the
 * system's position watch, which only works while the app is open.
 */

export interface GpsFix {
  lat: number
  lng: number
  accuracy: number
  time: number
}
export type GpsState = 'ok' | 'denied' | 'off' | 'unavailable'

interface RunTracker {
  start: () => Promise<{ state: GpsState }>
  take: () => Promise<{ fixes: GpsFix[]; running: boolean }>
  stop: () => Promise<void>
}
const Native = registerPlugin<RunTracker>('RunTracker')
const android = () => isNative() && Capacitor.getPlatform() === 'android'

/** Whether a run goes on being measured when the phone is locked. */
export const tracksLocked = android

export async function startGps(
  onFixes: (f: GpsFix[]) => void,
  onEnd: (why: GpsState) => void,
): Promise<{ state: GpsState; stop: () => void; detach: () => void }> {
  if (android()) {
    const { state } = await Native.start().catch(() => ({ state: 'unavailable' as const }))
    let idle = 0
    const pull = async () => {
      const r = await Native.take().catch(() => null)
      if (r?.fixes.length) onFixes(r.fixes)
      // The service ends by itself when the permission is taken away.
      if (r && !r.running && ++idle === 3) onEnd('unavailable')
      if (r?.running) idle = 0
    }
    const timer = state === 'ok' ? setInterval(pull, 1500) : undefined
    const detach = () => clearInterval(timer)
    return {
      state,
      detach,
      stop: () => {
        detach()
        void Native.stop().catch(() => {})
      },
    }
  }
  try {
    if (isNative()) {
      const p = await Geolocation.requestPermissions({ permissions: ['location'] })
      if (p.location !== 'granted') return { state: 'denied', stop() {}, detach() {} }
    }
    const id = await Geolocation.watchPosition(
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 0 },
      (p, e) => {
        if (p)
          onFixes([
            {
              lat: p.coords.latitude,
              lng: p.coords.longitude,
              accuracy: p.coords.accuracy,
              time: p.timestamp,
            },
          ])
        else if (e && /denied|permission/i.test(String((e as Error).message ?? e))) onEnd('denied')
      },
    )
    const stop = () => void Geolocation.clearWatch({ id }).catch(() => {})
    return { state: 'ok', stop, detach: stop }
  } catch {
    return { state: 'unavailable', stop() {}, detach() {} }
  }
}

/** Keeps the screen on while a run is in front. */
export async function stayAwake(): Promise<() => void> {
  const lock = await navigator.wakeLock?.request('screen').catch(() => null)
  return () => void lock?.release().catch(() => {})
}
