import { reactive } from 'vue'

// What the page loaded: the client's settings and the license check result.
// Kept in a plain object (not reactive) because it is fixed before the viewer mounts.

export interface PlayerConfig {
  /** Where the lead form posts. 'client' = leads.endpoint, 'email' = opens the visitor's mail app, 'off' = no form. */
  leads: { mode: 'client' | 'email' | 'off'; endpoint?: string; email?: string }
  /** The page address shared from the Share button. Empty = the page's own address. */
  shareBaseUrl?: string
}

export interface LicenseResult {
  valid: boolean
  /** Why the license does not apply, in plain words (shown in the console, never to visitors). */
  reason?: string
  whiteLabel: boolean
  customer?: string
  license?: string
}

export const DEFAULT_CONFIG: PlayerConfig = { leads: { mode: 'off' } }

export const playerState: { config: PlayerConfig; license: LicenseResult; spaceId?: string } = {
  config: DEFAULT_CONFIG,
  license: { valid: false, whiteLabel: false, reason: 'not checked' },
}

/** What the page shows: drives PlayerRoot. */
export const view = reactive<{ tour: any; state: 'loading' | 'ready' | 'error'; errorText?: string }>({ tour: null, state: 'loading' })
