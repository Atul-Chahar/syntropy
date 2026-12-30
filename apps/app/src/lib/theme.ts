'use client'

import { useSyncExternalStore } from 'react'

export type ThemeChoice = 'system' | 'light' | 'dark'
const KEY = 'sy-theme'
const subs = new Set<() => void>()

const media = () => matchMedia('(prefers-color-scheme: dark)')

export const themeChoice = (): ThemeChoice => {
  try {
    return (localStorage.getItem(KEY) as ThemeChoice) || 'system'
  } catch {
    return 'system'
  }
}

export const resolved = (c = themeChoice()): 'light' | 'dark' =>
  c === 'system' ? (media().matches ? 'dark' : 'light') : c

export function applyTheme() {
  const t = resolved()
  document.documentElement.dataset.theme = t
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute('content', t === 'dark' ? '#000000' : '#f2f3f5')
  for (const f of subs) f()
}

export function setTheme(c: ThemeChoice) {
  try {
    localStorage.setItem(KEY, c)
  } catch {}
  applyTheme()
}

export function watchTheme() {
  const m = media()
  m.addEventListener('change', applyTheme)
  return () => m.removeEventListener('change', applyTheme)
}

/** The theme on screen now. */
export const useTheme = () =>
  useSyncExternalStore(
    (f) => {
      subs.add(f)
      return () => subs.delete(f)
    },
    () => (document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'),
    () => 'light' as const,
  )

/** Runs before first paint, so the screen never flashes the wrong ground. */
export const THEME_SCRIPT = `try{var c=localStorage.getItem('${KEY}')||'system';document.documentElement.dataset.theme=c==='system'?(matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light'):c}catch(e){document.documentElement.dataset.theme='light'}`
