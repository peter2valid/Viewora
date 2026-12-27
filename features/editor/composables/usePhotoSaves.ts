import { computed, onScopeDispose, ref, shallowRef } from 'vue'
import type { PhotoPreview } from '~/shared/utils/viewerAdapters/photoPreview'

// Saving an edited photo in the background (Light, Retouch, Blur faces).
// The studio closes at once and the edit shows on the 360° view straight away;
// the server then rebuilds the full-quality photo, which replaces the preview.

/** What a studio hands over when the owner presses Save. The studio is already closed. */
export type PhotoSave = {
  sceneId: string
  /** The edited picture, to show at once. Null when it can't be made here. */
  picture: Promise<PhotoPreview | null>
  /** Asks the server to save; resolves once it has accepted the job. */
  send: () => Promise<{ variant: string; usage?: any }>
  /** Puts the studio back as it was, with this message. */
  reopen: (message: string) => void
}

export type ScenePhotoPreview = PhotoPreview & { sceneId: string }

export function usePhotoSaves(deps: {
  waitForVariant: (sceneId: string, variant: string) => Promise<boolean>
  toast: (message: string, type?: 'success' | 'error') => void
  /** The owner is still on this scene with no other tool open. */
  canReopen: (sceneId: string) => boolean
  sceneName: (sceneId: string) => string
}) {
  const saving = ref<Record<string, 'sending' | 'building'>>({})
  const previews = shallowRef<Record<string, ScenePhotoPreview>>({})
  /** The server doesn't have the edit yet: closing the page now would lose it. */
  const sending = computed(() => Object.values(saving.value).includes('sending'))
  let alive = true
  onScopeDispose(() => { alive = false; previews.value = {} }, true)

  function finish(sceneId: string) {
    const { [sceneId]: _s, ...restSaving } = saving.value
    saving.value = restSaving
    const { [sceneId]: _p, ...restPreviews } = previews.value
    previews.value = restPreviews
  }

  async function run(save: PhotoSave, onAccepted?: (usage: any) => void): Promise<'saved' | 'slow' | 'failed'> {
    const { sceneId } = save
    let done = false
    saving.value = { ...saving.value, [sceneId]: 'sending' }
    save.picture.then((picture) => {
      if (picture && !done && alive) previews.value = { ...previews.value, [sceneId]: { ...picture, sceneId } }
    }).catch(() => { /* no instant preview: the photo changes when it's ready */ })

    let variant: string
    try {
      const res = await save.send()
      variant = res.variant
      onAccepted?.(res.usage)
    } catch (err: any) {
      done = true
      finish(sceneId)
      const why = err?.data?.statusMessage || err?.statusMessage || 'Please try again.'
      if (alive && deps.canReopen(sceneId)) save.reopen(`Your edit wasn’t saved. ${why}`)
      else deps.toast(`The photo edit to ${deps.sceneName(sceneId)} wasn’t saved. ${why}`, 'error')
      return 'failed'
    }

    saving.value = { ...saving.value, [sceneId]: 'building' }
    if (alive) {
      deps.toast(previews.value[sceneId]
        ? 'Edit saved. The sharpest version is being prepared in the background.'
        : 'Edit saved. The photo updates in about a minute.')
    }
    const ok = await deps.waitForVariant(sceneId, variant).catch(() => false)
    done = true
    finish(sceneId)
    if (alive) {
      if (ok) deps.toast('Photo updated')
      else deps.toast(`The edit to ${deps.sceneName(sceneId)} isn’t ready yet, so you’re seeing the photo from before it. Check back in a few minutes.`, 'error')
    }
    return ok ? 'saved' : 'slow'
  }

  return { saving, previews, sending, run }
}
