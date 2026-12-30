'use client'

import { Suspense } from 'react'
import { MealScreen } from '@/screens/food/Meal'

export default function Page() {
  return (
    <Suspense>
      <MealScreen />
    </Suspense>
  )
}
