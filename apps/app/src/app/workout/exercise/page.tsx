'use client'

import { Suspense } from 'react'
import { GuideScreen } from '@/screens/train/Guide'

export default function Page() {
  return (
    <Suspense>
      <GuideScreen />
    </Suspense>
  )
}
