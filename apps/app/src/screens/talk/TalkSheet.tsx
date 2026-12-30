'use client'

import { Sheet } from '@syntropy/ui/kit'
import { useUi } from '@/stores'

export function TalkSheet() {
  const talk = useUi((u) => u.talk)
  return (
    <Sheet
      open={!!talk}
      onClose={() => useUi.getState().set({ talk: null })}
      title="Talk to your coach"
    >
      <p>Soon</p>
    </Sheet>
  )
}
