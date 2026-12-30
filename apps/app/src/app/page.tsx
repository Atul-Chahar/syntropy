'use client'

import { Suspense } from 'react'
import { TodayScreen } from '@/screens/today/Today'

export default function Page() {
  return (
    <Suspense>
      <TodayScreen />
    </Suspense>
  )
}
