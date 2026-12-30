'use client'

import { Suspense } from 'react'
import { RecordsScreen } from '@/screens/you/Records'

export default function Page() {
  return (
    <Suspense>
      <RecordsScreen />
    </Suspense>
  )
}
