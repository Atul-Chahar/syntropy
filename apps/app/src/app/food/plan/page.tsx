'use client'

import { Suspense } from 'react'
import { MealPlanScreen } from '@/screens/nutrition/MealPlan'

export default function Page() {
  return (
    <Suspense>
      <MealPlanScreen />
    </Suspense>
  )
}
