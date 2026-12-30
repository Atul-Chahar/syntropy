'use client'

import { Suspense } from 'react'
import { FoodHistoryScreen } from '@/screens/food/History'

export default function Page() {
  return (
    <Suspense>
      <FoodHistoryScreen />
    </Suspense>
  )
}
