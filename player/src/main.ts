// Viewora self-hosted player: boots one exported tour from the files next to the page.
//
//   index.html            loads this script
//   tour.json             the tour, with media paths relative to the page
//   license.json          signed by Viewora (offline check, see license.ts)
//   viewora.config.json   the client's own settings (where enquiries go), safe to edit
//   media/…               images and tiles
//
// Nothing here calls Viewora's servers.

import '../style.css'
import { createApp } from 'vue'
import PlayerRoot from './PlayerRoot.vue'
import NuxtImg from '../shims/NuxtImg.vue'
import NuxtLink from '../shims/NuxtLink.vue'
import ClientOnly from '../shims/ClientOnly.vue'
import { checkLicense } from './license'
import { DEFAULT_CONFIG, playerState, view, type PlayerConfig } from './state'

declare const __VO_PLAYER_VERSION__: string
declare const __VO_PLAYER_BUILT_ON__: string
declare const __VO_LICENSE_KEYS__: Record<string, string>

export const PLAYER_VERSION = __VO_PLAYER_VERSION__

async function getJson(name: string, optional = false): Promise<any> {
  const res = await fetch(new URL(name, location.href).toString(), { cache: 'no-cache' })
  if (!res.ok) {
    if (optional) return null
    throw new Error(`${name} answered ${res.status}`)
  }
  return res.json()
}

function readConfig(raw: any): PlayerConfig {
  const leads = raw?.leads ?? {}
  const mode = ['client', 'email', 'off'].includes(leads.mode) ? leads.mode : DEFAULT_CONFIG.leads.mode
  const endpoint = typeof leads.endpoint === 'string' && /^https:\/\//i.test(leads.endpoint) ? leads.endpoint : undefined
  const email = typeof leads.email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(leads.email) ? leads.email : undefined
  const effective = mode === 'client' && !endpoint ? (email ? 'email' : 'off') : mode === 'email' && !email ? 'off' : mode
  return {
    leads: { mode: effective, endpoint, email },
    shareBaseUrl: typeof raw?.shareUrl === 'string' && /^https?:\/\//i.test(raw.shareUrl) ? raw.shareUrl : undefined,
  }
}

async function boot() {
  const root = document.getElementById('viewora-tour') ?? document.body.appendChild(Object.assign(document.createElement('div'), { id: 'viewora-tour' }))
  const app = createApp(PlayerRoot)
  app.component('NuxtImg', NuxtImg)
  app.component('NuxtLink', NuxtLink)
  app.component('ClientOnly', ClientOnly)
  app.mount(root)

  const set = (patch: Partial<typeof view>) => { Object.assign(view, patch) }

  if (location.protocol === 'file:') {
    set({ state: 'error', errorText: 'Browsers do not load tours from a file opened by double-click. Put this folder on your web server, or run "node viewora-sync.mjs preview" in it and open the address it prints.' })
    return
  }

  try {
    const [tourFile, licenseFile, configFile] = await Promise.all([
      getJson('tour.json'),
      getJson('license.json', true),
      getJson('viewora.config.json', true),
    ])
    playerState.config = readConfig(configFile)
    const tour = tourFile?.tour ?? tourFile
    playerState.spaceId = tour?.space?.id

    const result = await checkLicense({
      file: licenseFile,
      spaceId: playerState.spaceId,
      hostname: location.hostname,
      playerBuiltOn: __VO_PLAYER_BUILT_ON__,
      keys: __VO_LICENSE_KEYS__,
    })
    playerState.license = {
      valid: result.valid,
      reason: result.reason,
      whiteLabel: Boolean(result.valid && result.payload?.white_label),
      customer: result.payload?.customer,
      license: result.payload?.license,
    }
    if (!result.valid) console.info(`[Viewora] License not applied: ${result.reason}. The tour works; the "Powered by Viewora" badge stays.`)

    // The tour's own switches, limited by what this copy can actually do.
    if (tour?.space) {
      tour.space.lead_form_enabled = Boolean(tour.space.lead_form_enabled) && playerState.config.leads.mode !== 'off'
      tour.space.branding_enabled = playerState.license.whiteLabel
      if (tour.space.title && !document.title.trim()) document.title = tour.space.title
    }
    set({ tour, state: 'ready' })
  } catch (err: any) {
    console.error('[Viewora] Could not load the tour files', err)
    set({ state: 'error', errorText: 'The tour files are missing or damaged. If you look after this website: check that tour.json and the media folder were uploaded next to index.html, then reload.' })
  }
}

;(window as any).VieworaPlayer = { version: PLAYER_VERSION }
boot()
