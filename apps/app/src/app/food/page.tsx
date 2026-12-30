'use client'

import { Suspense } from 'react'
import { FoodScreen } from '@/screens/food/Food'

export default function Page() {
  return (
    <Suspense>
      <FoodScreen />
    </Suspense>
  )
}
