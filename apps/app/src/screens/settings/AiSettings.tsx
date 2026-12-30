'use client'

import type { Account } from '@syntropy/ai'
import {
  Button,
  Field,
  Icon,
  type IconName,
  List,
  Page,
  Panel,
  Row,
  Section,
  Seg,
  Sheet,
  Stepper,
} from '@syntropy/ui/kit'
import { useRouter } from 'next/navigation'
import { useCallback, useEffect, useState } from 'react'
import { CoachFace } from '@/coach/CoachFace'
import { ChatGPTMark, ContinueWithChatGPT, USAGE_URL } from '@/components/ChatGPT'
import { chatgpt, gemini } from '@/lib/ai'
import { chatgptAuth } from '@/lib/chatgpt'
import { success } from '@/platform/haptics'
import { clearApiKey, getApiKey, maskKey, setApiKey } from '@/platform/secrets'
import { toast, useSettings } from '@/stores'
import { DEFAULT_MODELS } from '@/stores/settings'

const LEAVES: [IconName, string][] = [
  ['camera', 'Food photos you take'],
  ['mic', 'Meals you describe that I cannot work out alone. The words only, never your voice'],
  [
    'chat',
    'With a question: today’s food and targets, recent sessions, your plan, weight trend and first name',
  ],
]

/** Who does the thinking: the person's ChatGPT plan, a free Gemini key, or both. */
export function AiSettingsScreen() {
  const router = useRouter()
  const s = useSettings()
  const [account, setAccount] = useState<Account | null>(null)
  const [key, setKey] = useState<string | null>(null)
  const [sheet, setSheet] = useState<'gemini' | 'chatgpt' | 'models' | null>(null)
  const [testing, setTesting] = useState(false)
  const load = useCallback(async () => {
    const [a, k] = await Promise.all([chatgptAuth.account(), getApiKey()])
    setAccount(a)
    setKey(k)
    useSettings.getState().set({ hasChatGPT: !!a, hasKey: !!k })
    if (a && !useSettings.getState().chatgptModels.length)
      await chatgpt
        .models()
        .then((chatgptModels) => useSettings.getState().set({ chatgptModels }))
        .catch(() => {})
  }, [])
  useEffect(() => void load(), [load])

  const used = s.dailyCap - s.remaining()
  const test = async () => {
    setTesting(true)
    const e = await gemini.ping(s.models.text).then(
      () => null,
      (x: Error) => x,
    )
    setTesting(false)
    toast(e ? 'Gemini did not accept this key' : 'Gemini answered. It works.')
  }
  const signOut = async () => {
    await chatgptAuth.signOut()
    s.set({ hasChatGPT: false, chatgptModels: [], chatgptModel: null })
    setSheet(null)
    toast('Signed out of ChatGPT')
    await load()
  }
  const model = s.chatgptModels.find((m) => m.slug === s.chatgptModel) ?? s.chatgptModels[0]

  return (
    <Page title="AI" back={() => router.back()}>
      <div style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
        <CoachFace size={52} mood={account || key ? 'happy' : 'open'} />
        <p>
          {account || key
            ? 'I am connected. Photos, questions and plan changes all work.'
            : 'I can log food, water, weight and workouts on my own. For photos, questions and new plans I need an AI.'}
        </p>
      </div>

      <Section title="ChatGPT">
        {account ? (
          <List>
            <Row
              lead={<ChatGPTMark size={26} />}
              title={account.name || account.email || 'Signed in'}
              sub={
                account.plan ? 'Using ChatGPT plan' : 'Signed in, but not allowed to use your plan'
              }
              onClick={() => setSheet('chatgpt')}
            />
            <Row
              title="Manage usage"
              sub="See and limit what Syntropy uses"
              onClick={() => window.open(USAGE_URL, '_blank', 'noopener')}
              end={<Icon name="arrowUpRight" size={18} stroke={2.2} />}
              chevron={false}
            />
          </List>
        ) : (
          <>
            <p className="k-2">
              Use the ChatGPT plan you already have, Plus or Pro. You sign in on OpenAI’s own page,
              and the sign-in stays on this phone.
            </p>
            <ContinueWithChatGPT onDone={() => void load()} />
          </>
        )}
      </Section>

      <Section title="Gemini">
        {key ? (
          <List>
            <Row title="Your key" sub={maskKey(key)} onClick={() => setSheet('gemini')} />
            <Row
              title={testing ? 'Trying it' : 'Try it'}
              sub="Sends one word and waits for an answer"
              onClick={() => void test()}
              chevron={false}
            />
          </List>
        ) : (
          <>
            <p className="k-2">Free from Google, with a daily limit. You need a Google account.</p>
            <Button size="l" block kind="surface" onClick={() => setSheet('gemini')}>
              Use a free Gemini key
            </Button>
          </>
        )}
      </Section>

      {account && key ? (
        <Section title="Ask first">
          <Seg
            label="Ask first"
            options={[
              { value: 'chatgpt', label: 'ChatGPT' },
              { value: 'gemini', label: 'Gemini' },
            ]}
            value={s.prefer}
            onChange={(prefer) => s.set({ prefer })}
          />
          <p className="k-small k-2">The other one steps in when the first is busy or used up.</p>
        </Section>
      ) : null}

      <Section title="What leaves this phone">
        <Panel style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {LEAVES.map(([icon, text]) => (
            <div key={text} style={{ display: 'flex', gap: 14 }}>
              <Icon name={icon} size={22} style={{ flexShrink: 0 }} />
              <p>{text}</p>
            </div>
          ))}
        </Panel>
        <p className="k-small k-2">
          Nothing else, and it goes straight to the AI you picked. Progress photos never leave.
          Google may use what you send with a free key to improve its products.
        </p>
      </Section>

      <Section title="Limits">
        <Panel style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div style={{ flex: 1 }}>
            <b style={{ fontWeight: 620 }}>Requests a day</b>
            <span className="k-small k-2" style={{ display: 'block' }}>
              {used} used today
            </span>
          </div>
          <Stepper
            label="requests a day"
            value={s.dailyCap}
            min={10}
            max={500}
            step={10}
            onChange={(dailyCap) => s.set({ dailyCap })}
          />
        </Panel>
        {key ? (
          <List>
            <Row
              title="Gemini models"
              sub="For photos, chat and sentences"
              onClick={() => setSheet('models')}
            />
          </List>
        ) : null}
      </Section>

      <Sheet open={sheet === 'chatgpt'} onClose={() => setSheet(null)} title="ChatGPT">
        <p className="k-2">Signed in{account?.email ? ` as ${account.email}` : ''}.</p>
        {s.chatgptModels.length > 1 ? (
          <List label="Model">
            {s.chatgptModels.map((m) => (
              <Row
                key={m.slug}
                title={m.name}
                chevron={false}
                aria-pressed={m.slug === model?.slug}
                end={m.slug === model?.slug ? <Icon name="check" size={20} stroke={2.6} /> : null}
                onClick={() => s.set({ chatgptModel: m.slug })}
              />
            ))}
          </List>
        ) : null}
        {account && !account.plan ? (
          <ContinueWithChatGPT onDone={() => void load().then(() => setSheet(null))} />
        ) : null}
        <Button kind="danger" onClick={() => void signOut()}>
          Sign out
        </Button>
      </Sheet>
      <GeminiSheet
        open={sheet === 'gemini'}
        has={!!key}
        onClose={() => {
          setSheet(null)
          void load()
        }}
      />
      <Sheet
        open={sheet === 'models'}
        onClose={() => setSheet(null)}
        title="Gemini models"
        foot={
          <>
            <Button onClick={() => s.set({ models: DEFAULT_MODELS })}>Reset</Button>
            <Button kind="solid" grow onClick={() => setSheet(null)}>
              Done
            </Button>
          </>
        }
      >
        {(['vision', 'chat', 'text'] as const).map((k) => (
          <Field
            key={k}
            raised
            label={{ vision: 'Photos', chat: 'Chat', text: 'Sentences' }[k]}
            autoCapitalize="none"
            value={s.models[k]}
            onChange={(e) => s.set({ models: { ...s.models, [k]: e.target.value.trim() } })}
          />
        ))}
      </Sheet>
    </Page>
  )
}

export function GeminiSheet({
  open,
  has,
  onClose,
}: {
  open: boolean
  has?: boolean
  onClose: () => void
}) {
  const [v, setV] = useState('')
  const save = async () => {
    const k = v.trim()
    // Google gives out both "AIza…" and newer "AQ.…" keys.
    if (k.length < 20 || /\s/.test(k)) return toast('That does not look like a Gemini key')
    await setApiKey(k)
    useSettings.getState().set({ hasKey: true, aiConsent: true })
    setV('')
    success()
    toast('Key saved')
    onClose()
  }
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={has ? 'Change the Gemini key' : 'A free Gemini key'}
      foot={
        <Button kind="solid" size="l" block disabled={!v.trim()} onClick={() => void save()}>
          Save key
        </Button>
      }
    >
      <p>
        Open Google AI Studio, tap “Create API key”, copy it and paste it here. It is kept in the
        phone’s secure storage and is never part of a backup.
      </p>
      <Button
        icon="arrowUpRight"
        onClick={() => window.open('https://aistudio.google.com/apikey', '_blank', 'noopener')}
      >
        Open Google AI Studio
      </Button>
      <Field
        raised
        label="Key"
        type="password"
        autoComplete="off"
        placeholder="AQ.… or AIza…"
        value={v}
        onChange={(e) => setV(e.target.value)}
      />
      {has ? (
        <Button
          kind="danger"
          icon="trash"
          onClick={async () => {
            await clearApiKey()
            useSettings.getState().set({ hasKey: false })
            toast('Key removed')
            onClose()
          }}
        >
          Remove the key
        </Button>
      ) : null}
    </Sheet>
  )
}
