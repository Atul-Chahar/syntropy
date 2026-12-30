'use client'

import { Suspense } from 'react'
import { TrainScreen } from '@/screens/train/Train'

export default function Page() {
  return (
    <Suspense>
      <TrainScreen />
    </Suspense>
  )
}
