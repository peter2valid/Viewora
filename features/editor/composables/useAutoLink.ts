import { ref } from 'vue'

export type AutoLinkSuggestion = {
  _id: string
  fromSceneId: string
  fromSceneName: string
  toSceneId: string
  toSceneName: string
  yaw: number
  pitch: number
  label: string
  doorwayDescription: string
  icon?: string
  scale?: number
  confidence?: number
  source?: 'vision' | 'capture_order' | 'continuity' | 'floor_plan'
  reviewLevel?: 'ready' | 'review' | 'manual'
  selectedByDefault?: boolean
}

export type InfoHotspotSuggestion = {
  _id: string
  sceneId: string
  sceneName: string
  yaw: number
  pitch: number
  label: string
  description: string
  category?: 'feature' | 'view' | 'highlight'
  icon?: string
  scale?: number
  labelBold?: boolean
}

export type HotspotFix = {
  _id: string
  hotspotId: string
  sceneId: string
  sceneName: string
  label: string
  type: string
  newLabel?: string
  yaw?: number
  pitch?: number
  moveDeg?: number
}

export type SceneSetting = {
  _id: string
  sceneId: string
  sceneName: string
  initialYawDeg?: number
  group?: string
}

export type HotspotDeletion = {
  _id: string
  hotspotId: string
  sceneId: string
  sceneName: string
  label: string
  type: string
}

export type SceneRename = {
  _id: string
  sceneId: string
  currentName: string
  suggestedName: string
}

type AutoLinkRunStatus = {
  runId: string
  stage: 'queued' | 'analysing' | 'ready' | 'partial' | 'failed'
  progress: number
  total: number
  completed: number
  failed: number
  currentScene?: string
  message: string
  result?: any
  failedScenes?: Array<{ sceneId: string; sceneName: string; reason: string }>
}

export function useAutoLink(spaceId: string) {
  const { $posthog } = useNuxtApp() as any
  const { apiFetch } = useApiFetch()
  const showModal    = ref(false)
  const isAnalyzing  = ref(false)
  const isApplying   = ref(false)
  const errorMsg     = ref<string | null>(null)
  const progress     = ref<string | null>(null)
  const progressPercent = ref(0)
  const runId = ref<string | null>(null)
  const failedScenes = ref<Array<{ sceneId: string; sceneName: string; reason: string }>>([])
  let pollGeneration = 0
  let appliedCurrentRun = false
  let loadedRun = false

  const suggestions      = ref<AutoLinkSuggestion[]>([])
  const infoHotspots     = ref<InfoHotspotSuggestion[]>([])
  const hotspotDeletions = ref<HotspotDeletion[]>([])
  const sceneRenames     = ref<SceneRename[]>([])
  const hotspotFixes     = ref<HotspotFix[]>([])
  const sceneSettings    = ref<SceneSetting[]>([])

  // Scenes the floor-plan linker had to skip, so the owner knows what to fix.
  const floorPlanNotes = ref<{
    unpinned:    Array<{ id: string; name: string }>
    noDirection: Array<{ id: string; name: string }>
    loneFloors:  string[]
  } | null>(null)

  const selectedSuggestions  = ref<Set<string>>(new Set())
  const selectedInfoHotspots = ref<Set<string>>(new Set())
  const selectedDeletions    = ref<Set<string>>(new Set())
  const selectedRenames      = ref<Set<string>>(new Set())
  const selectedFixes        = ref<Set<string>>(new Set())
  const selectedSettings     = ref<Set<string>>(new Set())

  function applyResults(data: any) {
    suggestions.value      = (data.suggestions      ?? []).map((s: any, i: number) => ({ ...s, _id: `s${i}` }))
    infoHotspots.value     = (data.infoHotspots     ?? []).map((h: any, i: number) => ({ ...h, _id: h._id || `ih${i}` }))
    hotspotDeletions.value = (data.hotspotDeletions ?? []).map((d: any, i: number) => ({ ...d, _id: d._id || `del${i}` }))
    sceneRenames.value     = (data.sceneRenames     ?? []).map((r: any, i: number) => ({ ...r, _id: `r${i}` }))
    hotspotFixes.value     = (data.hotspotFixes     ?? []).map((f: any, i: number) => ({ ...f, _id: f._id || `fix${i}` }))
    sceneSettings.value    = (data.sceneSettings    ?? []).map((c: any, i: number) => ({ ...c, _id: c._id || `set${i}` }))

    selectedSuggestions.value  = new Set(suggestions.value
      .filter(s => s.reviewLevel !== 'manual' && s.selectedByDefault !== false)
      .map(s => s._id))
    selectedInfoHotspots.value = new Set(infoHotspots.value.map(h => h._id))
    // Destructive or identity-changing AI edits always require an explicit click.
    selectedDeletions.value    = new Set()
    selectedRenames.value      = new Set()
    selectedFixes.value        = new Set()
    selectedSettings.value     = new Set()

    if (data.promptVersion || data.source === 'floor_plan') {
      $posthog?.capture('ai_autolink_generated', {
        source: data.source === 'floor_plan' ? 'floor_plan' : 'vision',
        prompt_version: data.promptVersion,
        model: data.model,
        scene_count: Number(data.sceneCount || 0),
        suggestion_count: suggestions.value.length,
        ready_count: suggestions.value.filter(s => s.reviewLevel === 'ready').length,
        review_count: suggestions.value.filter(s => s.reviewLevel === 'review').length,
        manual_count: suggestions.value.filter(s => s.reviewLevel === 'manual').length,
      })
    }
  }

  function resetVisionResults() {
    suggestions.value = []
    infoHotspots.value = []
    hotspotDeletions.value = []
    sceneRenames.value = []
    hotspotFixes.value = []
    sceneSettings.value = []
    failedScenes.value = []
  }

  async function pollRun(id: string, generation: number) {
    const deadline = Date.now() + 6 * 60 * 60_000
    let transientErrors = 0
    while (generation === pollGeneration && Date.now() < deadline) {
      try {
        const status = await apiFetch(`/spaces/${spaceId}/auto-link/${id}`) as AutoLinkRunStatus
        transientErrors = 0
        progress.value = status.message
        progressPercent.value = status.progress
        failedScenes.value = status.failedScenes ?? []
        if (status.stage === 'ready' || status.stage === 'partial' || status.stage === 'failed') {
          if (status.result) applyResults(status.result)
          loadedRun = true
          isAnalyzing.value = false
          if (status.stage === 'failed' && !status.result) errorMsg.value = status.message
          return
        }
      } catch (err: any) {
        if (++transientErrors >= 3) throw err
      }
      await new Promise(resolve => setTimeout(resolve, 2500))
    }
    if (generation === pollGeneration) throw new Error('Auto Link is still processing. Reopen this panel to continue watching it.')
  }

  async function open(force = false) {
    floorPlanNotes.value = null
    showModal.value = true
    if (!force && loadedRun && !appliedCurrentRun) return
    if (!force && runId.value && isAnalyzing.value) {
      const generation = ++pollGeneration
      try { await pollRun(runId.value, generation) }
      catch (err: any) {
        if (generation === pollGeneration) {
          errorMsg.value = err?.data?.statusMessage || err?.message || 'Could not reconnect to Auto Link.'
          isAnalyzing.value = false
        }
      }
      return
    }
    isAnalyzing.value = true
    progress.value = 'Starting Auto Link…'
    progressPercent.value = 0
    errorMsg.value = null
    if (force || appliedCurrentRun) resetVisionResults()
    loadedRun = false
    const generation = ++pollGeneration
    try {
      const started = await apiFetch(`/spaces/${spaceId}/auto-link`, {
        method: 'POST', body: { force: force || appliedCurrentRun },
      }) as { runId: string; resumed: boolean }
      appliedCurrentRun = false
      runId.value = started.runId
      await pollRun(started.runId, generation)
    } catch (err: any) {
      if (generation !== pollGeneration) return
      errorMsg.value = err?.data?.statusMessage || err?.message || 'Auto Link could not start. Try again.'
      isAnalyzing.value = false
    }
  }

  async function retryFailed() {
    if (!runId.value || !failedScenes.value.length || isAnalyzing.value) return
    errorMsg.value = null
    isAnalyzing.value = true
    progress.value = `Retrying ${failedScenes.value.length} failed scene${failedScenes.value.length === 1 ? '' : 's'}…`
    const generation = ++pollGeneration
    try {
      await apiFetch(`/spaces/${spaceId}/auto-link/${runId.value}/retry`, { method: 'POST' })
      await pollRun(runId.value, generation)
    } catch (err: any) {
      if (generation !== pollGeneration) return
      errorMsg.value = err?.data?.statusMessage || err?.message || 'Could not retry the failed scenes.'
      isAnalyzing.value = false
    }
  }

  /**
   * Arrows from the floor plan: every pinned scene points at the scenes
   * pinned near it. Geometry only — no AI, no credits, answers in a second.
   */
  async function openFromFloorPlan() {
    pollGeneration++
    runId.value = null
    loadedRun = false
    failedScenes.value = []
    showModal.value   = true
    isAnalyzing.value = true
    progress.value    = 'Reading your floor plan…'
    errorMsg.value    = null
    floorPlanNotes.value = null
    applyResults({})

    const session = useSupabaseSession()
    const config  = useRuntimeConfig()
    const baseURL = (config.public.apiBaseUrl as string | undefined) || ''
    const token   = session.value?.access_token ?? ''
    const url = baseURL
      ? `${baseURL.replace(/\/$/, '')}/spaces/${spaceId}/auto-link/floor-plan`
      : `/api/spaces/${spaceId}/auto-link/floor-plan`

    try {
      const response = await fetch(url, {
        method:  'POST',
        headers: { 'Authorization': token ? `Bearer ${token}` : '' },
      })
      const body = await response.json().catch(() => ({})) as any
      if (!response.ok) throw new Error(body?.statusMessage || body?.message || `Request failed (HTTP ${response.status})`)
      applyResults({ suggestions: body.suggestions, source: 'floor_plan', sceneCount: body.sceneCount })
      floorPlanNotes.value = {
        unpinned:    body.unpinned    ?? [],
        noDirection: body.noDirection ?? [],
        loneFloors:  body.loneFloors  ?? [],
      }
    } catch (err: any) {
      errorMsg.value = err?.message === 'Failed to fetch'
        ? 'Could not reach Viewora. Check your connection and try again.'
        : (err?.message || 'Could not link from the floor plan. Try again.')
    } finally {
      isAnalyzing.value = false
      progress.value    = null
    }
  }

  function close() { showModal.value = false }

  function toggleSuggestion(id: string) {
    if (suggestions.value.find(s => s._id === id)?.reviewLevel === 'manual') return
    const next = new Set(selectedSuggestions.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedSuggestions.value = next
  }

  function toggleInfoHotspot(id: string) {
    const next = new Set(selectedInfoHotspots.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedInfoHotspots.value = next
  }

  function toggleDeletion(id: string) {
    const next = new Set(selectedDeletions.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedDeletions.value = next
  }

  function toggleRename(id: string) {
    const next = new Set(selectedRenames.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedRenames.value = next
  }

  function toggleFix(id: string) {
    const next = new Set(selectedFixes.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedFixes.value = next
  }

  function toggleSetting(id: string) {
    const next = new Set(selectedSettings.value)
    next.has(id) ? next.delete(id) : next.add(id)
    selectedSettings.value = next
  }

  const hasSelections = () =>
    selectedSuggestions.value.size > 0 ||
    selectedInfoHotspots.value.size > 0 ||
    selectedDeletions.value.size > 0 ||
    selectedRenames.value.size > 0 ||
    selectedFixes.value.size > 0 ||
    selectedSettings.value.size > 0

  async function apply(
    onRename:        (sceneId: string, name: string) => Promise<void>,
    onCreateHotspot: (sceneId: string, payload: object) => Promise<void>,
    onDeleteHotspot: (hotspotId: string) => Promise<void>,
    onUpdateHotspot: (hotspotId: string, sceneId: string, body: object) => Promise<void>,
    onUpdateScene:   (sceneId: string, body: object) => Promise<void>,
  ) {
    isApplying.value = true
    errorMsg.value   = null
    let completed = false
    const selectedNav = suggestions.value.filter(s => selectedSuggestions.value.has(s._id))
    const metrics = {
      nav: selectedNav.length,
      rejectedNav: suggestions.value.length - selectedNav.length,
      info: selectedInfoHotspots.value.size,
      deletions: selectedDeletions.value.size,
      renames: selectedRenames.value.size,
      fixes: selectedFixes.value.size,
      settings: selectedSettings.value.size,
    }
    const operationKey = (kind: string, id: string) =>
      `autolink_${(runId.value || `floor_${spaceId}`).replace(/[^A-Za-z0-9_-]/g, '')}_${kind}_${id.replace(/[^A-Za-z0-9_-]/g, '')}`.slice(0, 180)
    const unselect = (target: typeof selectedSuggestions, id: string) => {
      target.value = new Set([...target.value].filter(value => value !== id))
    }
    try {
      // 1. Renames first (scene names used in hotspot labels)
      for (const r of sceneRenames.value) {
        if (!selectedRenames.value.has(r._id)) continue
        await onRename(r.sceneId, r.suggestedName)
        unselect(selectedRenames, r._id)
      }
      // 2. Delete bad hotspots
      for (const d of hotspotDeletions.value) {
        if (!selectedDeletions.value.has(d._id)) continue
        await onDeleteHotspot(d.hotspotId)
        unselect(selectedDeletions, d._id)
      }
      // 3. Fix existing hotspots (move / relabel)
      for (const f of hotspotFixes.value) {
        if (!selectedFixes.value.has(f._id)) continue
        const body: Record<string, unknown> = {}
        if (f.yaw != null && f.pitch != null) { body.yaw = f.yaw; body.pitch = f.pitch }
        if (f.newLabel) body.label = f.newLabel
        await onUpdateHotspot(f.hotspotId, f.sceneId, body)
        unselect(selectedFixes, f._id)
      }
      // 4. Scene settings (opening view + category)
      for (const c of sceneSettings.value) {
        if (!selectedSettings.value.has(c._id)) continue
        const body: Record<string, unknown> = {}
        if (c.initialYawDeg != null) { body.initial_yaw = c.initialYawDeg; body.initial_pitch = 0 }
        if (c.group) body.group_name = c.group
        await onUpdateScene(c.sceneId, body)
        unselect(selectedSettings, c._id)
      }
      // 5. Create navigation hotspots
      for (const s of suggestions.value) {
        if (!selectedSuggestions.value.has(s._id)) continue
        await onCreateHotspot(s.fromSceneId, {
          type:            'scene_link',
          yaw:              s.yaw,
          pitch:            s.pitch,
          label:            s.label,
          target_scene_id:  s.toSceneId,
          content:          { icon: s.icon, scale: s.scale ?? 1 },
          idempotency_key:  operationKey('nav', s._id),
        })
        unselect(selectedSuggestions, s._id)
      }
      // 6. Create info hotspots
      for (const h of infoHotspots.value) {
        if (!selectedInfoHotspots.value.has(h._id)) continue
        await onCreateHotspot(h.sceneId, {
          type:    'info',
          yaw:      h.yaw,
          pitch:    h.pitch,
          label:    h.label,
          content:  {
            text:       h.description,
            icon:       h.icon,
            scale:      h.scale ?? 1,
            label_bold: h.labelBold || undefined,
          },
          idempotency_key: operationKey('info', h._id),
        })
        unselect(selectedInfoHotspots, h._id)
      }
      $posthog?.capture('ai_autolink_applied', {
        source: suggestions.value.some(s => s.source === 'floor_plan') ? 'floor_plan' : 'vision',
        selected_navigation_count: metrics.nav,
        rejected_navigation_count: metrics.rejectedNav,
        selected_info_count: metrics.info,
        selected_deletion_count: metrics.deletions,
        selected_rename_count: metrics.renames,
        selected_fix_count: metrics.fixes,
        selected_setting_count: metrics.settings,
      })
      if (runId.value) {
        await apiFetch(`/spaces/${spaceId}/auto-link/${runId.value}/applied`, { method: 'POST' }).catch(() => {})
      }
      appliedCurrentRun = true
      showModal.value = false
      completed = true
    } catch {
      errorMsg.value = 'Some changes were applied. Only the remaining selected items will be retried.'
    } finally {
      isApplying.value = false
    }
    return completed
  }

  return {
    showModal, isAnalyzing, isApplying, errorMsg, progress, progressPercent, runId, failedScenes,
    suggestions, infoHotspots, hotspotDeletions, sceneRenames, hotspotFixes, sceneSettings,
    selectedSuggestions, selectedInfoHotspots, selectedDeletions, selectedRenames, selectedFixes, selectedSettings,
    hasSelections,
    open, retryFailed, openFromFloorPlan, floorPlanNotes, close,
    toggleSuggestion, toggleInfoHotspot, toggleDeletion, toggleRename, toggleFix, toggleSetting,
    apply,
  }
}
