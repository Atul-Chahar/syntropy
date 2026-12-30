'use client'

import { Suspense } from 'react'
import { LibraryScreen } from '@/screens/train/Library'

export default function Page() {
  return (
    <Suspense>
      <LibraryScreen />
    </Suspense>
  )
}
