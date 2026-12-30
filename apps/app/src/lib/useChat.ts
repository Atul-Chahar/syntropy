'use client'

import { type AiClient, type ChatTurn, coachReply, parseActions, visiblePart } from '@syntropy/ai'
import { FOOD_BY_ID } from '@syntropy/nutrition'
import { create } from 'zustand'
import { savePhoto } from '@/platform/storage'
import { useCoach, useProfile, useRuns, useSettings, useTraining, useWater } from '@/stores'
import { type ChatMessage, msgId } from '@/stores/coach'
import { withAi } from './ai'
import { buildCoachContext } from './coachContext'
import { today } from './dates'
import { understand } from './intents'
import { clock, runKcal } from './run'
import { bodyOf } from './summary'

export type Attached = {
  kind: 'photo' | 'pdf'
  name: string
  mime: string
  /** Base64, without the data-URL prefix. */
  data: string
  preview?: string
  size: string
}

type Live = {
  /** The conversation that is being answered right now, and the words so far. */
  busy: string | null
  text: string
  stop: (() => void) | null
}
/** Lives outside the screen, so an answer keeps coming while the person looks elsewhere. */
export const useLiveChat = create<Live>(() => ({ busy: null, text: '', stop: null }))

const FOOD_IDS = new Set(Object.keys(FOOD_BY_ID))

/** Weight, water and runs need no AI: they are saved at once, and said back. */
function handleHere(text: string): string | null {
  const p = useProfile.getState()
  const i = understand(text, p.units === 'imperial')
  if (i.kind === 'weight') {
    p.set({ weightKg: i.kg })
    useTraining.getState().addWeighIn(i.kg)
    return `Saved: **${p.units === 'imperial' ? `${(i.kg / 0.45359237).toFixed(1)} lb` : `${i.kg} kg`}** for today.`
  }
  if (i.kind === 'water') {
    for (let ml = i.ml; ml > 0; ml -= 250) useWater.getState().add(Math.min(250, ml))
    return `Added **${i.ml} ml** of water.`
  }
  if (i.kind === 'run') {
    const kg = bodyOf(p, useTraining.getState().S).weightKg
    useRuns.getState().add({
      start: Date.now() - i.sec * 1000,
      end: Date.now(),
      sec: i.sec,
      meters: i.meters,
      kind: 'manual',
      splits: [],
      path: [],
      kcal: runKcal(kg, i.meters),
      d: today(),
    })
    return `Saved: **${(i.meters / 1000).toFixed(1)} km in ${clock(i.sec)}**. Nice run.`
  }
  return null
}

/** Sends a message, streams the answer into `useLiveChat`, and stores both. Returns the thread. */
export function sendChat(
  threadId: string | null,
  text: string,
  files: Attached[] = [],
  /** The web demo's own answer, in place of an AI. */
  canned?: string,
): string {
  const t = text.trim()
  const C = useCoach.getState
  const id =
    threadId && C().threads.some((x) => x.id === threadId)
      ? threadId
      : C().newThread(t.slice(0, 48) || 'A photo')
  void answer(id, t, files, canned)
  return id
}

async function answer(id: string, t: string, files: Attached[], canned?: string) {
  const C = useCoach.getState
  const say = (m: Partial<ChatMessage> & Pick<ChatMessage, 'text'>) =>
    C().append(id, { id: msgId(), role: 'coach', at: Date.now(), ...m })
  const attachments = files.map((f) => ({
    kind: f.kind,
    name: f.name,
    size: f.size,
    ...(f.preview ? { photoId: msgId() } : {}),
  }))
  C().append(id, {
    id: msgId(),
    role: 'user',
    text: t,
    at: Date.now(),
    ...(files.length ? { attachments } : {}),
  })
  files.forEach((f, i) => {
    const photoId = attachments[i].photoId
    if (f.preview && photoId) void savePhoto(photoId, f.preview)
  })
  const here = files.length ? null : handleHere(t)
  if (here) return say({ text: here })

  if (canned) {
    useLiveChat.setState({ busy: id, text: '', stop: null })
    await new Promise((r) => setTimeout(r, 900))
    useLiveChat.setState({ busy: null, text: '', stop: null })
    return say(parseActions(canned, FOOD_IDS))
  }

  const ctl = new AbortController()
  useLiveChat.setState({ busy: id, text: '', stop: () => ctl.abort() })
  const turns: ChatTurn[] = (C().threads.find((x) => x.id === id)?.messages ?? [])
    .filter((m) => !m.error)
    .slice(-12)
    .map((m) => ({ role: m.role, text: m.text }))
  if (files.length)
    turns[turns.length - 1] = {
      role: 'user',
      text: t || 'Please look at this.',
      attachments: files.map(({ mime, data, name }) => ({ mime, data, name })),
    }
  let all = ''
  const r = await withAi('chat', async ({ client, model }: { client: AiClient; model: string }) => {
    all = ''
    for await (const bit of coachReply(client, model, buildCoachContext(), turns, ctl.signal)) {
      all += bit
      useLiveChat.setState({ text: visiblePart(all) })
    }
    return all
  })
  if (useLiveChat.getState().busy === id) useLiveChat.setState({ busy: null, text: '', stop: null })
  if (!r.ok && !(ctl.signal.aborted && all))
    return ctl.signal.aborted ? undefined : say({ text: r.message, error: true })
  const { text, actions } = parseActions(all, FOOD_IDS)
  say({
    text: text || 'Here you go.',
    actions,
    by: r.ok ? r.provider : undefined,
  })
}

/** Which AI the next message goes to, for the line under the composer. */
export const answersWith = (s: { hasKey: boolean; hasChatGPT: boolean; prefer: string }) =>
  s.hasChatGPT && (s.prefer === 'chatgpt' || !s.hasKey) ? 'chatgpt' : s.hasKey ? 'gemini' : null
export const useAnswersWith = () => useSettings(answersWith)
