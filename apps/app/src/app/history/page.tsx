'use client'

import { Suspense } from 'react'
import { HistoryScreen } from '@/screens/train/History'

export default function Page() {
  return (
    <Suspense>
      <HistoryScreen />
    </Suspense>
  )
}
