'use client'

import {
  BottomSheet,
  GlassCard,
  Icon,
  IconButton,
  ListRow,
  PillButton,
  Screen,
  Segmented,
  Switch,
} from '@syntropy/ui'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useState } from 'react'
import { Avatar, squareImage } from '@/components/Avatar'
import { ModalHeader } from '@/components/BottomBar'
import { exportBackup, hasOwnData, restoreBackup, snapshot } from '@/lib/backup'
import { GYM_PRESETS } from '@/lib/plan'
import { loadSeed } from '@/lib/seed'
import { fmtHeight } from '@/lib/units'
import { biometryAvailable, unlock } from '@/platform/biometric'
import { pickPhoto, takePhotoNative } from '@/platform/camera'
import { pickJsonFile } from '@/platform/files'
import { ensureNotifyPermission, scheduleWaterReminders } from '@/platform/notifications'
import { deletePhoto, savePhoto } from '@/platform/storage'
import {
  toast,
  useCoach,
  useGoal,
  useMealPlan,
  useNutrition,
  usePhotos,
  useProfile,
  useRuns,
  useSettings,
  useTraining,
  useWater,
} from '@/stores'
import { DEF } from '@/stores/training'

const DIET_LABEL: Record<string, string> = {
  veg: 'Vegetarian',
  egg: 'Eggetarian',
  nonveg: 'Non-vegetarian',
  vegan: 'Vegan',
  jain: 'Jain',
}

const VERSION = '1.0.0'

/** Settings / Profile (DESIGN_GAPS #15). */
export function SettingsScreen() {
  const router = useRouter()
  const p = useProfile()
  const settings = useSettings()
  const water = useWater()
  const [reset, setReset] = useState(false)
  const [backup, setBackup] = useState(false)
  const [photoSheet, setPhotoSheet] = useState(false)

  const changeAvatar = async (get: () => Promise<string | null>) => {
    setPhotoSheet(false)
    const raw = await get()
    if (!raw) return
    const square = await squareImage(raw)
    const id = `avatar-${Date.now()}`
    await savePhoto(id, square)
    const old = useProfile.getState().avatarId
    p.set({ avatarId: id })
    if (old) deletePhoto(old)
    toast('Profile picture updated')
  }

  const removeAvatar = () => {
    setPhotoSheet(false)
    const old = p.avatarId
    p.set({ avatarId: null })
    if (old) deletePhoto(old)
  }

  const exportAll = async (pictures: boolean) => {
    setBackup(false)
    await exportBackup(pictures)
    toast('Backup ready')
  }
  const importAll = async () => {
    const d = (await pickJsonFile()) as Record<string, unknown> | null
    if (!d) return
    const before = snapshot()
    if (!(await restoreBackup(d))) return toast('That file is not a Syntropy backup')
    toast('Backup restored', {
      action: { label: 'Undo', run: () => void restoreBackup(before) },
    })
  }
  const loadSample = () => {
    const before = snapshot()
    loadSeed()
    setReset(false)
    toast('Sample data loaded', {
      action: { label: 'Undo', run: () => void restoreBackup(before) },
    })
    router.replace('/')
  }

  const toggleLock = async (on: boolean) => {
    if (!on) return p.set({ lockEnabled: false })
    const avail = await biometryAvailable()
    if (!avail.available) return toast('Set up a screen lock on your phone first')
    const r = await unlock('Turn on the Syntropy app lock')
    if (r.ok) p.set({ lockEnabled: true })
  }

  const toggleReminders = async (on: boolean) => {
    if (on && !(await ensureNotifyPermission())) {
      water.setReminders(on)
      return toast('Reminders work in the Android app')
    }
    water.setReminders(on)
    await scheduleWaterReminders(on)
  }

  return (
    <Screen>
      <ModalHeader
        left={<IconButton icon="chevronLeft" label="Back" onClick={() => router.back()} />}
        title="Settings"
      />
      <GlassCard
        padding={16}
        radius={26}
        style={{ display: 'flex', alignItems: 'center', gap: 14 }}
      >
        <button
          type="button"
          aria-label="Change profile picture"
          onClick={() => setPhotoSheet(true)}
          style={{
            position: 'relative',
            padding: 0,
            border: 0,
            background: 'none',
            color: 'inherit',
          }}
        >
          <Avatar size={56} />
          <span
            style={{
              position: 'absolute',
              right: -2,
              bottom: -2,
              width: 22,
              height: 22,
              borderRadius: 11,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              background: 'var(--sy-void)',
              border: '1px solid rgba(255,255,255,0.16)',
            }}
          >
            <Icon name="camera" size={12} />
          </span>
        </button>
        <Link
          href="/onboarding/body/?edit=1"
          aria-label="Edit profile"
          style={{ display: 'flex', alignItems: 'center', gap: 14, flex: 1, minHeight: 44 }}
        >
          <span style={{ display: 'flex', flexDirection: 'column', gap: 3, flex: 1 }}>
            <span style={{ fontSize: 18, fontWeight: 400, letterSpacing: '-0.02em' }}>
              {p.name || 'You'}
            </span>
            <span className="sy-mono" style={{ fontSize: 11, color: 'var(--sy-ink-soft)' }}>
              {p.age} Y · {fmtHeight(p.heightCm, p.units).toUpperCase()} · {p.sex.toUpperCase()}
            </span>
          </span>
          <Icon name="chevronRight" size={18} style={{ color: 'var(--sy-ink-dim)' }} />
        </Link>
      </GlassCard>

      <Section title="Goal & AI">
        <ListRow
          icon="target"
          iconTone="ember"
          title="Target physique"
          subtitle="Calories, protein, water"
          href="/goal/"
        />
        <ListRow
          icon="dumbbell"
          iconTone="ember"
          title="Training setup"
          subtitle={`${p.trainingDaysPerWeek} days · ${p.sessionMin} min · ${GYM_PRESETS.find((g) => g.id === p.gymType)?.label ?? 'Pick your gym'}`}
          href="/onboarding/training/?edit=1"
        />
        <ListRow
          icon="bowl"
          iconTone="sage"
          title="How you eat"
          subtitle={DIET_LABEL[p.diet ?? 'nonveg']}
          href="/onboarding/eating/?edit=1"
        />
        <ListRow
          icon="sparkle"
          iconTone="peach"
          title="ChatGPT & AI"
          subtitle={
            settings.hasChatGPT
              ? 'ChatGPT connected'
              : settings.hasKey
                ? 'Gemini connected'
                : 'Connect your ChatGPT'
          }
          href="/settings/ai/"
        />
        <ListRow
          icon="calendar"
          iconTone="sage"
          title="Weekly check-in"
          subtitle="Review the week and adjust targets"
          href="/coach/checkin/"
        />
      </Section>

      <Section title="Privacy">
        <ListRow
          icon="fingerprint"
          iconTone="sage"
          title="App lock"
          subtitle="Fingerprint, face or screen lock"
          trailing={<Switch label="App lock" checked={p.lockEnabled} onChange={toggleLock} />}
        />
      </Section>

      <Section title="Daily">
        <GlassCard
          radius={22}
          padding="12px 14px"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 14.5, fontWeight: 500 }}>Cuisine you eat most</span>
          <Segmented
            label="Cuisine you eat most"
            value={p.cuisine}
            onChange={(v) => p.set({ cuisine: v })}
            fill
            options={[
              { value: 'indian', label: 'Indian' },
              { value: 'global', label: 'Global' },
              { value: 'both', label: 'Both' },
            ]}
            height={36}
            fontSize={13}
          />
        </GlassCard>
        <GlassCard
          radius={22}
          padding="12px 14px"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 14.5, fontWeight: 500 }}>Units</span>
          <Segmented
            label="Units"
            value={p.units}
            onChange={(v) => p.set({ units: v })}
            fill
            options={[
              { value: 'metric', label: 'kg · cm · g' },
              { value: 'imperial', label: 'lb · ft · oz' },
            ]}
            height={36}
            fontSize={13}
          />
        </GlassCard>
        <GlassCard
          radius={22}
          padding="12px 14px"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 14.5, fontWeight: 500 }}>Glass size · ml</span>
          <Segmented
            label="Glass size"
            value={String(water.glassMl)}
            onChange={(v) => water.setGlass(Number(v))}
            fill
            options={['200', '250', '300', '500'].map((v) => ({ value: v, label: v }))}
            height={36}
            fontSize={13}
          />
        </GlassCard>
        <ListRow
          icon="drop"
          iconTone="water"
          title="Water reminders"
          subtitle="10:00, 13:00, 16:00, 19:00"
          trailing={
            <Switch label="Water reminders" checked={water.reminders} onChange={toggleReminders} />
          }
        />
        <GlassCard
          radius={22}
          padding="12px 14px"
          style={{ display: 'flex', flexDirection: 'column', gap: 10 }}
        >
          <span style={{ fontSize: 14.5, fontWeight: 500 }}>Default rest · seconds</span>
          <Segmented
            label="Default rest"
            value={String(settings.restSec)}
            onChange={(v) => settings.set({ restSec: Number(v) })}
            fill
            options={['60', '90', '120', '180'].map((v) => ({ value: v, label: v }))}
            height={36}
            fontSize={13}
          />
        </GlassCard>
      </Section>

      <Section title="Your data">
        <ListRow
          icon="download"
          title="Export a backup"
          subtitle="Food, training, runs, plans and goals"
          onClick={() => setBackup(true)}
        />
        <ListRow
          icon="share"
          title="Restore a backup"
          subtitle="Replace this phone's data with a file"
          onClick={importAll}
        />
        <ListRow icon="trash" title="Reset or load sample data" onClick={() => setReset(true)} />
      </Section>

      <Section title="About">
        <GlassCard
          radius={22}
          padding="14px 16px"
          style={{
            display: 'flex',
            flexDirection: 'column',
            gap: 8,
            fontSize: 13,
            lineHeight: 1.5,
            color: 'var(--sy-ink-mid)',
          }}
        >
          <span>
            Syntropy {VERSION} · open source under the{' '}
            <strong style={{ color: '#FFFFFF' }}>GNU AGPL v3</strong>.
          </span>
          <span>
            Built on the training engine of OpenGym by Duarte Santos. Exercise data from ExerciseDB
            (MIT). Food values are estimates.
          </span>
          <a
            href="https://github.com/Atul-Chahar/syntropy"
            target="_blank"
            rel="noreferrer"
            style={{ color: '#FFD98A' }}
          >
            Source code on GitHub
          </a>
        </GlassCard>
      </Section>

      <BottomSheet open={backup} onClose={() => setBackup(false)} title="Export a backup">
        <div style={{ display: 'grid', gap: 8 }}>
          <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
            Your keys and sign-ins are never in the file. Your progress and meal photos are only in
            it if you want them there.
          </p>
          <PillButton block onClick={() => void exportAll(false)}>
            Without photos
          </PillButton>
          <PillButton variant="glass" block onClick={() => void exportAll(true)}>
            With my photos
          </PillButton>
        </div>
      </BottomSheet>
      <BottomSheet open={reset} onClose={() => setReset(false)} title="Your data">
        <div style={{ display: 'grid', gap: 8 }}>
          {hasOwnData() ? (
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, color: 'var(--sy-ink-mid)' }}>
              Sample data takes the place of your own meals, workouts, weight and plan. Export a
              backup first if you want to keep them.
            </p>
          ) : null}
          <PillButton variant="glass" block onClick={loadSample}>
            {hasOwnData() ? 'Replace my data with sample data' : 'Load sample data'}
          </PillButton>
          <PillButton
            variant="ghost"
            icon="trash"
            block
            onClick={() => {
              useProfile.getState().reset()
              useTraining.getState().replaceAll(DEF)
              useNutrition.getState().replaceAll({ meals: [], customFoods: [], recent: [] })
              useWater.getState().replaceAll({})
              useCoach.getState().replaceAll([])
              useGoal.setState({
                checkins: [],
                adjustKcal: 0,
                targetKg: null,
                set: false,
                snoozedCheckinUntil: null,
              })
              for (const ph of usePhotos.getState().photos) void deletePhoto(ph.id)
              usePhotos.setState({ photos: [], snoozedUntil: null })
              useRuns.getState().replaceAll([])
              useRuns.getState().setLive(null)
              useMealPlan.getState().set({ days: [], note: '' })
              setReset(false)
              router.replace('/welcome/')
            }}
            style={{ color: '#FF8A4C' }}
          >
            Erase everything on this phone
          </PillButton>
        </div>
      </BottomSheet>
      <BottomSheet open={photoSheet} onClose={() => setPhotoSheet(false)} title="Profile picture">
        <div style={{ display: 'grid', gap: 8 }}>
          <PillButton
            variant="glass"
            icon="camera"
            block
            onClick={() => changeAvatar(takePhotoNative)}
          >
            Take a photo
          </PillButton>
          <PillButton variant="glass" block onClick={() => changeAvatar(pickPhoto)}>
            Choose from gallery
          </PillButton>
          {p.avatarId && (
            <PillButton variant="ghost" icon="trash" block onClick={removeAvatar}>
              Remove picture
            </PillButton>
          )}
        </div>
      </BottomSheet>
    </Screen>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <span
        className="sy-mono"
        style={{
          fontSize: 11,
          letterSpacing: '0.06em',
          color: 'var(--sy-ink-dim)',
          padding: '0 4px',
          textTransform: 'uppercase',
        }}
      >
        {title}
      </span>
      {children}
    </section>
  )
}
