'use client'

import { Suspense } from 'react'
import { BuilderScreen } from '@/screens/train/Builder'

export default function Page() {
  return (
    <Suspense>
      <BuilderScreen />
    </Suspense>
  )
}
