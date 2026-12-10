import { computed, ref } from 'vue'

// Retouch: erase things from a 360° photo with Viewora's own fill engine.
// Flow: pick an area on the 360° view → brush on a flat, undistorted copy of it
// → Erase (repeat to refine) → Save into the 360° photo. See the backend's
// utils/retouch.ts for what happens on the server.

type Point = { yaw: number; pitch: number }

export type RetouchSession = {
  sessionId: string
  sceneId:   string
  size:      number          // the crop is size × size pixels
  region:    { x0: number; y0: number; x1: number; y1: number }
  step:      number          // erase steps applied so far
  imageUrl:  string          // what the crop looks like now
  beforeUrl: string          // the untouched crop, for Compare
}

export type RetouchAllowance = { used: number; limit: number | null; planName: string }

export type RetouchStage =
  | 'idle'
  | 'picking'      // drawing the rough box on the 360° view
  | 'opening'      // server is cutting the flat crop
  | 'brushing'
  | 'erasing'
  | 'saving'

/** How long an erase can take before we say the engine is starting up. */
export const SLOW_ERASE_MS = 5000

export function useRetouch() {
  const { apiFetch } = useApiFetch()

  const stage     = ref<RetouchStage>('idle')
  const session   = ref<RetouchSession | null>(null)
  const error     = ref<string | null>(null)
  const slow      = ref(false)            // an erase is taking long (big area, or the engine waking up)
  const available = ref<boolean | null>(null)
  const allowance = ref<RetouchAllowance | null>(null)

  const editsLeft = computed(() => {
    const a = allowance.value
    if (!a) return null
    return a.limit === null ? Infinity : Math.max(0, a.limit - a.used)
  })

  function message(err: any, fallback: string): string {
    return err?.data?.statusMessage || err?.statusMessage || fallback
  }

  async function loadStatus() {
    try {
      const res = await apiFetch('/retouch/status') as { available: boolean; allowance: RetouchAllowance }
      available.value = res.available
      allowance.value  = res.allowance
    } catch {
      available.value = null
    }
  }

  /** Toolbar: start picking an area. Returns a reason when it can't start. */
  async function start(): Promise<string | null> {
    error.value = null
    await loadStatus()
    if (available.value === false) return 'Retouch isn’t switched on yet.'
    if (editsLeft.value === 0) {
      const a = allowance.value!
      return a.limit === 0
        ? `Retouch isn’t included in the ${a.planName} plan.`
        : `You’ve used all ${a.limit} photo edits for this month.`
    }
    stage.value = 'picking'
    return null
  }

  function cancel() {
    stage.value = 'idle'
    session.value = null
    error.value = null
    slow.value = false
  }

  async function open(sceneId: string, corners: Point[]) {
    stage.value = 'opening'
    error.value = null
    try {
      const res = await apiFetch(`/scenes/${sceneId}/retouch`, { method: 'POST', body: { corners } }) as Omit<RetouchSession, 'sceneId' | 'beforeUrl'>
      session.value = { ...res, sceneId, beforeUrl: res.imageUrl }
      stage.value = 'brushing'
    } catch (err: any) {
      error.value = message(err, 'Couldn’t open that part of the photo. Try a smaller box.')
      stage.value = 'picking'
    }
  }

  async function erase(maskPngBase64: string): Promise<boolean> {
    const s = session.value
    if (!s || stage.value === 'erasing') return false
    stage.value = 'erasing'
    error.value = null
    slow.value = false
    const timer = setTimeout(() => { slow.value = true }, SLOW_ERASE_MS)
    try {
      const res = await apiFetch(`/scenes/${s.sceneId}/retouch/${s.sessionId}/erase`, {
        method: 'POST', body: { mask: maskPngBase64 },
      }) as { step: number; imageUrl: string }
      session.value = { ...s, step: res.step, imageUrl: res.imageUrl }
      return true
    } catch (err: any) {
      error.value = message(err, 'Erase didn’t work this time. Your brush strokes are kept: try again.')
      return false
    } finally {
      clearTimeout(timer)
      slow.value = false
      stage.value = 'brushing'
    }
  }

  async function undo(all = false) {
    const s = session.value
    if (!s || !s.step || stage.value !== 'brushing') return
    error.value = null
    try {
      const res = await apiFetch(`/scenes/${s.sceneId}/retouch/${s.sessionId}/undo${all ? '?all=1' : ''}`, { method: 'POST' }) as { step: number; imageUrl: string }
      session.value = { ...s, step: res.step, imageUrl: res.imageUrl }
    } catch (err: any) {
      error.value = message(err, 'Couldn’t undo. Try again.')
    }
  }

  /**
   * Saves into the 360° photo. Resolves once the server accepted the job;
   * `waitForVariant` then polls until the new tiles are live.
   */
  async function save(
    waitForVariant: (sceneId: string, variant: string) => Promise<boolean>,
    onAccepted?: () => void,
  ): Promise<'saved' | 'slow' | 'failed'> {
    const s = session.value
    if (!s || !s.step) return 'failed'
    stage.value = 'saving'
    error.value = null
    let variant: string
    try {
      const res = await apiFetch(`/scenes/${s.sceneId}/retouch/${s.sessionId}/apply`, { method: 'POST' }) as { variant: string; usage?: any }
      variant = res.variant
      if (res.usage?.imageEdits && allowance.value) allowance.value = { ...allowance.value, ...res.usage.imageEdits }
    } catch (err: any) {
      error.value = message(err, 'Couldn’t save the edit. Nothing was changed: try again.')
      stage.value = 'brushing'
      return 'failed'
    }
    stage.value = 'idle'
    session.value = null
    onAccepted?.()
    return (await waitForVariant(s.sceneId, variant)) ? 'saved' : 'slow'
  }

  return { stage, session, error, slow, available, allowance, editsLeft, start, cancel, open, erase, undo, save, loadStatus }
}

export type RetouchApi = ReturnType<typeof useRetouch>
