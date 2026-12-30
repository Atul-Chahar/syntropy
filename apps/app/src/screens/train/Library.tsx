'use client'

import { Page } from '@syntropy/ui/kit'
import { useRouter } from 'next/navigation'
import { Finder } from './Finder'

/** All exercises. Each opens its guide, where it can be started or added to a day. */
export function LibraryScreen() {
  const router = useRouter()
  return (
    <Page title="Exercises" back={() => router.back()}>
      <Finder hrefFor={(id) => `/exercise/guide/?ex=${id}`} />
    </Page>
  )
}
