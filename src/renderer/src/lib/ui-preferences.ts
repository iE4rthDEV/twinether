import type { NetworkInterface } from '../../../shared/backend'

export const UI_PREFERENCES_KEY = 'twinether.ui-preferences.v1'
export type DetailLevel = 'summary' | 'detailed'
export interface UiPreferences {
  completed: boolean
  detail: DetailLevel
  wifiId: string | null
  ethernetId: string | null
}
export const DEFAULT_PREFERENCES: UiPreferences = {
  completed: false,
  detail: 'summary',
  wifiId: null,
  ethernetId: null
}

export function readUiPreferences(): { preferences: UiPreferences; error: boolean } {
  try {
    const raw = localStorage.getItem(UI_PREFERENCES_KEY)
    if (raw === null) return { preferences: DEFAULT_PREFERENCES, error: false }
    const value: unknown = JSON.parse(raw)
    if (typeof value !== 'object' || value === null) throw Error('Invalid UI preferences')
    const record = value as Record<string, unknown>
    if (
      record.completed !== true ||
      (record.detail !== 'summary' && record.detail !== 'detailed') ||
      !(record.wifiId === null || typeof record.wifiId === 'string') ||
      !(record.ethernetId === null || typeof record.ethernetId === 'string')
    )
      throw Error('Invalid UI preferences')
    return { preferences: record as unknown as UiPreferences, error: false }
  } catch {
    return { preferences: DEFAULT_PREFERENCES, error: true }
  }
}

export function saveUiPreferences(preferences: UiPreferences): boolean {
  try {
    localStorage.setItem(UI_PREFERENCES_KEY, JSON.stringify(preferences))
    return true
  } catch {
    return false
  }
}

export function suggestedPair(
  adapters: NetworkInterface[]
): Pick<UiPreferences, 'wifiId' | 'ethernetId'> {
  const suggest = (type: 'wifi' | 'ethernet'): string | null => {
    const candidates = adapters.filter((item) => item.isPhysical && item.type === type)
    return (candidates.find((item) => item.status === 'connected') ?? candidates[0])?.id ?? null
  }
  return { wifiId: suggest('wifi'), ethernetId: suggest('ethernet') }
}
