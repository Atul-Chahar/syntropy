'use client'

import { Page } from '@syntropy/ui/kit'
import { useRouter, useSearchParams } from 'next/navigation'
import type { Group } from '@/lib/library'
import { Finder } from './Finder'

/** All exercises. Each opens its guide, where it can be started or added to a day. */
export function LibraryScreen() {
  const router = useRouter()
  const group = useSearchParams().get('group') as Group | null
  return (
    <Page title="Exercises" back={() => router.back()}>
      <Finder start={group} hrefFor={(id) => `/exercise/guide/?ex=${id}`} />
    </Page>
  )
}
