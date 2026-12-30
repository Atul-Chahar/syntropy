'use client'

import { Suspense } from 'react'
import { RunScreen } from '@/screens/training/Run'

export default function Page() {
  return (
    <Suspense>
      <RunScreen />
    </Suspense>
  )
}
