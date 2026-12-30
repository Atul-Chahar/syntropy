'use client'

import { Suspense } from 'react'
import { FindScreen } from '@/screens/food/Find'

export default function Page() {
  return (
    <Suspense>
      <FindScreen />
    </Suspense>
  )
}
