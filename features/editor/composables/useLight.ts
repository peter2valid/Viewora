import { computed, ref } from 'vue'
import { forgetPreviewImage, previewImage } from '~/features/editor/composables/photoPreviewImage'
import type { PhotoSave } from '~/features/editor/composables/usePhotoSaves'

// Light: brighten a dark 360° photo and tone down glare (doorways, windows),
// with Viewora's own engine on the retouch worker. Flow: open → Auto or the
// sliders (each change previews the whole photo) → Save into the 360° photo.
// See the backend's utils/light.ts for what happens on the server.

export type LightParams = { exposure: number; shadows: number; highlights: number }

export type LightStage =
  | 'idle'
  | 'opening'     // server keeps a preview copy of the photo
  | 'adjusting'

export type LightSession = { sessionId: string; sceneId: string; sourceUrl: string; width: number; height: number }

export const NEUTRAL: LightParams = { exposure: 0, shadows: 0, highlights: 0 }
export const RANGES = {
  exposure:   { min: -1, max: 1.5, step: 0.05 },
  shadows:    { min: 0, max: 1, step: 0.01 },
  highlights: { min: 0, max: 1, step: 0.01 },
} as const

/** Wait this long after the last slider move before asking for a preview. */
const PREVIEW_DEBOUNCE_MS = 250
/** A preview taking longer than this means the engine is waking up. */
export const SLOW_PREVIEW_MS = 5000

export function sameParams(a: LightParams, b: LightParams): boolean {
  return a.exposure === b.exposure && a.shadows === b.shadows && a.highlights === b.highlights
}

export function useLight() {
  const { apiFetch } = useApiFetch()

  const stage      = ref<LightStage>('idle')
  const session    = ref<LightSession | null>(null)
  const params     = ref<LightParams>({ ...NEUTRAL })
  const previewUrl = ref<string | null>(null)   // the photo with the current settings
  const previewFor = ref<LightParams | null>(null)  // the settings that preview shows
  const previewing = ref(false)
  const slow       = ref(false)
  const error      = ref<string | null>(null)

  const changed = computed(() => !sameParams(params.value, NEUTRAL))
  /** The preview on screen matches the sliders (so Save saves what they see). */
  const upToDate = computed(() => !!previewFor.value && sameParams(previewFor.value, params.value))

  function message(err: any, fallback: string): string {
    return err?.data?.statusMessage || err?.statusMessage || fallback
  }

  let timer: ReturnType<typeof setTimeout> | null = null
  let ticket = 0   // only the newest preview request may update the screen

  async function open(sceneId: string): Promise<string | null> {
    stage.value = 'opening'
    error.value = null
    params.value = { ...NEUTRAL }
    previewUrl.value = null
    previewFor.value = null
    try {
      const res = await apiFetch(`/scenes/${sceneId}/light`, { method: 'POST' }) as Omit<LightSession, 'sceneId'>
      session.value = { ...res, sceneId }
      stage.value = 'adjusting'
      return null
    } catch (err: any) {
      stage.value = 'idle'
      return message(err, 'Couldn’t open this photo. Try again in a minute.')
    }
  }

  async function requestPreview(body: LightParams | { auto: true }) {
    const s = session.value
    if (!s) return
    const mine = ++ticket
    previewing.value = true
    slow.value = false
    error.value = null
    const slowTimer = setTimeout(() => { if (mine === ticket) slow.value = true }, SLOW_PREVIEW_MS)
    try {
      const res = await apiFetch(`/scenes/${s.sceneId}/light/${s.sessionId}/preview`, { method: 'POST', body }) as { image: string; params: LightParams }
      if (mine !== ticket || session.value?.sessionId !== s.sessionId) return
      previewUrl.value = res.image
      previewFor.value = res.params
      if ('auto' in body) params.value = { ...res.params }   // Auto sets the sliders to what it chose
    } catch (err: any) {
      if (mine === ticket) error.value = message(err, 'The preview didn’t work. Move a slider to try again.')
    } finally {
      clearTimeout(slowTimer)
      if (mine === ticket) { previewing.value = false; slow.value = false }
    }
  }

  /** A slider moved: preview once the owner pauses. */
  function set(next: Partial<LightParams>) {
    params.value = { ...params.value, ...next }
    if (timer) clearTimeout(timer)
    if (!changed.value) {
      ticket++   // drop any preview on its way: back to the original
      previewUrl.value = null
      previewFor.value = { ...NEUTRAL }
      previewing.value = false
      return
    }
    timer = setTimeout(() => requestPreview({ ...params.value }), PREVIEW_DEBOUNCE_MS)
  }

  function auto() {
    if (timer) clearTimeout(timer)
    return requestPreview({ auto: true })
  }

  function reset() { set({ ...NEUTRAL }) }

  function cancel() {
    if (timer) clearTimeout(timer)
    ticket++
    stage.value = 'idle'
    session.value = null
    previewUrl.value = null
    previewFor.value = null
    previewing.value = false
    slow.value = false
    error.value = null
  }

  /**
   * Save: closes the studio and hands the edit over (see usePhotoSaves), which
   * shows it at once and saves in the background. Null when there's nothing to save.
   */
  function takeSave(): PhotoSave | null {
    const s = session.value
    if (!s || !changed.value || stage.value !== 'adjusting') return null
    const kept = { params: { ...params.value }, url: previewUrl.value, for: previewFor.value }
    const picture = kept.url && upToDate.value
      ? previewImage(kept.url).then(image => ({ image })).finally(forgetPreviewImage)
      : Promise.resolve(null)
    cancel()
    return {
      sceneId: s.sceneId,
      picture,
      send: () => apiFetch(`/scenes/${s.sceneId}/light/${s.sessionId}/apply`, { method: 'POST', body: kept.params }) as Promise<{ variant: string; usage?: any }>,
      reopen: (why) => {
        session.value = s
        params.value = kept.params
        previewUrl.value = kept.url
        previewFor.value = kept.for
        error.value = why
        stage.value = 'adjusting'
      },
    }
  }

  return { stage, session, params, previewUrl, previewFor, previewing, slow, error, changed, upToDate, open, set, auto, reset, cancel, takeSave }
}

export type LightApi = ReturnType<typeof useLight>
