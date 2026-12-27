import { computed, ref } from 'vue'
import { forgetPreviewImage, paintBlur, previewImage } from '~/features/editor/composables/photoPreviewImage'
import type { PhotoSave } from '~/features/editor/composables/usePhotoSaves'

// Blur faces: Viewora finds the faces in a 360° photo (on the retouch worker);
// the owner keeps the ones to blur ticked, adds any area it missed (a face, a
// number plate, a name badge), then saves. Free on every plan.
// See the backend's utils/blur.ts for what happens on the server.

/** u, v: top-left corner; w, h: size; all as shares of the photo's width / height. */
export type BlurArea = { u: number; v: number; w: number; h: number }
export type BlurItem = { id: string; area: BlurArea; kind: 'face' | 'added'; on: boolean }

export type BlurStage =
  | 'idle'
  | 'opening'    // server keeps a screen copy of the photo
  | 'finding'    // the worker looks for faces in the full-size photo
  | 'choosing'

export type BlurSession = { sessionId: string; sceneId: string; sourceUrl: string; width: number; height: number }

/** Finding faces taking longer than this means the engine is waking up. */
export const SLOW_FIND_MS = 8000
/** The worker refuses more than this. */
export const MAX_AREAS = 300

/**
 * Where the blur goes, matching the worker (faces.py): an ellipse around the
 * area, grown to cover hair and ears and lifted a little.
 */
export function blurEllipse(a: BlurArea) {
  const w = a.w * 1.35, h = a.h * 1.5
  const cx = a.u + a.w / 2, cy = a.v + a.h / 2 - 0.06 * a.h
  return { left: cx - w / 2, top: cy - h / 2, width: w, height: h }
}

export function useBlur() {
  const { apiFetch } = useApiFetch()

  const stage   = ref<BlurStage>('idle')
  const session = ref<BlurSession | null>(null)
  const items   = ref<BlurItem[]>([])
  const found   = ref(false)          // the face search finished (even with none)
  const slow    = ref(false)
  const error   = ref<string | null>(null)
  const findError = ref<string | null>(null)

  const chosen = computed(() => items.value.filter(i => i.on))
  const faceCount = computed(() => items.value.filter(i => i.kind === 'face').length)

  let seq = 0
  let opening = 0   // a newer open() makes an older one's results stale

  function message(err: any, fallback: string): string {
    return err?.data?.statusMessage || err?.statusMessage || fallback
  }

  async function open(sceneId: string): Promise<string | null> {
    const mine = ++opening
    stage.value = 'opening'
    items.value = []
    found.value = false
    error.value = null
    findError.value = null
    try {
      const res = await apiFetch(`/scenes/${sceneId}/blur`, { method: 'POST' }) as Omit<BlurSession, 'sceneId'>
      if (mine !== opening) return null
      session.value = { ...res, sceneId }
      stage.value = 'finding'
      void previewImage(res.sourceUrl).catch(() => {})   // ready for the moment they press Save
      void findFaces()
      return null
    } catch (err: any) {
      if (mine === opening) stage.value = 'idle'
      return message(err, 'Couldn’t open this photo. Try again in a minute.')
    }
  }

  async function findFaces() {
    const s = session.value
    if (!s) return
    const mine = opening
    stage.value = 'finding'
    findError.value = null
    slow.value = false
    const slowTimer = setTimeout(() => { if (mine === opening) slow.value = true }, SLOW_FIND_MS)
    try {
      const res = await apiFetch(`/scenes/${s.sceneId}/blur/${s.sessionId}/faces`, { method: 'POST' }) as { faces: Array<BlurArea & { score: number }> }
      if (mine !== opening) return
      const faces = res.faces.map(f => ({
        id: `f${++seq}`, kind: 'face' as const, on: true,
        area: { u: f.u, v: f.v, w: f.w, h: f.h },
      }))
      items.value = [...faces, ...items.value.filter(i => i.kind === 'added')]
      found.value = true
    } catch (err: any) {
      if (mine === opening) findError.value = message(err, 'Couldn’t look for faces this time.')
    } finally {
      clearTimeout(slowTimer)
      if (mine === opening) {
        slow.value = false
        if (stage.value === 'finding') stage.value = 'choosing'
      }
    }
  }

  function toggle(id: string) {
    const it = items.value.find(i => i.id === id)
    if (it) it.on = !it.on
  }

  function add(area: BlurArea): boolean {
    if (items.value.length >= MAX_AREAS) { error.value = `At most ${MAX_AREAS} areas in one photo.`; return false }
    items.value.push({ id: `a${++seq}`, kind: 'added', on: true, area })
    return true
  }

  function remove(id: string) {
    items.value = items.value.filter(i => i.id !== id)
  }

  function cancel() {
    opening++
    stage.value = 'idle'
    session.value = null
    items.value = []
    found.value = false
    slow.value = false
    error.value = null
    findError.value = null
  }

  /**
   * Save: closes the studio and hands the edit over (see usePhotoSaves), which
   * shows it at once and saves in the background. Null when there's nothing to save.
   */
  function takeSave(): PhotoSave | null {
    const s = session.value
    const areas = chosen.value.map(i => ({ ...i.area }))
    if (!s || !areas.length || (stage.value !== 'choosing' && stage.value !== 'finding')) return null
    const kept = { items: items.value, found: found.value }
    const picture = previewImage(s.sourceUrl).then(photo => ({ image: paintBlur(photo, areas) })).finally(forgetPreviewImage)
    cancel()
    return {
      sceneId: s.sceneId,
      picture,
      send: () => apiFetch(`/scenes/${s.sceneId}/blur/${s.sessionId}/apply`, { method: 'POST', body: { areas } }) as Promise<{ variant: string }>,
      reopen: (why) => {
        session.value = s
        items.value = kept.items
        found.value = kept.found
        error.value = why
        stage.value = 'choosing'
      },
    }
  }

  return { stage, session, items, found, slow, error, findError, chosen, faceCount, open, findFaces, toggle, add, remove, cancel, takeSave }
}

export type BlurApi = ReturnType<typeof useBlur>
