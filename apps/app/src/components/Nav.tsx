'use client'

import { Icon, type IconName } from '@syntropy/ui/kit'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { CoachFace } from '@/coach/CoachFace'
import { elapsed, setsProgress } from '@/lib/training'
import { useNow } from '@/lib/useNow'
import { tap } from '@/platform/haptics'
import { useTraining, useUi } from '@/stores'
import s from './Nav.module.css'

export type TabKey = 'today' | 'train' | 'food' | 'you'

const TABS: { key: TabKey; href: string; label: string; icon: IconName }[] = [
  { key: 'today', href: '/', label: 'Today', icon: 'today' },
  { key: 'train', href: '/plan/', label: 'Train', icon: 'dumbbell' },
  { key: 'food', href: '/food/', label: 'Food', icon: 'bowl' },
  { key: 'you', href: '/progress/', label: 'You', icon: 'person' },
]

export function tabFor(path: string): TabKey | null {
  const p = path.replace(/\/+$/, '') || '/'
  return (
    ({ '/': 'today', '/plan': 'train', '/food': 'food', '/progress': 'you' } as const)[p] ?? null
  )
}

/** Four places, and the coach in the middle: tap to talk, about anything. */
export function Nav({ active }: { active: TabKey }) {
  const talk = useUi((u) => u.talk)
  const item = (t: (typeof TABS)[number]) => (
    <Link
      key={t.key}
      href={t.href}
      className={s.tab}
      aria-current={t.key === active ? 'page' : undefined}
      onClick={tap}
    >
      <Icon name={t.icon} size={23} stroke={2} />
      {t.label}
    </Link>
  )
  return (
    <>
      <LiveSession />
      <nav aria-label="Main" className={s.nav}>
        {TABS.slice(0, 2).map(item)}
        <button
          type="button"
          className={s.coach}
          aria-label="Talk to your coach"
          onClick={() => {
            tap()
            useUi.getState().set({ talk: { mode: 'voice' } })
          }}
        >
          <CoachFace size={72} mood={talk ? 'listen' : 'open'} />
        </button>
        {TABS.slice(2).map(item)}
      </nav>
    </>
  )
}

/** A session left running stays one tap away. */
function LiveSession() {
  const A = useTraining((t) => t.S.active)
  const router = useRouter()
  useNow(A ? 1000 : 60000)
  if (!A) return null
  const p = setsProgress(A)
  return (
    <button
      type="button"
      className={s.live}
      style={{ border: 0, font: 'inherit', width: 'calc(100% - 28px)', cursor: 'pointer' }}
      onClick={() => router.push('/workout/')}
    >
      <span className="k-clip" style={{ flex: 1, textAlign: 'left', fontWeight: 620 }}>
        {A.name}
      </span>
      <span style={{ fontVariantNumeric: 'tabular-nums', opacity: 0.75 }}>
        {p.done} of {p.total} sets, {elapsed(A)}
      </span>
      <Icon name="chevronRight" size={20} stroke={2.2} />
    </button>
  )
}
