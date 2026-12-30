'use client'

import { Suspense } from 'react'
import { ForecastScreen } from '@/screens/you/Forecast'

export default function Page() {
  return (
    <Suspense>
      <ForecastScreen />
    </Suspense>
  )
}
