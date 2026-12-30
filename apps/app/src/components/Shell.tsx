'use client'

import { App } from '@capacitor/app'
import { type LinkLikeProps, Toasts, UiLinkProvider } from '@syntropy/ui/kit'
import { MotionConfig, motion } from 'motion/react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { type ReactNode, useEffect, useRef } from 'react'
import { warmCoach } from '@/coach/Coach3D'
import { loadSeed } from '@/lib/seed'
import { applyTheme, watchTheme } from '@/lib/theme'
import { useWidgetSync } from '@/lib/widgetSync'
import { isDemoBuild, isNative } from '@/platform/native'
import { createChannels } from '@/platform/notifications'
import { TalkSheet } from '@/screens/talk/TalkSheet'
import { hydrateStores, useProfile, useUi } from '@/stores'
import { Nav, tabFor } from './Nav'
import { UnlockGate } from './UnlockGate'

function NextLink({ href, ...rest }: LinkLikeProps) {
  return <Link href={href} {...rest} />
}

const OPEN_ROUTES = [
  '/welcome',
  '/signup',
  '/signup/lock',
  '/onboarding/body',
  '/onboarding/eating',
  '/onboarding/training',
  '/plan/preview',
  '/goal',
]
const norm = (p: string) => p.replace(/\/+$/, '') || '/'
const depth = (p: string) => (tabFor(p) ? 0 : p.split('/').length)

export function Shell({ children }: { children: ReactNode }) {
  const path = norm(usePathname() || '/')
  const router = useRouter()
  const hydrated = useUi((s) => s.hydrated)
  const toastMsg = useUi((s) => s.toast)
  const dismiss = useUi((s) => s.dismissToast)
  const onboarded = useProfile((s) => s.onboarded)
  const started = useRef(false)

  // Deeper pages come in from the right and leave to the right; tabs just change.
  const was = useRef({ path, dir: 0 })
  if (was.current.path !== path) {
    const d = depth(path) - depth(was.current.path)
    const tabs = tabFor(path) && tabFor(was.current.path)
    was.current = { path, dir: tabs ? 0 : d < 0 ? -1 : 1 }
  }

  useEffect(() => {
    if (started.current) return
    started.current = true
    applyTheme()
    void (async () => {
      if (isNative()) document.documentElement.classList.add('sy-native')
      await hydrateStores()
      if (isDemoBuild && !useProfile.getState().onboarded) loadSeed()
      // Demo builds expose the stores for the screenshot scripts.
      if (isDemoBuild) Object.assign(window, { __sy: await import('@/stores') })
      useUi.getState().set({ hydrated: true })
      void createChannels()
      void warmCoach()
    })()
  }, [])
  useEffect(watchTheme, [])

  // First run goes to Welcome.
  useEffect(() => {
    if (hydrated && !onboarded && !OPEN_ROUTES.includes(path)) router.replace('/welcome/')
  }, [hydrated, onboarded, path, router])

  // Android back button: close what is open, go back, or leave the app from a tab.
  useEffect(() => {
    if (!isNative()) return
    const sub = App.addListener('backButton', ({ canGoBack }) => {
      if (useUi.getState().talk) return useUi.getState().set({ talk: null })
      if (document.querySelector('[role="dialog"]'))
        return void window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
      if (tabFor(window.location.pathname) === 'today' || !canGoBack) void App.exitApp()
      else router.back()
    })
    const ROUTES: Record<string, string> = {
      scan: '/scan/',
      food: '/food/',
      plan: '/plan/',
      workout: '/workout/',
      coach: '/coach/',
      run: '/run/',
    }
    const openUrl = (url?: string) => {
      const m = url?.match(/^syntropy:\/\/([a-z]+)/)
      if (m?.[1] === 'talk') useUi.getState().set({ talk: { mode: 'voice' } })
      else if (m && ROUTES[m[1]]) router.push(ROUTES[m[1]])
    }
    void App.getLaunchUrl().then((r) => openUrl(r?.url))
    const deep = App.addListener('appUrlOpen', ({ url }) => openUrl(url))
    const pause = App.addListener('pause', () => {
      if (useProfile.getState().lockEnabled) useUi.getState().set({ unlocked: false })
    })
    return () => {
      void sub.then((s) => s.remove())
      void pause.then((s) => s.remove())
      void deep.then((s) => s.remove())
    }
  }, [router])

  useWidgetSync()

  const tab = tabFor(path)
  const { dir } = was.current
  return (
    <MotionConfig reducedMotion="user">
      <UiLinkProvider link={NextLink}>
        {hydrated ? (
          <UnlockGate path={path}>
            <motion.div
              key={path}
              initial={{ opacity: 0, x: dir * 44 }}
              animate={{ opacity: 1, x: 0, transitionEnd: { transform: 'none' } }}
              transition={{
                x: { type: 'spring', bounce: 0, duration: 0.34 },
                opacity: { duration: 0.16 },
              }}
            >
              {children}
            </motion.div>
            {tab ? <Nav active={tab} /> : null}
            {onboarded ? <TalkSheet /> : null}
          </UnlockGate>
        ) : (
          <div style={{ minHeight: '100dvh' }} />
        )}
        <Toasts toast={toastMsg} onDismiss={dismiss} />
      </UiLinkProvider>
    </MotionConfig>
  )
}
