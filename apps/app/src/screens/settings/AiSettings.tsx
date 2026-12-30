'use client'

import type { Account } from '@syntropy/ai'
import {
  Callout,
  GlassCard,
  Icon,
  IconButton,
  PillButton,
  Screen,
  Segmented,
  TextField,
  TileStepper,
} from '@syntropy/ui'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { ModalHeader } from '@/components/BottomBar'
import { ChatGPTMark, ContinueWithChatGPT, USAGE_URL } from '@/components/ChatGPT'
import { chatgpt, gemini } from '@/lib/ai'
import { chatgptAuth } from '@/lib/chatgpt'
import { today } from '@/lib/dates'
import { success } from '@/platform/haptics'
import { clearApiKey, getApiKey, maskKey, setApiKey } from '@/platform/secrets'
import { toast, useSettings } from '@/stores'
import { DEFAULT_MODELS } from '@/stores/settings'

const LEAVES = [
  ['scan', 'Meal photos you choose to scan'],
  [
    'pencil',
    'Meals you describe that the phone cannot work out alone. The words only, never your voice',
  ],
  [
    'sparkle',
    "For Coach: today's meals, targets, water, recent sessions and runs, your plan, weight trend and your first name",
  ],
] as const

/** Who answers: the person's own ChatGPT plan, a free Gemini key, or both. */
export function AiSettingsScreen() {
  const router = useRouter()
  const s = useSettings()
  const [key, setKey] = useState('')
  const [saved, setSaved] = useState<string | null>(null)
  const [testing, setTesting] = useState(false)
  const [account, setAccount] = useState<Account | null>(null)
  const loadAccount = useCallback(async () => {
    const a = await chatgptAuth.account()
    setAccount(a)
    useSettings.getState().set({ hasChatGPT: !!a })
    if (a && !useSettings.getState().chatgptModels.length)
      await chatgpt
        .models()
        .then((chatgptModels) => useSettings.getState().set({ chatgptModels }))
        .catch(() => {})
  }, [])
  useEffect(() => void loadAccount(), [loadAccount])

  useEffect(() => {
    void getApiKey().then((k) => {
      setSaved(k)
      s.set({ hasKey: !!k })
    })
  }, [s.set])

  const save = async () => {
    const k = key.trim()
    // Google issues both legacy "AIza…" keys and newer "AQ.…" auth keys (which contain dots).
    if (k.length < 20 || /\s/.test(k)) return toast('That does not look like a Gemini API key')
    await setApiKey(k)
    setSaved(k)
    setKey('')
    s.set({ hasKey: true, aiConsent: true })
    success()
    toast('Key saved to secure storage')
  }

  const test = async () => {
    setTesting(true)
    const ok = await gemini.ping(s.models.text).then(
      () => true,
      () => false,
    )
    setTesting(false)
    toast(ok ? 'Gemini answered. You are all set.' : 'Gemini did not accept this key', {
      icon: ok ? 'check' : 'sparkle',
    })
  }

  const used = s.usage.date === today() ? s.usage.count : 0

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
        title="AI settings"
        sub="CHATGPT OR GEMINI"
      />
      <GlassCard
        tone="crimson"
        as="section"
        aria-label="ChatGPT"
        padding={20}
        style={{ display: 'flex', flexDirection: 'column', gap: 14 }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span
            style={{
              width: 44,
              height: 44,
              borderRadius: 22,
              display: 'grid',
              placeItems: 'center',
              border: '1px solid rgba(255,255,255,0.35)',
              flexShrink: 0,
            }}
          >
            <ChatGPTMark size={21} />
          </span>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 2, minWidth: 0 }}>
            <span style={{ fontSize: 17, letterSpacing: '-0.02em' }}>
              {account ? account.name || account.email || 'Signed in' : 'Use your ChatGPT'}
            </span>
            {account ? (
              <span style={{ fontSize: 12.5, color: 'var(--sy-ink-soft)' }}>
                {account.plan
                  ? 'Using your ChatGPT plan'
                  : 'Signed in, but your plan is not shared'}
              </span>
            ) : null}
          </div>
        </div>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
          {account
            ? 'Photos, spoken meals and Coach can run on the plan you already pay for.'
            : 'You sign in on OpenAI’s own page and the sign-in stays on this phone. OpenAI asks for a paid ChatGPT plan here; with a free account, use the Gemini key below.'}
        </p>
        {account?.plan ? (
          <>
            {s.chatgptModels.length > 1 ? (
              <div
                className="hide-scroll"
                style={{ overflowX: 'auto', margin: '0 -20px', padding: '0 20px' }}
              >
                <Segmented
                  label="ChatGPT model"
                  value={s.chatgptModel ?? s.chatgptModels[0].slug}
                  onChange={(chatgptModel) => s.set({ chatgptModel })}
                  options={s.chatgptModels.map((m) => ({ value: m.slug, label: m.name }))}
                />
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: 8 }}>
              <PillButton
                variant="outline"
                height={44}
                block
                icon="arrowUpRight"
                iconSize={14}
                onClick={() => window.open(USAGE_URL, '_blank', 'noopener')}
              >
                Usage
              </PillButton>
              <PillButton
                variant="outline"
                height={44}
                block
                onClick={async () => {
                  await chatgptAuth.signOut()
                  s.set({ hasChatGPT: false, chatgptModels: [], chatgptModel: null })
                  toast('Signed out of ChatGPT')
                  await loadAccount()
                }}
              >
                Sign out
              </PillButton>
            </div>
          </>
        ) : (
          <ContinueWithChatGPT onDone={() => void loadAccount()} />
        )}
      </GlassCard>
      {account && saved ? (
        <GlassCard
          radius={24}
          padding={16}
          style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
        >
          <span style={{ fontSize: 13.5 }}>Ask first. The other one steps in when it is busy.</span>
          <Segmented
            label="Ask first"
            fill
            value={s.prefer}
            onChange={(prefer) => s.set({ prefer })}
            options={[
              { value: 'chatgpt', label: 'ChatGPT' },
              { value: 'gemini', label: 'Gemini' },
            ]}
          />
        </GlassCard>
      ) : null}
      <GlassCard padding={18} style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <span style={{ fontSize: 17, fontWeight: 400, letterSpacing: '-0.02em' }}>
          {saved ? 'Gemini is connected' : 'Or use a free Gemini key'}
        </span>
        <p style={{ margin: 0, fontSize: 13.5, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
          Syntropy has no server. Scans and Coach talk to Google Gemini directly from this phone
          with your own free key, kept in the phone&apos;s secure storage.
        </p>
        {saved ? (
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 10,
            }}
          >
            <span className="sy-mono" style={{ fontSize: 13 }}>
              {maskKey(saved)}
            </span>
            <PillButton
              variant="ghost"
              height={40}
              fontSize={13}
              icon="trash"
              onClick={async () => {
                await clearApiKey()
                setSaved(null)
                s.set({ hasKey: false })
                toast('Key removed')
              }}
            >
              Remove
            </PillButton>
          </div>
        ) : null}
        <TextField
          label={saved ? 'Replace key' : 'API key'}
          type="password"
          autoComplete="off"
          placeholder="AQ.… or AIza…"
          value={key}
          onChange={(e) => setKey(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <PillButton height={50} block icon="key" onClick={save} disabled={!key.trim()}>
            Save key
          </PillButton>
          <PillButton height={50} variant="glass" onClick={test} disabled={!saved || testing}>
            {testing ? 'Testing…' : 'Test'}
          </PillButton>
        </div>
        <a
          href="https://aistudio.google.com/apikey"
          target="_blank"
          rel="noreferrer"
          style={{ fontSize: 13, color: '#FFD98A', display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <Icon name="arrowUpRight" size={14} />
          Get a free key in Google AI Studio
        </a>
      </GlassCard>

      <GlassCard
        padding={16}
        radius={24}
        style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
      >
        <span
          className="sy-mono"
          style={{ fontSize: 10.5, letterSpacing: '0.06em', color: 'var(--sy-ink-dim)' }}
        >
          WHAT LEAVES THE PHONE
        </span>
        {LEAVES.map(([ic, text]) => (
          <div
            key={text}
            style={{
              display: 'grid',
              gridTemplateColumns: '32px 1fr',
              gap: 10,
              alignItems: 'center',
            }}
          >
            <span
              style={{
                width: 32,
                height: 32,
                borderRadius: 'var(--sq-10)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background: 'rgba(255,217,138,0.1)',
                color: '#FFD98A',
              }}
            >
              <Icon name={ic} size={15} />
            </span>
            <span style={{ fontSize: 13, lineHeight: 1.4, color: 'rgba(255,255,255,0.78)' }}>
              {text}
            </span>
          </div>
        ))}
        <Callout tone="water">
          Nothing else. Progress photos, your email and full history never leave. On the free tier,
          Google may use prompts to improve its products.
        </Callout>
      </GlassCard>

      <GlassCard
        padding={16}
        radius={24}
        style={{ display: 'flex', flexDirection: 'column', gap: 12 }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline' }}>
          <span
            className="sy-mono"
            style={{ fontSize: 10.5, letterSpacing: '0.06em', color: 'var(--sy-ink-dim)' }}
          >
            GEMINI MODELS
          </span>
          <button
            type="button"
            onClick={() => s.set({ models: DEFAULT_MODELS })}
            style={{
              border: 0,
              background: 'transparent',
              color: '#FFD98A',
              font: 'inherit',
              fontSize: 12.5,
              cursor: 'pointer',
            }}
          >
            Reset
          </button>
        </div>
        <TextField
          label="Photo scanning"
          value={s.models.vision}
          onChange={(e) => s.set({ models: { ...s.models, vision: e.target.value.trim() } })}
        />
        <TextField
          label="Coach chat"
          value={s.models.chat}
          onChange={(e) => s.set({ models: { ...s.models, chat: e.target.value.trim() } })}
        />
        <TextField
          label="Food sentences"
          value={s.models.text}
          onChange={(e) => s.set({ models: { ...s.models, text: e.target.value.trim() } })}
        />
      </GlassCard>

      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', gap: 10 }}>
        <TileStepper
          kicker="DAILY LIMIT"
          label="daily AI limit"
          value={s.dailyCap}
          step={10}
          min={10}
          max={500}
          onChange={(v) => s.set({ dailyCap: v })}
        />
        <GlassCard
          radius={22}
          padding={14}
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span
            className="sy-mono"
            style={{ fontSize: 11, letterSpacing: '0.06em', color: 'var(--sy-ink-soft)' }}
          >
            USED TODAY
          </span>
          <span className="sy-dot" style={{ fontSize: 26, lineHeight: 1, marginTop: 'auto' }}>
            {used}
          </span>
        </GlassCard>
      </div>
    </Screen>
  )
}
