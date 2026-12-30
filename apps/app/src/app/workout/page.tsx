'use client'

import { Suspense } from 'react'
import { WorkoutScreen } from '@/screens/train/Workout'

export default function Page() {
  return (
    <Suspense>
      <WorkoutScreen />
    </Suspense>
  )
}
