import { computed, reactive, ref } from 'vue'

// AI assistant panel: the owner prompts for the whole tour, the current scene,
// or an area they drew on the photo. The backend answers with proposals
// (hotspots, scene settings, listing text, photo edits) that are applied
// through the normal endpoints only after the owner ticks them — same review
// model as auto-link. Photo edits are a separate, billed step per proposal.

export type AiScope = 'tour' | 'scene' | 'region'
export type PanoramaQualityLook = 'balanced' | 'bright' | 'original'
export type SphericalPoint = { yaw: number; pitch: number }
/** 'view' = box drawn on screen; 'latlong' = box drawn on the flat whole-photo picture */
export type AreaShape = 'view' | 'latlong'

export type AiProposal = {
  id: string
  kind: 'create_hotspot' | 'update_hotspot' | 'delete_hotspot' | 'update_scene' | 'update_listing' | 'edit_image'
  summary: string
  why: string
  sceneId?: string
  sceneName?: string
  hotspotId?: string
  payload?: Record<string, any>
  instruction?: string
  corners?: SphericalPoint[]
  shape?: AreaShape
  /** Photo edits: another scene whose applied edits this one copies the look of */
  matchSceneId?: string
}

export type AiAllowance = { used: number; limit: number | null }
export type AiUsage = { period: string; planName: string; isFree: boolean; prompts: AiAllowance; imageEdits: AiAllowance }

export type PhotoEditState = {
  status: 'idle' | 'generating' | 'ready' | 'applying' | 'applied' | 'error'
  editId?: string
  beforeUrl?: string
  afterUrl?: string
  error?: string
  matchSceneId?: string
  /** A large area edited part by part: how far it got */
  progress?: { done: number; parts: number }
}

/** The free area check shown before a photo edit is spent (POST /scenes/:id/ai/area-check). */
export type AreaCheck = {
  status: 'checking' | 'ready' | 'error'
  previewUrl?: string
  parts?: number
  tooLarge?: boolean
  error?: string
}

/** A large area's edit in progress: started on the server, `done` of `parts` finished. */
type GroupRun = { editId: string; parts: number; done: number }

/** An edit already applied to a scene's photo (GET /scenes/:id/ai/image-edits). */
export type AppliedPhotoEdit = { editId: string; instruction: string; afterUrl: string; beforeUrl: string; createdAt: string }

export type AiMessage = { role: 'user' | 'ai'; text: string; scope?: AiScope }

export type PanoramaQualityState = {
  status: 'idle' | 'working' | 'done' | 'error'
  look?: PanoramaQualityLook
  message?: string
  progress?: number
  beforeUrl?: string | null
  previewUrl?: string
  total?: number
  completed?: number
  failed?: number
}

type PanoramaQualityJob = { sceneId: string; variant: string; look: PanoramaQualityLook; alreadyRunning?: boolean }
type PanoramaQualityApiStatus = PanoramaQualityJob & {
  stage: 'queued' | 'analysing' | 'enhancing' | 'preview' | 'uploading' | 'ready' | 'failed'
  progress: number
  beforeUrl?: string | null
  previewUrl?: string
  message?: string
}

export type AiApplyCallbacks = {
  createHotspot: (sceneId: string, payload: object) => Promise<void>
  updateHotspot: (hotspotId: string, sceneId: string, body: object) => Promise<void>
  deleteHotspot: (hotspotId: string) => Promise<void>
  updateScene:   (sceneId: string, body: object) => Promise<void>
  updateListing: (body: object) => Promise<void>
}

function errMessage(err: any, fallback: string): string {
  return err?.data?.statusMessage || err?.data?.message || err?.message || fallback
}

export function useAiAssistant(spaceId: string) {
  const { apiFetch } = useApiFetch()
  const { $posthog } = useNuxtApp() as any

  const isOpen     = ref(false)
  const scope      = ref<AiScope>('scene')
  const prompt     = ref('')
  const isSending  = ref(false)
  const isApplying = ref(false)
  const error      = ref<string | null>(null)
  const messages   = ref<AiMessage[]>([])
  const proposals  = ref<AiProposal[]>([])
  const selected   = ref<Set<string>>(new Set())
  const usage      = ref<AiUsage | null>(null)

  // Area tool: drawing → owner drags a box on the panorama → region is set
  const isDrawing  = ref(false)
  const region     = ref<SphericalPoint[] | null>(null)
  const regionShape = ref<AreaShape>('view')

  const photoEdits = reactive<Record<string, PhotoEditState>>({})

  // "Match the look from another scene": the same spot seen from two scenes
  // (e.g. trees planted in front of a building) must look the same in both.
  // The chosen scene's applied edits go to the image model as references.
  const matchSceneId = ref<string | null>(null)
  const matchEdits   = ref<AppliedPhotoEdit[]>([])
  const matchLoading = ref(false)
  const matchError   = ref<string | null>(null)
  let matchLoadSeq = 0

  // What each photo edit will change, shown before an edit is spent; and large
  // areas that are edited part by part (kept so a failed part can be resumed)
  const areas     = reactive<Record<string, AreaCheck>>({})
  const groups    = reactive<Record<string, GroupRun>>({})
  /** The photo edit whose area the owner is redrawing on the photo */
  const redrawFor = ref<string | null>(null)
  const quality = reactive<PanoramaQualityState>({ status: 'idle' })

  const canEditPhotos = computed(() => {
    const u = usage.value?.imageEdits
    return !!u && (u.limit === null || u.limit > u.used)
  })
  const promptsLeft = computed(() => {
    const u = usage.value?.prompts
    return !u || u.limit === null ? null : Math.max(0, u.limit - u.used)
  })
  const editsLeft = computed(() => {
    const u = usage.value?.imageEdits
    return !u || u.limit === null ? null : Math.max(0, u.limit - u.used)
  })
  const applicable = computed(() => proposals.value.filter(p => p.kind !== 'edit_image'))
  const photoProposals = computed(() => proposals.value.filter(p => p.kind === 'edit_image'))

  async function fetchUsage() {
    try {
      usage.value = await apiFetch('/ai/usage') as AiUsage
    } catch { /* meter just stays hidden */ }
  }

  function open(initialScope: AiScope = 'scene') {
    isOpen.value = true
    scope.value  = initialScope
    error.value  = null
    void fetchUsage()
  }

  function close() {
    isOpen.value    = false
    isDrawing.value = false
  }

  function startDrawing() {
    scope.value     = 'region'
    isDrawing.value = true
    region.value    = null
  }

  function setRegion(corners: SphericalPoint[] | null, shape: AreaShape = 'view') {
    isDrawing.value = false
    if (redrawFor.value) {
      // A redraw of one photo edit's area, not the composer's area
      const id = redrawFor.value
      redrawFor.value = null
      if (corners) {
        proposals.value = proposals.value.map(x => x.id === id ? { ...x, corners, shape } : x)
        delete groups[id]
        void checkArea(id)
      }
      return
    }
    region.value    = corners
    regionShape.value = shape
    if (!corners && scope.value === 'region') scope.value = 'scene'
  }

  function setScope(next: AiScope) {
    scope.value = next
    if (quality.status !== 'working') {
      quality.status = 'idle'
      quality.message = undefined
      quality.progress = undefined
      quality.beforeUrl = undefined
      quality.previewUrl = undefined
    }
    if (next === 'region' && !region.value) startDrawing()
    if (next !== 'region') isDrawing.value = false
  }

  async function send(sceneId: string | null) {
    const text = prompt.value.trim()
    if (text.length < 2 || isSending.value) return
    if (scope.value !== 'tour' && !sceneId) { error.value = 'Open a scene first.'; return }
    if (scope.value === 'region' && !region.value) { error.value = 'Draw a box on the photo first.'; return }

    isSending.value = true
    error.value     = null
    const sentRegion = scope.value === 'region' ? { corners: region.value, shape: regionShape.value } : null
    messages.value  = [...messages.value, { role: 'user', text, scope: scope.value }]
    prompt.value    = ''
    try {
      const res = await apiFetch(`/spaces/${spaceId}/ai/assistant`, {
        method: 'POST',
        body: {
          prompt: text,
          scope:  scope.value,
          ...(scope.value !== 'tour' ? { sceneId } : {}),
          ...(scope.value === 'region' ? { region: { corners: region.value } } : {}),
        },
      }) as { reply: string; proposals: AiProposal[]; usage: AiUsage }
      messages.value  = [...messages.value, { role: 'ai', text: res.reply }]
      // An edit of exactly the drawn area keeps how it was drawn (screen or whole photo)
      const sameArea = (c?: SphericalPoint[]) => !!c && !!sentRegion?.corners && JSON.stringify(c) === JSON.stringify(sentRegion.corners)
      proposals.value = res.proposals.map(p => p.kind === 'edit_image' && sameArea(p.corners) ? { ...p, shape: sentRegion!.shape } : p)
      selected.value  = new Set(res.proposals.filter(p => p.kind !== 'edit_image').map(p => p.id))
      usage.value     = res.usage
      for (const p of proposals.value) {
        if (p.kind !== 'edit_image') continue
        photoEdits[p.id] = { status: 'idle' }
        void checkArea(p.id)   // show where the AI aimed before anything is spent
      }
    } catch (err: any) {
      error.value = errMessage(err, 'The AI assistant couldn’t answer right now.')
      prompt.value = text   // give the owner their text back
      messages.value = messages.value.slice(0, -1)
    } finally {
      isSending.value = false
    }
  }

  function toggle(id: string) {
    const next = new Set(selected.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selected.value = next
  }

  /** Applies the ticked non-photo proposals in a safe order. Returns how many succeeded. */
  async function applySelected(cb: AiApplyCallbacks): Promise<number> {
    isApplying.value = true
    error.value      = null
    const order: AiProposal['kind'][] = ['update_listing', 'update_scene', 'delete_hotspot', 'update_hotspot', 'create_hotspot']
    const todo = applicable.value
      .filter(p => selected.value.has(p.id))
      .sort((a, b) => order.indexOf(a.kind) - order.indexOf(b.kind))
    const done = new Set<string>()
    try {
      for (const p of todo) {
        if (p.kind === 'update_listing')      await cb.updateListing(p.payload!)
        else if (p.kind === 'update_scene')   await cb.updateScene(p.sceneId!, p.payload!)
        else if (p.kind === 'delete_hotspot') await cb.deleteHotspot(p.hotspotId!)
        else if (p.kind === 'update_hotspot') await cb.updateHotspot(p.hotspotId!, p.sceneId!, p.payload!)
        else if (p.kind === 'create_hotspot') await cb.createHotspot(p.sceneId!, p.payload!)
        done.add(p.id)
      }
    } catch (err: any) {
      error.value = errMessage(err, 'Some changes could not be applied.')
    } finally {
      // Applied proposals leave the list; failed/unticked ones stay for another try
      proposals.value  = proposals.value.filter(p => !done.has(p.id))
      selected.value   = new Set([...selected.value].filter(id => !done.has(id)))
      isApplying.value = false
    }
    return done.size
  }

  /**
   * Choose the scene whose applied edits new photo edits should match (null = don't match).
   * Loads those edits so the owner sees what will be copied, and offers the
   * newest instruction as a starting point when the composer is empty.
   */
  async function setMatchScene(sceneId: string | null) {
    const seq = ++matchLoadSeq
    matchSceneId.value = sceneId
    matchEdits.value   = []
    matchError.value   = null
    if (!sceneId) { matchLoading.value = false; return }
    matchLoading.value = true
    try {
      const res = await apiFetch(`/scenes/${sceneId}/ai/image-edits`) as { edits: AppliedPhotoEdit[] }
      if (seq !== matchLoadSeq) return
      matchEdits.value = res.edits
      if (!res.edits.length) matchError.value = 'That scene has no applied AI edits yet. Apply an edit there first.'
      else if (!prompt.value.trim()) prompt.value = res.edits[0].instruction
    } catch (err: any) {
      if (seq === matchLoadSeq) matchError.value = errMessage(err, 'Could not load that scene’s edits.')
    } finally {
      if (seq === matchLoadSeq) matchLoading.value = false
    }
  }

  /** After applying an edit: carry its look to another scene that sees the same spot. */
  function startMatching(fromSceneId: string) {
    prompt.value = ''
    void setMatchScene(fromSceneId)
    scope.value     = 'region'
    isDrawing.value = false
    region.value    = null
  }

  /** The match to send for an edit in `sceneId` (never the scene itself). */
  function matchFor(sceneId: string): string | undefined {
    return matchSceneId.value && matchSceneId.value !== sceneId && matchEdits.value.length ? matchSceneId.value : undefined
  }

  /**
   * Free: outlines the photo edit's area and says how it will be edited
   * (one go, or N parts). With `scale` the area first grows or shrinks.
   */
  async function checkArea(id: string, scale?: number): Promise<AreaCheck | undefined> {
    const p = proposals.value.find(x => x.id === id)
    if (!p?.sceneId || !p.corners) return
    const prev = areas[id]
    areas[id] = { ...prev, status: 'checking', error: undefined }
    try {
      const res = await apiFetch(`/scenes/${p.sceneId}/ai/area-check`, {
        method: 'POST',
        body: { corners: p.corners, ...(p.shape ? { shape: p.shape } : {}), ...(scale ? { scale } : {}) },
      }) as { corners: SphericalPoint[]; parts: number; tooLarge: boolean; previewUrl: string }
      if (scale) {
        proposals.value = proposals.value.map(x => x.id === id ? { ...x, corners: res.corners } : x)
        delete groups[id]   // a started large edit was planned for the old area
      }
      areas[id] = { status: 'ready', previewUrl: res.previewUrl, parts: res.parts, tooLarge: res.tooLarge }
    } catch (err: any) {
      areas[id] = { ...prev, status: 'error', error: errMessage(err, 'Could not show the area.') }
    }
    return areas[id]
  }

  /** The composer's drawn area, previewed in the normal view (free) */
  const regionArea = ref<AreaCheck | null>(null)
  let regionSeq = 0
  async function checkRegion(sceneId: string) {
    const corners = region.value
    const seq = ++regionSeq
    if (!corners) { regionArea.value = null; return }
    regionArea.value = { status: 'checking' }
    try {
      const res = await apiFetch(`/scenes/${sceneId}/ai/area-check`, {
        method: 'POST',
        body: { corners, shape: regionShape.value },
      }) as { parts: number; tooLarge: boolean; previewUrl: string }
      if (seq === regionSeq) regionArea.value = { status: 'ready', previewUrl: res.previewUrl, parts: res.parts, tooLarge: res.tooLarge }
    } catch (err: any) {
      if (seq === regionSeq) regionArea.value = { status: 'error', error: errMessage(err, 'Could not show the area.') }
    }
  }

  function resizeArea(id: string, factor: number) {
    return checkArea(id, factor)
  }

  /** Lets the owner drag a new box on the photo for this edit. */
  function redrawArea(id: string) {
    redrawFor.value = id
    isDrawing.value = true
  }

  function httpStatus(err: any): number | undefined {
    return err?.statusCode ?? err?.status ?? err?.response?.status
  }

  /** Edits the remaining parts of a large area one by one, then puts them together. */
  async function runGroup(id: string, sceneId: string, match: string | undefined) {
    const g = groups[id]
    photoEdits[id] = { status: 'generating', matchSceneId: match, progress: { done: g.done, parts: g.parts } }
    for (let i = g.done; i < g.parts; i++) {
      const r = await apiFetch(`/scenes/${sceneId}/ai/image-edit/${g.editId}/part/${i}`, { method: 'POST' }) as { done: number; parts: number; usage: AiUsage }
      g.done = r.done
      usage.value = r.usage
      photoEdits[id] = { status: 'generating', matchSceneId: match, progress: { done: r.done, parts: r.parts } }
    }
    const fin = await apiFetch(`/scenes/${sceneId}/ai/image-edit/${g.editId}/finish`, { method: 'POST' }) as { editId: string; beforeUrl: string; afterUrl: string; usage: AiUsage }
    delete groups[id]
    usage.value = fin.usage
    photoEdits[id] = { status: 'ready', editId: fin.editId, beforeUrl: fin.beforeUrl, afterUrl: fin.afterUrl, matchSceneId: match }
  }

  /**
   * Billed step: asks the image model for the edit and returns before/after crops.
   * A large area comes back as a part-by-part edit: unless the owner already
   * confirmed it (they saw "N parts" on the card), it waits for that first.
   */
  async function previewPhotoEdit(
    p: { id: string; sceneId: string; instruction: string; corners: SphericalPoint[]; shape?: AreaShape; matchSceneId?: string },
    opts: { confirmed?: boolean } = {},
  ) {
    const match = p.matchSceneId ?? matchFor(p.sceneId)
    photoEdits[p.id] = { status: 'generating', matchSceneId: match }
    try {
      if (!groups[p.id]) {
        const res = await apiFetch(`/scenes/${p.sceneId}/ai/image-edit`, {
          method: 'POST',
          body: { instruction: p.instruction, corners: p.corners, ...(p.shape ? { shape: p.shape } : {}), ...(match ? { matchSceneId: match } : {}) },
        }) as { editId: string; beforeUrl: string; afterUrl: string; usage: AiUsage } | { group: { editId: string; parts: number } }
        if ('group' in res) {
          groups[p.id] = { ...res.group, done: 0 }
          if (!opts.confirmed) {
            photoEdits[p.id] = { status: 'idle', matchSceneId: match }
            void checkArea(p.id)
            return
          }
        } else {
          photoEdits[p.id] = { status: 'ready', editId: res.editId, beforeUrl: res.beforeUrl, afterUrl: res.afterUrl, matchSceneId: match }
          usage.value = res.usage
          $posthog?.capture('ai_photo_edit_previewed', { matched: !!match, parts: 1 })
          return
        }
      }
      const parts = groups[p.id].parts
      await runGroup(p.id, p.sceneId, match)
      $posthog?.capture('ai_photo_edit_previewed', { matched: !!match, parts })
    } catch (err: any) {
      // A changed photo or a lost plan can't be resumed: the next try starts over
      if ([404, 409].includes(httpStatus(err) ?? 0)) delete groups[p.id]
      photoEdits[p.id] = { status: 'error', error: errMessage(err, 'Photo edit failed.'), matchSceneId: match, progress: photoEdits[p.id]?.progress }
    }
  }

  /** Direct photo edit of the drawn area, skipping the assistant (saves a prompt). */
  async function editDrawnArea(sceneId: string) {
    const text = prompt.value.trim()
    if (!region.value || text.length < 3) return
    const id = `direct-${Date.now()}`
    const match = matchFor(sceneId)
    proposals.value = [...proposals.value, {
      id, kind: 'edit_image', summary: `Photo edit: ${text}`, why: 'Your instruction',
      sceneId, instruction: text, corners: region.value, shape: regionShape.value, matchSceneId: match,
    }]
    messages.value = [...messages.value, { role: 'user', text: `🖌️ ${text}`, scope: 'region' }]
    prompt.value = ''
    await previewPhotoEdit({ id, sceneId, instruction: text, corners: region.value, shape: regionShape.value, matchSceneId: match })
  }

  /**
   * Free step: queues the edit onto the full-resolution photo. The scene is
   * re-tiled in the background; `waitForScene` resolves when it's live.
   */
  async function applyPhotoEdit(p: AiProposal, waitForScene: (sceneId: string, variant: string) => Promise<boolean>) {
    const state = photoEdits[p.id]
    if (!state?.editId || !p.sceneId) return
    photoEdits[p.id] = { ...state, status: 'applying' }
    try {
      const res = await apiFetch(`/scenes/${p.sceneId}/ai/image-edit/${state.editId}/apply`, { method: 'POST' }) as { variant: string }
      const ok = await waitForScene(p.sceneId, res.variant)
      photoEdits[p.id] = ok
        ? { ...state, status: 'applied' }
        : { ...state, status: 'error', error: 'The edit is taking longer than usual — check back in a few minutes.' }
    } catch (err: any) {
      photoEdits[p.id] = { ...state, status: 'error', error: errMessage(err, 'Could not apply the edit.') }
    }
  }

  function discardPhotoEdit(id: string) {
    proposals.value = proposals.value.filter(p => p.id !== id)
    delete photoEdits[id]
    delete areas[id]
    delete groups[id]
    if (redrawFor.value === id) { redrawFor.value = null; isDrawing.value = false }
  }

  async function revertPhoto(sceneId: string, waitForScene: (sceneId: string, variant: string) => Promise<boolean>) {
    const res = await apiFetch(`/scenes/${sceneId}/ai/revert-image`, { method: 'POST' }) as { variant: string }
    return waitForScene(sceneId, res.variant)
  }

  /**
   * Deterministic 360 finish. It uses no generative model and no paid AI edit;
   * the worker rebuilds immutable tiles from the current full panorama.
   */
  async function applyQuality(
    look: PanoramaQualityLook,
    sceneId: string | null,
    waitForScene: (sceneId: string, variant: string) => Promise<boolean>,
  ): Promise<boolean> {
    if (quality.status === 'working') return false
    if (scope.value !== 'tour' && !sceneId) {
      quality.status = 'error'
      quality.message = 'Open a scene first.'
      return false
    }
    quality.status = 'working'
    quality.look = look
    quality.message = scope.value === 'tour' ? 'Adding every scene to the finish queue…' : 'Rebuilding this panorama…'
    quality.progress = 0
    quality.beforeUrl = undefined
    quality.previewUrl = undefined
    quality.total = undefined
    quality.completed = 0
    quality.failed = 0
    try {
      if (scope.value === 'tour') {
        const res = await apiFetch(`/spaces/${spaceId}/ai/quality`, { method: 'POST', body: { look } }) as {
          queued: number; skipped: number; failedToQueue: number; jobs: PanoramaQualityJob[]
        }
        quality.total = res.jobs.length + res.failedToQueue
        quality.failed = res.failedToQueue
        $posthog?.capture('panorama_quality_requested', { scope: 'tour', look, scene_count: res.jobs.length })

        // A 60-scene tour can legitimately sit in a single-worker queue for
        // well over half an hour. Reopening and clicking the finish again also
        // reattaches to the existing guarded jobs instead of duplicating them.
        const deadline = Date.now() + 4 * 60 * 60_000
        let statusErrors = 0
        while (Date.now() < deadline) {
          let batch: { statuses: PanoramaQualityApiStatus[] }
          try {
            batch = await apiFetch(`/spaces/${spaceId}/ai/quality/status`, {
              method: 'POST',
              body: { jobs: res.jobs.map(({ sceneId, variant }) => ({ sceneId, variant })) },
            }) as { statuses: PanoramaQualityApiStatus[] }
            statusErrors = 0
          } catch (err) {
            if (++statusErrors >= 3) throw err
            await new Promise(resolve => setTimeout(resolve, 3000))
            continue
          }
          const complete = batch.statuses.filter(status => status.stage === 'ready')
          const failed = res.failedToQueue + batch.statuses.filter(status => status.stage === 'failed').length
          quality.completed = complete.length
          quality.failed = failed
          quality.progress = Math.round(batch.statuses.reduce((sum, status) => sum + status.progress, 0) / Math.max(1, res.jobs.length))
          quality.message = `${complete.length} of ${quality.total} scenes ready${failed ? ` · ${failed} failed` : ''}`
          if (complete.length + failed >= quality.total) {
            if (complete.length) await waitForScene(complete[0].sceneId, complete[0].variant)
            quality.status = failed ? 'error' : 'done'
            quality.progress = failed ? quality.progress : 100
            quality.message = failed
              ? `${complete.length} scenes finished; ${failed} could not be enhanced. The originals stayed live.`
              : `All ${complete.length} scenes are enhanced and live.`
            return failed === 0
          }
          await new Promise(resolve => setTimeout(resolve, 3000))
        }
        quality.status = 'error'
        quality.message = 'The tour is still processing. You can close this panel and check again later.'
        return false
      }

      const job = await apiFetch(`/scenes/${sceneId}/ai/quality`, { method: 'POST', body: { look } }) as PanoramaQualityJob
      const deadline = Date.now() + 20 * 60_000
      let statusErrors = 0
      while (Date.now() < deadline) {
        let status: PanoramaQualityApiStatus
        try {
          status = await apiFetch(`/scenes/${sceneId}/ai/quality/${job.variant}`) as PanoramaQualityApiStatus
          statusErrors = 0
        } catch (err) {
          if (++statusErrors >= 3) throw err
          await new Promise(resolve => setTimeout(resolve, 2500))
          continue
        }
        quality.look = status.look
        quality.progress = status.progress
        quality.message = status.message
        quality.beforeUrl = status.beforeUrl
        quality.previewUrl = status.previewUrl
        if (status.stage === 'failed') {
          quality.status = 'error'
          quality.message = status.message || 'Enhancement failed. Your original panorama is still live.'
          return false
        }
        if (status.stage === 'ready') {
          const ok = await waitForScene(sceneId!, job.variant)
          quality.status = ok ? 'done' : 'error'
          quality.progress = ok ? 100 : quality.progress
          quality.message = ok ? 'The enhanced panorama is live.' : 'The files are ready, but the editor could not refresh this scene.'
          $posthog?.capture('panorama_quality_requested', { scope: 'scene', look: job.look, completed_in_editor: ok })
          return ok
        }
        await new Promise(resolve => setTimeout(resolve, 2500))
      }
      quality.status = 'error'
      quality.message = 'This is taking longer than expected. Your original panorama is still live.'
      return false
    } catch (err: any) {
      quality.status = 'error'
      quality.message = errMessage(err, 'Could not finish the panorama right now.')
      return false
    }
  }

  function clearConversation() {
    messages.value  = []
    proposals.value = []
    selected.value  = new Set()
    for (const k of Object.keys(photoEdits)) delete photoEdits[k]
    for (const k of Object.keys(areas)) delete areas[k]
    for (const k of Object.keys(groups)) delete groups[k]
    void setMatchScene(null)
  }

  return {
    isOpen, scope, prompt, isSending, isApplying, error, messages, proposals, selected, usage,
    isDrawing, region, regionShape, photoEdits, quality,
    matchSceneId, matchEdits, matchLoading, matchError, setMatchScene, startMatching,
    areas, groups, redrawFor, checkArea, resizeArea, redrawArea, regionArea, checkRegion,
    canEditPhotos, promptsLeft, editsLeft, applicable, photoProposals,
    open, close, setScope, startDrawing, setRegion, fetchUsage,
    send, toggle, applySelected,
    previewPhotoEdit, editDrawnArea, applyPhotoEdit, discardPhotoEdit, revertPhoto,
    applyQuality,
    clearConversation,
  }
}
