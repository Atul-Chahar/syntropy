import { beforeEach, describe, expect, it, vi } from 'vitest'

const files = new Map<string, string>()
const saved: { data?: Record<string, unknown> } = {}
vi.mock('@/platform/storage', () => ({
  appStorage: () => ({ getItem: () => null, setItem: () => {}, removeItem: () => {} }),
  savePhoto: async (id: string, u: string) => void files.set(id, u),
  loadPhoto: async (id: string) => files.get(id) ?? null,
  deletePhoto: async (id: string) => void files.delete(id),
}))
vi.mock('@/platform/files', () => ({
  exportJson: async (_: string, d: unknown) => {
    saved.data = JSON.parse(JSON.stringify(d))
  },
}))

import { useGoal, useMealPlan, usePhotos, useRuns } from '@/stores'
import { exportBackup, restoreBackup } from './backup'

describe('backup', () => {
  beforeEach(() => files.clear())
  it('brings back target weight, runs, meal plan and photos', async () => {
    useGoal.getState().choose('cut', 'steady', 78)
    useRuns.getState().add({
      start: 1,
      end: 2,
      d: '2026-12-01',
      sec: 1800,
      meters: 5000,
      kind: 'manual',
      splits: [],
      path: [],
      kcal: 400,
    })
    useMealPlan.getState().set({ days: [{ date: '2026-12-31', meals: [] }], note: 'n' })
    usePhotos.setState({ photos: [{ id: 'ph_1', d: '2026-12-01', t: 1, pose: 'front' }] })
    files.set('ph_1', 'data:image/jpeg;base64,AAAA')
    await exportBackup(true)
    const d = saved.data as Record<string, unknown>
    files.clear()
    useGoal.setState({ targetKg: null })
    useRuns.getState().replaceAll([])
    useMealPlan.getState().set({ days: [], note: '' })
    usePhotos.setState({ photos: [] })
    expect(await restoreBackup(d)).toBe(true)
    expect(useGoal.getState().targetKg).toBe(78)
    expect(useRuns.getState().runs).toHaveLength(1)
    expect(useMealPlan.getState().days).toHaveLength(1)
    expect(usePhotos.getState().photos[0].id).toBe('ph_1')
    expect(files.get('ph_1')).toContain('AAAA')
    expect(typeof useGoal.getState().choose).toBe('function')
  })
  it('leaves pictures out unless asked, and never writes keys', async () => {
    files.set('ph_1', 'data:image/jpeg;base64,AAAA')
    await exportBackup(false)
    expect(JSON.stringify(saved.data)).not.toContain('base64')
    expect(JSON.stringify(saved.data)).not.toMatch(/hasKey|apiKey|token/i)
  })
  it('keeps what an older backup does not have', async () => {
    useRuns.getState().replaceAll([{ id: 'r', d: '2026-12-01' } as never])
    await restoreBackup({ app: 'syntropy', version: 1, goal: { type: 'gain', pace: 'steady' } })
    expect(useRuns.getState().runs).toHaveLength(1)
    expect(useGoal.getState().type).toBe('gain')
    expect(await restoreBackup({ app: 'other' })).toBe(false)
  })
})
