'use client'

import { Suspense } from 'react'
import { GoalScreen } from '@/screens/food/Goal'

export default function Page() {
  return (
    <Suspense>
      <GoalScreen />
    </Suspense>
  )
}
