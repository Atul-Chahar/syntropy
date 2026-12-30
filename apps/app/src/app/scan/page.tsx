'use client'

import { Suspense } from 'react'
import { PhotoScreen } from '@/screens/food/Photo'

export default function Page() {
  return (
    <Suspense>
      <PhotoScreen />
    </Suspense>
  )
}
