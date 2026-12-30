'use client'

import { Suspense } from 'react'
import { LiftRecordsScreen } from '@/screens/you/Records'

export default function Page() {
  return (
    <Suspense>
      <LiftRecordsScreen />
    </Suspense>
  )
}
