// Stand-ins for the Nuxt runtime, so the real tour viewer (components/viewer/PsvViewer.vue
// and its children) runs as a plain Vue app inside a self-hosted export.
//
// Rule: nothing here talks to Viewora. The only network call a self-hosted tour makes on
// its own is the lead form, and that goes wherever the client's viewora.config.json says.

import { ref, type Ref } from 'vue'
import { playerState } from '../src/state'
import { sendLead } from '../src/leads'

export * from 'vue'

export function useRuntimeConfig() {
  const cfg = playerState.config
  return {
    apiBaseUrl: '',
    public: {
      apiBaseUrl: '',
      appUrl: cfg.shareBaseUrl || '',
      marketingUrl: 'https://viewora.software',
      quoteWhatsapp: '',
      posthogKey: '',
      sentryDsn: '',
      gaMeasurementId: '',
      quoteEngine: false,
      quoteAbContact: false,
    },
  } as any
}

// No analytics in self-hosted tours: the client owns their visitors.
export function useNuxtApp() {
  return { $posthog: undefined, $config: useRuntimeConfig() } as any
}

export function useAnalytics() {
  return { track: (_event: string, _props?: Record<string, unknown>) => {} }
}

// Images are already local files next to the page: no resizing service.
export function useImage() {
  const img = (src: string, _mods?: Record<string, unknown>) => src
  ;(img as any).getSizes = (src: string) => ({ src, srcset: '', sizes: '' })
  ;(img as any).getImage = (src: string) => ({ url: src })
  return img as any
}

export function useHead(_input?: unknown) { /* the export's index.html owns <head> */ }
export function useSeoMeta(_input?: unknown) {}
export function useServerSeoMeta(_input?: unknown) {}

export class FetchError extends Error {
  statusCode?: number
  status?: number
  data?: unknown
}

// The viewer posts to /leads (lead form and WhatsApp clicks) and /route-gaps (owner
// feedback). Leads go to the client's own endpoint; everything else stays on the device.
export function useApiFetch() {
  async function apiFetch<T = unknown>(path: string, opts: { method?: string; body?: any } = {}): Promise<T> {
    const clean = path.split('?')[0]
    if (clean === '/leads' && (opts.method || 'GET').toUpperCase() === 'POST') {
      return (await sendLead(opts.body ?? {})) as T
    }
    return undefined as T
  }
  return { apiFetch }
}

export function useRoute() {
  return { path: location.pathname, fullPath: location.pathname + location.search, query: Object.fromEntries(new URLSearchParams(location.search)), params: {}, hash: location.hash, meta: {} } as any
}
export function useRouter() {
  const route = useRoute()
  return { currentRoute: ref(route), push: async () => {}, replace: async () => {}, afterEach: () => () => {}, beforeEach: () => () => {}, back: () => history.back() } as any
}
export async function navigateTo(to: string | { path?: string }) {
  const href = typeof to === 'string' ? to : to.path || ''
  if (/^https?:\/\//.test(href)) window.open(href, '_blank', 'noopener')
}

const states = new Map<string, Ref<any>>()
export function useState<T>(key: string, init?: () => T): Ref<T> {
  if (!states.has(key)) states.set(key, ref(init ? init() : undefined))
  return states.get(key) as Ref<T>
}
export function useCookie<T = string | null>(_name: string): Ref<T> { return ref(null) as Ref<T> }
export function useRequestEvent() { return null }
export function useRequestURL() { return new URL(location.href) }
export function useSupabaseClient(): any { return null }
export function useSupabaseSession() { return ref(null) }
export function useSupabaseUser() { return ref(null) }
export function onNuxtReady(cb: () => void) { queueMicrotask(cb) }
export function defineNuxtPlugin<T>(p: T) { return p }
export function definePageMeta(_m: unknown) {}
export function createError(input: { statusCode?: number; statusMessage?: string } | string) {
  const e = new FetchError(typeof input === 'string' ? input : input.statusMessage || 'Error')
  if (typeof input !== 'string') e.statusCode = input.statusCode
  return e
}
export async function $fetch() { return undefined }
