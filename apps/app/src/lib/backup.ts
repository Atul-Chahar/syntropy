import { exportJson } from '@/platform/files'
import { loadPhoto, savePhoto } from '@/platform/storage'
import {
  useCoach,
  useGoal,
  useMealPlan,
  useNutrition,
  usePhotos,
  useProfile,
  useRuns,
  useTraining,
  useWater,
} from '@/stores'
import type { ProgressPhoto } from '@/stores/photos'
import type { TrainingState } from '@/stores/training'

type Json = Record<string, unknown>
const plain = (o: object): Json => JSON.parse(JSON.stringify(o)) as Json

/** Everything the person made, without keys and sign-ins. Pictures only when asked for. */
export function snapshot(): Json {
  const g = useGoal.getState()
  const n = useNutrition.getState()
  return {
    app: 'syntropy',
    version: 2,
    exportedAt: new Date().toISOString(),
    profile: plain(useProfile.getState()),
    goal: plain(g),
    training: useTraining.getState().S,
    nutrition: { meals: n.meals, customFoods: n.customFoods, recent: n.recent },
    water: useWater.getState().days,
    coach: useCoach.getState().threads,
    runs: useRuns.getState().runs,
    mealPlan: plain(useMealPlan.getState()),
    photos: usePhotos.getState().photos,
  }
}

/** Every picture the data points to: progress photos, weigh-ins and meals. */
function pictureIds(): string[] {
  return [
    ...new Set(
      [
        ...usePhotos.getState().photos.map((p) => p.id),
        ...useTraining.getState().S.bodyweight.map((b) => b.photoId),
        ...useNutrition.getState().meals.map((m) => m.photoId),
      ].filter((x): x is string => !!x),
    ),
  ]
}

export async function exportBackup(pictures: boolean) {
  const files: Record<string, string> = {}
  if (pictures)
    for (const id of pictureIds()) {
      const url = await loadPhoto(id)
      if (url) files[id] = url
    }
  await exportJson(`syntropy-backup-${new Date().toISOString().slice(0, 10)}.json`, {
    ...snapshot(),
    ...(pictures ? { pictures: files } : {}),
  })
}

/** Puts a backup in place of what is on the phone. What an older backup lacks stays as it is. */
export async function restoreBackup(d: Json): Promise<boolean> {
  if (d?.app !== 'syntropy') return false
  const list = (x: unknown) => (Array.isArray(x) ? x : undefined) as never[] | undefined
  const own = (x: unknown) => (x && typeof x === 'object' ? (x as Json) : undefined)
  // Pictures first, so that nothing points to a file that is not there yet.
  for (const [id, url] of Object.entries(own(d.pictures) ?? {}))
    if (/^[\w-]+$/.test(id) && typeof url === 'string' && url.startsWith('data:image/'))
      await savePhoto(id, url)
  const profile = own(d.profile)
  if (profile) useProfile.getState().set(profile)
  const g = own(d.goal)
  if (g) useGoal.setState({ adjustKcal: 0, checkins: [], targetKg: null, ...g, set: true })
  const S = own(d.training)
  if (S) useTraining.getState().replaceAll(S as unknown as TrainingState)
  const n = own(d.nutrition)
  if (n)
    useNutrition.getState().replaceAll({
      meals: list(n.meals) ?? [],
      customFoods: list(n.customFoods) ?? [],
      recent: list(n.recent) ?? [],
    })
  if (own(d.water)) useWater.getState().replaceAll(d.water as Record<string, number[]>)
  if (list(d.coach)) useCoach.getState().replaceAll(list(d.coach) as never[])
  if (list(d.runs)) useRuns.getState().replaceAll(list(d.runs) as never[])
  const p = own(d.mealPlan)
  if (p) useMealPlan.getState().set({ days: list(p.days) ?? [], note: String(p.note ?? '') })
  if (list(d.photos)) usePhotos.setState({ photos: d.photos as ProgressPhoto[] })
  return true
}

/** Whether there is anything here that would be missed. */
export const hasOwnData = () =>
  useTraining.getState().S.workouts.length > 0 ||
  useTraining.getState().S.bodyweight.length > 0 ||
  useNutrition.getState().meals.length > 0 ||
  useRuns.getState().runs.length > 0
