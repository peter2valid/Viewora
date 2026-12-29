import { ref, computed, watch, type Ref, type ComputedRef, type WritableComputedRef } from 'vue'
import { mapDbHotspot, type EditorHotspot } from '~/features/editor/mappers'
import { isLocalSceneId } from '~/features/editor/composables/useEditorUpload'
import { inDockOrder } from '~/shared/utils/sceneGroups'
import type { LandKind, SphericalPoint } from '~/domain/hotspot'
import { angularDistance, isOnGround, pathAnchor, sphericalCentroid, subdivideBlock } from '~/shared/utils/viewerAdapters/landMarkers'
import { orderCorners } from '~/shared/screens/geometry'
import {
  HOTSPOT_LABEL_MAX,
  LAND_DEFAULT_LABEL,
  buildContent,
  buildHotspotPayload,
  defaultLabel,
  draftFromHotspot,
  emptyDraft,
  type EditDraft,
  type HotspotType,
} from '~/features/editor/hotspotPayload'
import { switchDraftType, draftProblem, type UserHotspotType } from '~/features/editor/hotspotTypeSwitch'
import { copyStyle, loadCopiedStyle, pasteStyle, sameFamily, saveCopiedStyle, type HotspotStyle } from '~/features/editor/hotspotStyle'
import { createSerialWrites, createWriteTracker, type SerialWrites, type WriteTracker } from '~/shared/utils/editorWrites'
import { returnArrowYaw, type WalkContext } from '~/shared/utils/walkHeading'
import { roomLinkInfo, returnArrowsOn } from '~/features/editor/navLinks'

type SceneChip = { id: string; label: string; ready: boolean; imageUrl?: string | null; group?: string | null }

type EditorStore = {
  mode: string
  selectedHotspotId: string | null
  setMode: (mode: any) => void
  setPanel: (panel: any) => void
  selectHotspot: (id: string | null) => void
}

// 'surface' = the original 4-corner video mapping; 'plot' = an open-ended land
// boundary (3–64 points) that the user closes themselves.
type TraceMode = 'surface' | 'plot' | 'zone' | 'road' | 'object' | 'area' | 'screen'

const MAX_PLOT_POINTS = 64
// Clicks this close (≈1.2°) to an existing plot corner snap onto it, so
// neighbouring plots share exact boundary points instead of overlapping/gapping.
const SNAP_RADIUS_RAD = 0.021

function isTempId(id: string | null | undefined): id is string {
  return typeof id === 'string' && id.startsWith('temp_')
}

export function useHotspotEditor(
  apiFetch: (url: string, opts?: any) => Promise<any>,
  editorStore: EditorStore,
  inlineEditMode: WritableComputedRef<boolean>,
  selectedSceneId: Ref<string>,
  hotspotsByScene: Ref<Record<string, EditorHotspot[]>>,
  sceneChips: ComputedRef<SceneChip[]>,
  showToast: (msg: string, type?: 'success' | 'error') => void,
  fetchHotspots: (sceneId: string) => Promise<void>,
  // Shared with EditorShell so its reloads keep hotspots that are still saving.
  writes: WriteTracker = createWriteTracker(),
  serial: SerialWrites = createSerialWrites(),
  // Undo / Redo: wraps each action that changes hotspots (see useEditorUndo).
  capture: <F extends (...args: any[]) => any>(label: string, fn: F) => F = (_l, fn) => fn,
  // Rooms' floor-plan pins and facings, to aim an automatic arrow back.
  walkContext: () => Omit<WalkContext, 'linksByScene'> = () => ({ scenes: [], plans: [] }),
) {
  const { $posthog } = useNuxtApp() as any
  const editDraft = ref<EditDraft>(emptyDraft())
  const savingHotspot = ref(false)
  const addingHotspot = ref(false)
  const hotspotSaveInFlight = ref(false)
  const deletingHotspot = ref(false)
  const quickEditHotspotId = ref<string | null>(null)
  const quickEditScreenPos = ref({ x: 0, y: 0 })
  const repositioningHotspotId = ref<string | null>(null)
  const hotspotDraftType = ref<HotspotType>('info')
  const hotspotDraftKind = ref<LandKind | null>(null)
  const showTypePicker = ref(false)
  const isTracing = ref(false)
  const traceMode = ref<TraceMode>('surface')
  const tracePoints = ref<Array<{ yaw: number; pitch: number }>>([])
  // When set, finishing the trace replaces this plot's boundary instead of creating a new plot.
  const redrawPlotId = ref<string | null>(null)

  // ── Write ordering ─────────────────────────────────────────
  // A hotspot is created optimistically under a temp id; edits/moves/deletes
  // made before the POST returns used to be sent to /hotspots/temp_… (400) or,
  // for delete, let the hotspot reappear when the POST landed. Every write now
  // resolves the real id first.
  const pendingCreates = new Map<string, Promise<string | null>>()
  // Latest PATCH per hotspot — a slower, older response must not overwrite a newer edit.
  // Keyed by the id the hotspot was created under, so edits made before and
  // after its temp id was swapped for the real one share one sequence.
  const patchSeq = new Map<string, number>()
  const tempIdOf = new Map<string, string>()
  const seqKey = (id: string) => tempIdOf.get(id) ?? id
  // temp id → real id, once the create lands. The hover menu (and anything else
  // that grabbed the id right after "Save Hotspot") can still hold the temp id;
  // without this a move/delete aimed at it missed the hotspot on the first try.
  const realIdOf = new Map<string, string>()
  const liveId = (id: string) => realIdOf.get(id) ?? id

  async function resolveRealId(id: string): Promise<string | null> {
    if (!isTempId(id)) return id
    const pending = pendingCreates.get(id)
    return pending ? await pending : null
  }

  function replaceHotspot(sceneId: string, id: string, next: EditorHotspot | null) {
    const list = hotspotsByScene.value[sceneId] ?? []
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: next ? list.map(h => h.id === id ? next : h) : list.filter(h => h.id !== id),
    }
  }

  function patchHotspotLocal(sceneId: string, id: string, patch: Partial<EditorHotspot>) {
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: (hotspotsByScene.value[sceneId] ?? []).map(h => h.id === id ? { ...h, ...patch } : h),
    }
  }

  /**
   * Saves a partial update. Writes to one hotspot go out one at a time, in
   * order (parallel PATCHes could land out of order and keep the older value),
   * and edits made while one is in flight are merged into the next request.
   * The hotspot is tracked as "saving" from the moment it changed on screen,
   * so reloads in between don't put the old copy back.
   */
  function sendPatch(sceneId: string, id: string, body: any, errorMsg: string) {
    const key = seqKey(id)
    const seq = (patchSeq.get(key) ?? 0) + 1
    patchSeq.set(key, seq)
    return writes.track(id, resolveRealId(id).then(realId => {
      if (!realId) return // create failed — its own handler already rolled back
      return writes.track(realId, serial.patch(realId, body, merged => apiFetch(`/hotspots/${realId}`, { method: 'PATCH', body: merged })))
        .then(res => {
          if (patchSeq.get(key) !== seq) return
          const updated = unwrap<any>(res)?.hotspot || res?.hotspot
          if (updated) replaceHotspot(sceneId, realId, mapDbHotspot(updated))
        })
        .catch(e => {
          if (patchSeq.get(key) !== seq) return
          // Server copy is the truth again: let the resync replace the local edit.
          writes.forget(realId)
          fetchHotspots(sceneId)
          showToast(e?.data?.statusMessage || e?.data?.fields?.[0]?.message || errorMsg, 'error')
        })
    }))
  }

  type DeleteCandidate = EditorHotspot & { sceneId: string }
  const deleteCandidate = ref<DeleteCandidate | null>(null)

  const activeSceneHotspots = computed(() => hotspotsByScene.value[selectedSceneId.value] ?? [])

  const hotspotCount = computed(() =>
    Object.values(hotspotsByScene.value).reduce((sum, items) => sum + items.length, 0)
  )

  const activeSceneHotspotsWithPreview = computed(() => {
    // The hotspot being moved is taken off the panorama so it can't block a
    // click right next to (or behind) where it stood.
    const moving = repositioningHotspotId.value
    const hotspots = moving ? activeSceneHotspots.value.filter(h => h.id !== moving) : activeSceneHotspots.value
    // The hotspot being edited shows the draft live, before Save: the one open in
    // the panel, or a new one in the quick editor (which isn't "selected" yet).
    const editingId = quickEditHotspotId.value ?? editorStore.selectedHotspotId
    // A screen whose corners are being dragged follows them.
    const movingScreen = isTracing.value && traceMode.value === 'screen' && tracePoints.value.length === 4 ? redrawPlotId.value : null
    const live = (h: EditorHotspot): EditorHotspot => h.id === movingScreen ? { ...h, corners: tracePoints.value.map(p => ({ yaw: p.yaw, pitch: p.pitch })) } : h
    if (!editingId) return movingScreen ? hotspots.map(live) : hotspots
    return hotspots.map(h => {
      if (h.id !== editingId) return live(h)
      const d = editDraft.value
      return { ...h, label: d.label, description: d.description, url: d.url, targetSceneId: d.targetSceneId, type: d.type as any, icon: d.icon, navColor: d.navColor, floorLabel: d.floorLabel, labelColor: d.labelColor, labelBold: d.labelBold, scale: d.scale, hoverScale: d.hoverScale, strokeScale: d.strokeScale, corners: d.corners, imageUrl: d.imageUrl, kind: d.kind, screen: d.screen, points: d.points, plotStatus: d.plotStatus, plotPrice: d.plotPrice, plotSize: d.plotSize, arrowWidth: d.arrowWidth, linkStyle: d.type === 'scene_link' ? d.linkStyle : undefined, versions: d.versions, cardStyle: d.type === 'info' ? d.cardStyle || undefined : undefined, cardColor: d.type === 'info' ? d.cardColor || undefined : undefined, cardIconColor: d.type === 'info' ? d.cardIconColor || undefined : undefined, display: d.display, tag: d.tag, ask: d.ask, facts: d.facts, view: d.view, order: d.order, hidden: d.hidden, videoUrl: d.type === 'info' ? d.videoUrl || undefined : undefined, previewOpen: d.type === 'info' && !d.kind && !!d.cardStyle }
    }).map(live)
  })

  // Same order as the dock, so "19 / 65" and the arrows match what you see there.
  const otherScenesForHotspot = computed(() =>
    inDockOrder(sceneChips.value).filter(s => s.id !== selectedSceneId.value && s.ready).map(s => ({ id: s.id, label: s.label, imageUrl: s.imageUrl, group: s.group ?? null }))
  )

  // Destination suggestions for the arrow being placed or edited: rooms that
  // already link here, the rooms either side in the tour, the same category.
  const roomHints = computed(() => {
    const current = selectedSceneId.value
    const rooms = inDockOrder(sceneChips.value).filter(s => s.ready || s.id === current)
    return roomLinkInfo(current, rooms, hotspotsByScene.value, quickEditHotspotId.value ?? editorStore.selectedHotspotId)
  })

  const plotCount = computed(() =>
    Object.values(hotspotsByScene.value).reduce((n, list) => n + list.filter(h => h.kind === 'plot').length, 0)
  )

  const zoneCount = computed(() =>
    Object.values(hotspotsByScene.value).reduce((n, list) => n + list.filter(h => h.kind === 'zone').length, 0)
  )

  const isShapeTrace = computed(() => traceMode.value === 'plot' || traceMode.value === 'zone' || traceMode.value === 'object' || traceMode.value === 'area')

  /** True while drawing a closed shape (plot / estate) with enough points to close it; a screen has exactly 4. */
  const traceClosable = computed(() =>
    isTracing.value && (traceMode.value === 'screen' ? tracePoints.value.length === 4 : isShapeTrace.value && tracePoints.value.length >= 3)
  )

  /** True when the current drawing can be finished (shapes: 3+, road paths: 2+, screens: 4). */
  const traceCanFinish = computed(() =>
    isTracing.value && (traceClosable.value || (traceMode.value === 'road' && tracePoints.value.length >= 2))
  )

  watch(inlineEditMode, (editing) => {
    if (!editing) deleteCandidate.value = null
  })

  watch(deleteCandidate, (candidate) => {
    if (!candidate) return
    const validTargetId = sceneChips.value.some(s => s.id === candidate.targetSceneId && s.id !== candidate.sceneId)
      ? (candidate.targetSceneId || '')
      : sceneChips.value.find(s => s.id !== candidate.sceneId)?.id || ''
    editDraft.value = draftFromHotspot(candidate, validTargetId)
  })

  // Switching scenes mid-drawing would attach the boundary to the wrong panorama.
  // A hotspot whose quick editor is open is saved where it was placed, and a
  // pending move is dropped (its hotspot isn't in the new scene).
  watch(selectedSceneId, (_next, prev) => {
    if (isTracing.value) cancelTracing()
    if (prev && quickEditHotspotId.value) commitOpenQuickEdit(prev)
    if (repositioningHotspotId.value) {
      repositioningHotspotId.value = null
      if (editorStore.mode === 'hotspot') editorStore.setMode('view')
    }
  })

  // ── Tracing ────────────────────────────────────────────────

  function startTracing() {
    traceMode.value = 'surface'
    redrawPlotId.value = null
    isTracing.value = true
    tracePoints.value = []
    showToast(editDraft.value.type === 'scene_link'
      ? 'Click the 4 corners of the door frame'
      : 'Click 4 corners in the room to pin video', 'success')
  }

  /**
   * Start drawing a plot boundary, an estate/phase outline, or a road path
   * (ground arrow) — or redraw an existing one when `redrawId` is given.
   */
  /** keep: start from the shape's own points, to drag them or add more (instead of drawing again). */
  function startPlotDrawing(redrawId: string | null = null, kind: 'plot' | 'zone' | 'road' | 'object' | 'area' | 'screen' = 'plot', keep = false) {
    if (!selectedSceneId.value) { showToast('Upload a drone or 360 photo first.', 'error'); return }
    if (isLocalSceneId(selectedSceneId.value)) { showToast('Wait for the photo to finish uploading, then draw.', 'error'); return }
    showTypePicker.value = false
    quickEditHotspotId.value = null
    editorStore.setMode('view')
    traceMode.value = kind
    redrawPlotId.value = redrawId
    const target = keep && redrawId ? (hotspotsByScene.value[selectedSceneId.value] ?? []).find(h => h.id === redrawId) : null
    // A screen keeps its 4 corners; shapes their outline.
    const own = kind === 'screen' ? (target?.corners?.length === 4 ? orderCorners(target.corners) ?? target.corners : null) : target?.points
    tracePoints.value = own?.length ? own.map(p => ({ yaw: p.yaw, pitch: p.pitch })) : []
    isTracing.value = true
  }

  /** A point dragged in the viewer. */
  function moveTracePoint(p: { index: number; yaw: number; pitch: number }) {
    if (!isTracing.value || p.index < 0 || p.index >= tracePoints.value.length) return
    tracePoints.value = tracePoints.value.map((q, i) => i === p.index ? { yaw: p.yaw, pitch: p.pitch } : q)
  }

  /** "+" on an edge: a new point between two others. */
  function insertTracePoint(p: { index: number; yaw: number; pitch: number }) {
    if (!isTracing.value || traceMode.value === 'screen' || tracePoints.value.length >= 64) return
    const next = [...tracePoints.value]
    next.splice(Math.max(0, Math.min(p.index, next.length)), 0, { yaw: p.yaw, pitch: p.pitch })
    tracePoints.value = next
  }

  function cancelTracing() {
    isTracing.value = false
    tracePoints.value = []
    redrawPlotId.value = null
  }

  /** Remove one specific corner (tapped in the viewer) while drawing. */
  function removeTracePoint(index: number) {
    if (!isTracing.value || index < 0 || index >= tracePoints.value.length) return
    tracePoints.value = tracePoints.value.filter((_, i) => i !== index)
  }

  function undoTracePoint() {
    if (!isTracing.value || !tracePoints.value.length) return
    tracePoints.value = tracePoints.value.slice(0, -1)
  }

  /** Snap to an existing plot/estate corner on this scene (excluding the shape being redrawn). */
  function snapPoint(p: SphericalPoint): SphericalPoint {
    let best: SphericalPoint | null = null
    let bestDist = SNAP_RADIUS_RAD
    for (const h of activeSceneHotspots.value) {
      if ((h.kind !== 'plot' && h.kind !== 'zone') || h.id === redrawPlotId.value || !h.points) continue
      for (const v of h.points) {
        const d = angularDistance(p, v)
        if (d < bestDist) { bestDist = d; best = v }
      }
    }
    return best ? { yaw: best.yaw, pitch: best.pitch } : p
  }

  function handleUpdateTrace(payload: { yaw: number; pitch: number }) {
    if (!isTracing.value) return
    const point = { yaw: payload.yaw, pitch: payload.pitch }

    if (traceMode.value === 'surface') {
      tracePoints.value = [...tracePoints.value, point]
      if (tracePoints.value.length === 4) {
        editDraft.value.corners = [...tracePoints.value]
        isTracing.value = false
        tracePoints.value = []
        showToast(editDraft.value.type === 'scene_link' ? 'Doorway traced' : 'Spatial mapping complete', 'success')
      } else {
        showToast(`Point ${tracePoints.value.length}/4 captured`, 'success')
      }
      return
    }

    if (traceMode.value === 'screen') {
      // Exactly 4 corners, in any order. Once all 4 are down, drag them instead.
      if (tracePoints.value.length >= 4) {
        showToast('Drag a corner to move it, then press Finish.')
        return
      }
      tracePoints.value = [...tracePoints.value, point]
      // The 4th click finishes (Move corners starts with all 4, so clicks never add one there).
      if (tracePoints.value.length === 4) finishPlotDrawing()
      return
    }

    if (traceMode.value === 'road') {
      // The arrow is painted on the ground plane, which only exists below the horizon.
      if (!isOnGround(point)) { showToast('Click on the road surface, below the horizon.', 'error'); return }
      if (tracePoints.value.length >= MAX_PLOT_POINTS) return
      tracePoints.value = [...tracePoints.value, point]
      return
    }

    // Plot / estate: clicking back on the first corner closes the shape.
    if (tracePoints.value.length >= 3 && angularDistance(point, tracePoints.value[0]) < SNAP_RADIUS_RAD) {
      finishPlotDrawing()
      return
    }
    if (tracePoints.value.length >= MAX_PLOT_POINTS) {
      showToast(`A shape can have up to ${MAX_PLOT_POINTS} corners.`, 'error')
      return
    }
    tracePoints.value = [...tracePoints.value, snapPoint(point)]
  }

  function finishPlotDrawing() {
    if (!isTracing.value || traceMode.value === 'surface') return
    if (traceMode.value === 'screen') { finishScreen(); return }
    const kind = traceMode.value as 'plot' | 'zone' | 'road' | 'object' | 'area'
    const points = [...tracePoints.value]
    const min = kind === 'road' ? 2 : 3
    if (points.length < min) {
      showToast(kind === 'road' ? 'Click at least 2 points along the road, ending where the arrow should point.' : 'Click at least 3 corners.', 'error')
      return
    }
    const redrawId = redrawPlotId.value
    cancelTracing()

    const sceneId = selectedSceneId.value
    const anchor = kind === 'road' ? pathAnchor(points) : sphericalCentroid(points)

    if (redrawId) {
      const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === redrawId)
      if (!hs) return
      const next = { ...draftFromHotspot(hs), points }
      patchHotspotLocal(sceneId, redrawId, { points, yaw: anchor.yaw, pitch: anchor.pitch })
      if (editorStore.selectedHotspotId === redrawId) editDraft.value = { ...editDraft.value, points }
      showToast(kind === 'road' ? 'Arrow updated' : kind === 'object' || kind === 'area' ? 'Outline updated' : 'Boundary updated')
      void sendPatch(sceneId, redrawId, { yaw: anchor.yaw, pitch: anchor.pitch, content: buildContent(next) }, 'Failed to update shape')
      return
    }

    const base = { ...emptyDraft('info'), kind, points }
    const draft: EditDraft =
      kind === 'plot' ? { ...base, label: `${LAND_DEFAULT_LABEL.plot} ${plotCount.value + 1}`, plotStatus: 'available' }
      : kind === 'zone' ? { ...base, label: `Phase ${zoneCount.value + 1}` }
      : kind === 'object' || kind === 'area' ? { ...base, label: '', tag: '', display: 'tag', ask: true, facts: [] }
      : { ...base, label: LAND_DEFAULT_LABEL.road, arrowWidth: 1 }
    const tempId = createHotspot(sceneId, anchor, draft, { openPanel: true })
    if (!tempId) return
    if (kind === 'plot') showToast(points.length === 4 ? 'Plot added. Add size and price, or split it into a grid of plots.' : 'Plot added. Add its size and price.')
    else if (kind === 'zone') showToast('Estate outline added. Give it a name.')
    else if (kind === 'object' || kind === 'area') showToast('Highlight added. Give it a name and a few lines about it.')
    else showToast('Road arrow added. Name the road and adjust the arrow width.')
  }

  /** 4 corners down: a new screen (its panel opens to choose what it shows), or new corners for one. */
  function finishScreen() {
    if (tracePoints.value.length !== 4) { showToast('Click all 4 corners of the screen.', 'error'); return }
    const corners = orderCorners(tracePoints.value)
    if (!corners) {
      showToast("Those 4 corners don't make a screen shape. Click its corners going round it, then try again.", 'error')
      tracePoints.value = []
      return
    }
    const redrawId = redrawPlotId.value
    cancelTracing()
    const sceneId = selectedSceneId.value
    const anchor = sphericalCentroid(corners)
    if (redrawId) {
      const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === redrawId)
      if (!hs) return
      const next = { ...draftFromHotspot(hs), corners }
      patchHotspotLocal(sceneId, redrawId, { corners, yaw: anchor.yaw, pitch: anchor.pitch })
      if (editorStore.selectedHotspotId === redrawId) editDraft.value = { ...editDraft.value, corners }
      showToast('Screen corners updated')
      void sendPatch(sceneId, redrawId, { yaw: anchor.yaw, pitch: anchor.pitch, content: buildContent(next) }, 'Failed to update the screen')
      return
    }
    const draft: EditDraft = { ...emptyDraft('info'), kind: 'screen', corners, label: '', screen: undefined }
    const tempId = createHotspot(sceneId, anchor, draft, { openPanel: true })
    if (tempId) showToast('Screen added. Choose what it shows.')
    $posthog?.capture('screen_traced', { scene_id: sceneId })
  }

  // ── Grid split ─────────────────────────────────────────────

  /**
   * Replaces a 4-corner plot with rows × cols plots in one batch request. The
   * new plots inherit status/size/price and are numbered after the existing ones.
   */
  async function splitPlotIntoGrid(id: string, rows: number, cols: number) {
    const sceneId = selectedSceneId.value
    const parent = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
    if (!parent || parent.kind !== 'plot' || parent.points?.length !== 4) return
    rows = Math.max(1, Math.min(30, Math.floor(rows)))
    cols = Math.max(1, Math.min(30, Math.floor(cols)))
    if (rows * cols < 2) { showToast('Choose at least 2 plots.', 'error'); return }
    if (rows * cols > 200) { showToast('Up to 200 plots at a time — split the block into smaller blocks.', 'error'); return }
    const cells = subdivideBlock(parent.points, rows, cols)
    if (!cells) { showToast('All 4 corners must be on the ground (below the horizon) to split into a grid.', 'error'); return }

    // Number new plots after the current highest "Plot N" so labels stay unique.
    const usedNumbers = Object.values(hotspotsByScene.value).flat()
      .filter(h => h.kind === 'plot' && h.id !== id)
      .map(h => Number(/(\d+)\s*$/.exec(h.label || '')?.[1] ?? 0))
    const start = Math.max(0, ...usedNumbers) + 1
    const shared = draftFromHotspot(parent)

    const drafts = cells.map((points, i) => ({
      ...shared,
      label: `${LAND_DEFAULT_LABEL.plot} ${start + i}`,
      points,
      description: '',
    }))
    const temps: EditorHotspot[] = drafts.map((d, i) => {
      const anchor = sphericalCentroid(d.points!)
      return {
        id: `temp_${Date.now()}_grid${i}`, yaw: anchor.yaw, pitch: anchor.pitch, type: 'info', kind: 'plot',
        label: d.label, points: d.points, plotStatus: d.plotStatus, plotPrice: d.plotPrice, plotSize: d.plotSize, _pending: true,
      }
    })

    // Optimistic: swap the block for its plots immediately.
    editorStore.selectHotspot(null)
    editorStore.setPanel('hotspots')
    hotspotsByScene.value = {
      ...hotspotsByScene.value,
      [sceneId]: [...(hotspotsByScene.value[sceneId] ?? []).filter(h => h.id !== id), ...temps],
    }
    showToast(`Creating ${temps.length} plots…`)

    try {
      const res = await writes.track([id, `create:${sceneId}`], apiFetch(`/scenes/${sceneId}/hotspots/batch`, {
        method: 'POST',
        body: { hotspots: drafts.map((d, i) => buildHotspotPayload(d, temps[i])) },
      }))
      const rowsOut: any[] = unwrap<any>(res)?.hotspots ?? res?.hotspots ?? []
      const created = rowsOut.map(mapDbHotspot)
      for (const h of created) writes.touch(h.id)
      const tempIds = new Set(temps.map(t => t.id))
      hotspotsByScene.value = {
        ...hotspotsByScene.value,
        [sceneId]: [...(hotspotsByScene.value[sceneId] ?? []).filter(h => !tempIds.has(h.id)), ...created],
      }
      showToast(`${created.length} plots created`)
      $posthog?.capture('plot_grid_created', { count: created.length, rows, cols, scene_id: sceneId })
      // Only now remove the original block, so a failed batch never loses it.
      deleteHotspot(id, { silent: true })
    } catch (e: any) {
      const tempIds = new Set(temps.map(t => t.id))
      hotspotsByScene.value = {
        ...hotspotsByScene.value,
        [sceneId]: [...(hotspotsByScene.value[sceneId] ?? []).filter(h => !tempIds.has(h.id)), parent],
      }
      showToast(e?.data?.statusMessage || e?.data?.fields?.[0]?.message || 'Could not create the plots. Try again.', 'error')
    }
  }

  function unwrap<T = any>(value: any): T {
    if (value && typeof value === 'object' && 'data' in value && value.data !== undefined) return value.data as T
    return value as T
  }

  // ── Create ─────────────────────────────────────────────────

  /**
   * Optimistically inserts a hotspot under a temp id and POSTs it. Returns the
   * temp id; later writes against it wait for the real id via resolveRealId().
   */
  function createHotspot(
    sceneId: string,
    pos: { yaw: number; pitch: number },
    d: EditDraft,
    opts: { openPanel?: boolean; existingTempId?: string; quiet?: boolean } = {},
  ): string | null {
    const id = opts.existingTempId || `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const entry: EditorHotspot = {
      id, yaw: pos.yaw, pitch: pos.pitch, type: d.type, label: d.label || defaultLabel(d), url: d.url,
      targetSceneId: d.targetSceneId, description: d.description, icon: d.icon, navColor: d.navColor, floorLabel: d.floorLabel, labelColor: d.labelColor,
      labelBold: d.labelBold, scale: d.scale, hoverScale: d.hoverScale, strokeScale: d.strokeScale,
      corners: d.corners, imageUrl: d.imageUrl, kind: d.kind, screen: d.screen, points: d.points, plotStatus: d.plotStatus,
      plotPrice: d.plotPrice, plotSize: d.plotSize, linkStyle: d.type === 'scene_link' ? d.linkStyle : undefined, versions: d.versions, cardStyle: d.type === 'info' ? d.cardStyle || undefined : undefined, cardColor: d.type === 'info' ? d.cardColor || undefined : undefined, cardIconColor: d.type === 'info' ? d.cardIconColor || undefined : undefined, display: d.display, tag: d.tag, ask: d.ask, facts: d.facts, view: d.view, order: d.order, hidden: d.hidden, videoUrl: d.type === 'info' ? d.videoUrl || undefined : undefined, _pending: true,
    }
    const exists = (hotspotsByScene.value[sceneId] ?? []).some(h => h.id === id)
    if (exists) replaceHotspot(sceneId, id, entry)
    else hotspotsByScene.value = { ...hotspotsByScene.value, [sceneId]: [...(hotspotsByScene.value[sceneId] ?? []), entry] }

    if (opts.quiet) {
      // Made on the side (an arrow back in another room): selection stays put.
    } else if (opts.openPanel) {
      editDraft.value = { ...d }
      editorStore.selectHotspot(id)
      editorStore.setPanel('hotspots')
    } else {
      editorStore.selectHotspot(null)
    }

    if (isLocalSceneId(sceneId)) {
      showToast('Hotspot saved locally. It will sync when upload completes.')
      return id
    }

    const beforeCount = hotspotCount.value - 1
    hotspotSaveInFlight.value = true
    // `create:<scene>` lets the realtime filter recognise the INSERT echo, which
    // can arrive before this response tells us the new row's id.
    const created = writes.track([id, `create:${sceneId}`], apiFetch(`/scenes/${sceneId}/hotspots`, { method: 'POST', body: buildHotspotPayload(d, pos) }))
      .then(response => {
        const row = unwrap<any>(response)?.hotspot || response?.hotspot
        if (!row) throw new Error('Empty create response')
        const mapped = mapDbHotspot(row)
        // A reload that left before this POST landed won't have the row: keep ours.
        writes.touch(mapped.id)
        tempIdOf.set(mapped.id, id)
        realIdOf.set(id, mapped.id)
        // A move started on the temp id keeps going on the real one.
        if (repositioningHotspotId.value === id) repositioningHotspotId.value = mapped.id
        const list = hotspotsByScene.value[sceneId] ?? []
        const local = list.find(h => h.id === id)
        // Edits made while the POST was in flight are already queued against
        // the real id; keep showing them rather than the as-created row.
        const editedMeanwhile = patchSeq.has(id)
        const next = local && editedMeanwhile ? { ...mapped, ...local, id: mapped.id, _pending: undefined } : mapped
        // A refetch that ran while this POST was in flight may already contain
        // the new row — drop the temp entry and put our copy in its place.
        const alreadyFetched = list.some(h => h.id === mapped.id)
        if (alreadyFetched) {
          replaceHotspot(sceneId, id, null)
          replaceHotspot(sceneId, mapped.id, next)
        } else if (local) {
          replaceHotspot(sceneId, id, next)
        }
        if (editorStore.selectedHotspotId === id) editorStore.selectHotspot(mapped.id)
        if (!opts.openPanel && !opts.quiet) showToast(beforeCount === 0 ? 'Your tour is now interactive' : 'Hotspot added')
        $posthog?.capture('hotspot_added', { hotspot_type: mapped.type, hotspot_kind: mapped.kind, scene_id: sceneId })
        return mapped.id
      })
      .catch(e => {
        replaceHotspot(sceneId, id, null)
        if (editorStore.selectedHotspotId === id) {
          editorStore.selectHotspot(null)
          if (opts.openPanel) editorStore.setPanel('scenes')
        }
        showToast(e?.data?.statusMessage || e?.data?.fields?.[0]?.message || 'Could not add hotspot. Try again.', 'error')
        return null
      })
      .finally(() => {
        pendingCreates.delete(id)
        hotspotSaveInFlight.value = pendingCreates.size > 0
      })
    pendingCreates.set(id, created)
    return id
  }

  // ── Placement ──────────────────────────────────────────────

  function resolveTargetSceneId(currentSceneId: string): string | null {
    // The likeliest room (one that links here, else the next one along) so the
    // picker opens on it instead of always on the next scene.
    if (currentSceneId === selectedSceneId.value) {
      const best = roomHints.value.suggestions[0]?.id
      if (best) return best
    }
    const ordered = sceneChips.value.map(s => s.id)
    if (ordered.length < 2) return null
    const idx = ordered.findIndex(id => id === currentSceneId)
    if (idx === -1) return ordered[0]
    const next = ordered[(idx + 1) % ordered.length]
    return next === currentSceneId ? null : next
  }

  function onOpenTypePicker() { showTypePicker.value = true }

  function onTypePicked(userType: 'move' | 'info' | 'media' | 'link' | 'plot' | 'beacon' | 'road' | 'zone') {
    showTypePicker.value = false
    if (userType === 'plot' || userType === 'zone' || userType === 'road') { startPlotDrawing(null, userType); return }
    if (userType === 'beacon') { placeLandMarker(userType); return }
    const typeMap = { move: 'scene_link', info: 'info', media: 'video', link: 'url' } as const
    hotspotDraftType.value = typeMap[userType]
    hotspotDraftKind.value = null
    editorStore.setMode('hotspot')
  }

  function placeHotspotDirect(userType: 'info' | 'nav') {
    showTypePicker.value = false
    hotspotDraftType.value = userType === 'nav' ? 'scene_link' : 'info'
    hotspotDraftKind.value = null
    editorStore.setMode('hotspot')
  }

  /** Beacon / access-road pins: same click-to-place flow as info hotspots. */
  function placeLandMarker(kind: 'beacon' | 'road') {
    if (isTracing.value) cancelTracing()
    showTypePicker.value = false
    hotspotDraftType.value = 'info'
    hotspotDraftKind.value = kind
    editorStore.setMode('hotspot')
  }

  function onCancelPlacement() {
    hotspotDraftKind.value = null
    repositioningHotspotId.value = null
    editorStore.setMode('view')
  }

  function onQuickEditCancel() {
    const id = quickEditHotspotId.value
    quickEditHotspotId.value = null
    if (id) {
      const sceneId = selectedSceneId.value
      const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
      // Only the never-submitted draft is discarded; a create already in flight is not.
      if (hs?._pending && !pendingCreates.has(id)) replaceHotspot(sceneId, id, null)
    }
    editorStore.selectHotspot(null)
  }

  async function handleViewerAddHotspot({ yaw, pitch, screenX, screenY }: { yaw: number; pitch: number; screenX: number; screenY: number }) {
    if (repositioningHotspotId.value) {
      await repositionHotspot(repositioningHotspotId.value, yaw, pitch)
      return
    }
    if (addingHotspot.value) return
    // Placing the next hotspot while the last one's quick editor is still open:
    // save that one as it stands instead of leaving an unsaved draft behind.
    commitOpenQuickEdit()

    const sceneId = selectedSceneId.value
    if (!sceneId) { showToast('Create or upload a scene first.', 'error'); return }

    const type = hotspotDraftType.value
    const kind = hotspotDraftKind.value ?? undefined
    const targetSceneId = type === 'scene_link' ? (resolveTargetSceneId(sceneId) ?? '') : ''
    if (type === 'scene_link' && !targetSceneId) { showToast('Add another scene first, then place a scene-link hotspot.', 'error'); return }

    const tempId = `temp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
    const label = kind ? LAND_DEFAULT_LABEL[kind] : (type === 'scene_link' ? 'Go to next room' : '')
    const optimisticEntry: EditorHotspot = { id: tempId, yaw, pitch, type, kind, label, url: '', targetSceneId, description: '', _pending: true }
    hotspotsByScene.value = { ...hotspotsByScene.value, [sceneId]: [...(hotspotsByScene.value[sceneId] ?? []), optimisticEntry] }

    editDraft.value = { ...emptyDraft(type), label, targetSceneId, kind }
    editorStore.selectHotspot(tempId)
    quickEditHotspotId.value = tempId
    quickEditScreenPos.value = { x: screenX, y: screenY }
    hotspotDraftKind.value = null
    editorStore.setMode('view')
  }

  function submitQuickEdit(openPanel: boolean, sceneId = selectedSceneId.value) {
    const id = quickEditHotspotId.value
    quickEditHotspotId.value = null
    if (!id) return
    const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
    if (!hs) return
    const d = { ...editDraft.value }
    const problem = draftProblem(d)
    if (problem) { quickEditHotspotId.value = id; showToast(problem, 'error'); return }
    // Roads continue into the full panel, which is where the directions link is set.
    createHotspot(sceneId, { yaw: hs.yaw, pitch: hs.pitch }, d, { openPanel: openPanel || d.kind === 'road', existingTempId: id })
    if (d.type === 'scene_link') void addReturnArrow(sceneId, { yaw: hs.yaw, pitch: hs.pitch }, d)
  }

  // ── Arrow back ─────────────────────────────────────────────
  /**
   * After an arrow from `fromId` to the draft's room is saved: when that room
   * has no arrow back yet, add one there, aimed at `fromId` (floor plan when
   * it knows, else opposite the way in) and styled like this one.
   */
  const addReturnArrow = capture('Arrow back', async (fromId: string, pos: { yaw: number; pitch: number }, d: EditDraft) => {
    const toId = d.targetSceneId
    if (!returnArrowsOn.value || !toId || toId === fromId || d.linkStyle === 'interior' || d.linkStyle === 'versions') return
    if (isLocalSceneId(fromId) || isLocalSceneId(toId)) return
    if (hotspotsByScene.value[toId] === undefined) await fetchHotspots(toId)
    const there = hotspotsByScene.value[toId] ?? []
    if (there.some(h => h.type === 'scene_link' && h.targetSceneId === fromId)) return
    const { yaw, source } = returnArrowYaw({ ...walkContext(), linksByScene: hotspotsByScene.value }, fromId, toId, pos.yaw)
    const back: EditDraft = { ...pasteStyle(emptyDraft('scene_link'), copyStyle(d)), targetSceneId: fromId }
    back.label = defaultLabel(back)
    if (!createHotspot(toId, { yaw, pitch: pos.pitch }, back, { quiet: true })) return
    const name = sceneChips.value.find(s => s.id === toId)?.label || 'the other room'
    showToast(source === 'opposite'
      ? `Arrow back added in ${name}. Open it to check where it points.`
      : `Arrow back added in ${name}`)
  })

  /** Saves a hotspot whose quick editor is open, if any (the user moved on to something else). */
  function commitOpenQuickEdit(sceneId = selectedSceneId.value) {
    const id = quickEditHotspotId.value
    if (!id) return
    const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
    if (hs?._pending && !pendingCreates.has(id)) submitQuickEdit(false, sceneId)
    else quickEditHotspotId.value = null
  }

  function onQuickEditDone() { submitQuickEdit(false) }
  function onQuickEditMore() { submitQuickEdit(true) }

  function handleHotspotClick(id: string, isPreviewMode: boolean, selectSceneFn: (id: string) => void) {
    if (!isPreviewMode) return
    const hotspot = activeSceneHotspots.value.find(h => h.id === id)
    if (!hotspot) return
    if (hotspot.type === 'scene_link' && hotspot.targetSceneId) {
      selectSceneFn(hotspot.targetSceneId)
      showToast('Moved to linked scene')
    } else if (hotspot.type === 'url' && hotspot.url) {
      window.open(hotspot.url, '_blank', 'noopener,noreferrer')
    }
  }

  function handleHotspotEdit(id: string) {
    selectHotspot(id)
    editorStore.setPanel('hotspots')
    editorStore.setMode('view')
  }

  function deleteHotspot(id: string, opts: { silent?: boolean } = {}) {
    if (!id || deletingHotspot.value) return
    id = liveId(id)
    const sceneId = selectedSceneId.value

    replaceHotspot(sceneId, id, null)
    if (editorStore.selectedHotspotId === id) editorStore.selectHotspot(null)
    patchSeq.delete(seqKey(id))
    if (!opts.silent) showToast('Hotspot deleted')

    void writes.track(id, resolveRealId(id).then(realId => {
      if (!realId) return // never reached the server
      // The create may have landed after the optimistic removal and re-inserted
      // the row under its real id — drop it again before deleting server-side.
      replaceHotspot(sceneId, realId, null)
      // Queued behind any edit still saving, so a late PATCH can't 404.
      return writes.track(realId, serial.run(realId, () => apiFetch(`/hotspots/${realId}`, { method: 'DELETE' })))
        .catch(e => {
          if (e?.status === 404 || e?.statusCode === 404) return // already gone
          writes.forget(realId)
          fetchHotspots(sceneId)
          showToast(e?.data?.statusMessage || 'Failed to delete hotspot', 'error')
        })
    }))
  }

  function handleHotspotReposition(id: string) {
    id = liveId(id)
    if (quickEditHotspotId.value !== id) commitOpenQuickEdit()
    const hs = activeSceneHotspots.value.find(h => h.id === id)
    if (hs?.kind === 'plot' || hs?.kind === 'zone' || (hs?.kind === 'road' && (hs.points?.length ?? 0) >= 2)) {
      // A shape's position is its outline/path — "reposition" means redraw it.
      selectHotspot(id)
      startPlotDrawing(id, hs.kind)
      return
    }
    repositioningHotspotId.value = id
    editorStore.setMode('hotspot')
    showToast('Click where the hotspot should go')
  }

  function repositionHotspot(id: string, yaw: number, pitch: number) {
    id = liveId(id)
    const sceneId = selectedSceneId.value
    repositioningHotspotId.value = null
    editorStore.setMode('view')

    // Use the actual dropped position for ALL hotspot types.
    // Previously scene_link was forced to -0.8 rad regardless of where the user
    // dropped it — every repositioned nav hotspot ended up near the floor.
    patchHotspotLocal(sceneId, id, { yaw, pitch })
    showToast('Hotspot repositioned')

    return sendPatch(sceneId, id, { yaw, pitch }, 'Failed to reposition hotspot')
  }

  function selectHotspot(id: string | null) {
    if (id) id = liveId(id)
    editorStore.selectHotspot(id)
    if (!id) return
    const hotspot = activeSceneHotspots.value.find(h => h.id === id)
    if (hotspot) editDraft.value = draftFromHotspot(hotspot)
  }

  function patchHotspotDraft(patch: Partial<EditDraft>) { editDraft.value = { ...editDraft.value, ...patch } }

  /** Move ⇄ Info ⇄ Media ⇄ Link on the open hotspot; saved with Save / Apply as usual. */
  function changeHotspotType(to: UserHotspotType) {
    const target = resolveTargetSceneId(selectedSceneId.value) ?? ''
    editDraft.value = switchDraftType(editDraft.value, to, target)
  }

  function closeHotspotPanel() {
    editorStore.setPanel(null)
    editorStore.setMode('view')
    editorStore.selectHotspot(null)
  }

  // ── Highlight list (side panel) ────────────────────────────
  function patchHighlight(id: string, patch: Partial<EditorHotspot>, errorMsg: string) {
    const sceneId = selectedSceneId.value
    const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
    if (!hs) return
    patchHotspotLocal(sceneId, id, patch)
    if (editorStore.selectedHotspotId === id) editDraft.value = { ...editDraft.value, ...(patch as any) }
    void sendPatch(sceneId, id, { content: buildContent({ ...draftFromHotspot({ ...hs, ...patch }) }) }, errorMsg)
  }

  /** The scene's highlights in a new order (the order a guided visit shows them). */
  function reorderHighlights(ids: string[]) {
    const sceneId = selectedSceneId.value
    const list = hotspotsByScene.value[sceneId] ?? []
    ids.forEach((id, i) => {
      const hs = list.find(h => h.id === id)
      if (hs && hs.order !== i) patchHighlight(id, { order: i }, 'Could not save the new order')
    })
  }

  /** Door portal: save which way visitors face on arrival (picked while standing in that room). */
  function setDoorArrival(sceneId: string, id: string, view: { yaw: number; pitch: number; zoom: number }) {
    const hs = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)
    if (!hs) return false
    patchHotspotLocal(sceneId, id, { view })
    if (editorStore.selectedHotspotId === id) editDraft.value = { ...editDraft.value, view }
    if (!isLocalSceneId(sceneId)) void sendPatch(sceneId, id, { content: buildContent(draftFromHotspot({ ...hs, view })) }, 'Could not save the arrival view')
    return true
  }

  function setHighlightHidden(id: string, hidden: boolean) {
    patchHighlight(id, { hidden: hidden || undefined }, hidden ? 'Could not hide it' : 'Could not show it')
    showToast(hidden ? 'Hidden from visitors' : 'Visitors can see it again')
  }

  function confirmDeleteHotspot() {
    const id = editorStore.selectedHotspotId
    if (id) deleteHotspot(id)
  }

  /** addBack: also add the arrow back when the room it leads to has none (the panel's checkbox). */
  function saveHotspotEdit(opts?: { addBack?: boolean }) {
    const addBack = opts?.addBack !== false
    const id = editorStore.selectedHotspotId
    if (!id || savingHotspot.value) return
    const sceneId = selectedSceneId.value
    const d = editDraft.value
    const problem = draftProblem(d)
    if (problem) { showToast(problem, 'error'); return }
    const content = buildContent(d)
    const patch: any = {
      type: d.type,
      label: d.label.trim().slice(0, HOTSPOT_LABEL_MAX) || defaultLabel(d),
      content,
    }
    if (d.type === 'scene_link' && d.targetSceneId) patch.target_scene_id = d.targetSceneId
    const before = (hotspotsByScene.value[sceneId] ?? []).find(h => h.id === id)

    patchHotspotLocal(sceneId, id, {
      type: d.type, label: patch.label, description: content.text, url: content.url, targetSceneId: patch.target_scene_id,
      icon: d.icon || undefined, navColor: d.navColor || undefined, floorLabel: d.floorLabel || undefined, labelColor: d.labelColor || undefined, labelBold: d.labelBold || undefined,
      scale: Number(d.scale), hoverScale: Number(d.hoverScale), strokeScale: Number(d.strokeScale),
      corners: d.corners, imageUrl: d.imageUrl, kind: d.kind, screen: d.screen, points: d.points, plotStatus: d.plotStatus,
      plotPrice: d.plotPrice, plotSize: d.plotSize, linkStyle: d.type === 'scene_link' ? d.linkStyle : undefined, versions: d.versions,
      cardStyle: d.type === 'info' ? d.cardStyle || undefined : undefined, cardColor: d.type === 'info' ? d.cardColor || undefined : undefined, cardIconColor: d.type === 'info' ? d.cardIconColor || undefined : undefined, display: d.display, tag: d.tag, ask: d.ask, facts: d.facts, view: d.view, order: d.order, hidden: d.hidden, videoUrl: d.type === 'info' ? d.videoUrl || undefined : undefined,
    })

    showToast('Hotspot updated')

    if (isLocalSceneId(sceneId)) return // synced with the scene once its upload completes
    void sendPatch(sceneId, id, patch, 'Failed to update hotspot')
    if (addBack && before && d.type === 'scene_link') void addReturnArrow(sceneId, { yaw: before.yaw, pitch: before.pitch }, d)
  }

  // ── Copy and paste a hotspot's look (Canva-style "Copy style") ──────────────
  const copiedStyle = ref<HotspotStyle | null>(typeof window !== 'undefined' ? loadCopiedStyle() : null)

  function copyHotspotStyle() {
    if (!editorStore.selectedHotspotId) return
    const style = copyStyle(editDraft.value)
    copiedStyle.value = style
    saveCopiedStyle(style)
    showToast('Style copied. Select another hotspot and press Paste style.')
  }

  /** Saves the style onto one hotspot that isn't open in the panel. */
  function restyle(sceneId: string, h: EditorHotspot, style: HotspotStyle) {
    const d = pasteStyle(draftFromHotspot(h), style)
    patchHotspotLocal(sceneId, h.id, {
      icon: d.icon || undefined, navColor: d.navColor || undefined, labelColor: d.labelColor || undefined,
      labelBold: d.labelBold || undefined, scale: Number(d.scale), hoverScale: Number(d.hoverScale),
      strokeScale: Number(d.strokeScale), arrowWidth: d.arrowWidth,
    })
    if (!isLocalSceneId(sceneId)) void sendPatch(sceneId, h.id, { content: buildContent(d) }, 'Failed to paste the style')
  }

  /** Pastes onto the open hotspot and saves it (with any other edits made to it). */
  function pasteHotspotStyle() {
    const style = copiedStyle.value
    if (!style || !editorStore.selectedHotspotId) return
    editDraft.value = pasteStyle(editDraft.value, style)
    saveHotspotEdit({ addBack: false })
  }

  /**
   * Every hotspot of the copied kind in every scene. Scenes whose hotspots
   * haven't been loaded yet are loaded first, so none is skipped.
   */
  const pastingToTour = ref(false)
  async function pasteStyleToTour() {
    const style = copiedStyle.value
    if (!style || pastingToTour.value) return
    pastingToTour.value = true
    try {
      const missing = sceneChips.value.map(c => c.id).filter(id => !isLocalSceneId(id) && hotspotsByScene.value[id] === undefined)
      if (missing.length) await Promise.all(missing.map(id => fetchHotspots(id)))
      const open = editorStore.selectedHotspotId
      let count = 0
      let sceneCount = 0
      for (const [sceneId, list] of Object.entries(hotspotsByScene.value)) {
        const targets = (list ?? []).filter(h => sameFamily(style, draftFromHotspot(h)))
        if (!targets.length) continue
        sceneCount++
        for (const h of targets) {
          if (h.id === open) editDraft.value = pasteStyle(editDraft.value, style)
          restyle(sceneId, h, style)
          count++
        }
      }
      showToast(count
        ? `Style pasted on ${count} hotspot${count === 1 ? '' : 's'} in ${sceneCount} scene${sceneCount === 1 ? '' : 's'}`
        : 'No hotspots of this kind in the tour')
    } finally {
      pastingToTour.value = false
    }
  }

  /** From the hover menu: copy any hotspot's look without opening it. */
  function copyStyleFrom(id: string) {
    id = liveId(id)
    const h = activeSceneHotspots.value.find(x => x.id === id)
    if (!h) return
    const d = editorStore.selectedHotspotId === id ? editDraft.value : draftFromHotspot(h)
    const style = copyStyle(d)
    copiedStyle.value = style
    saveCopiedStyle(style)
    showToast('Style copied. Hover another hotspot and press Paste style.')
  }

  /** From the hover menu: paste onto any hotspot and save it, without opening it. */
  function pasteStyleOnto(id: string) {
    const style = copiedStyle.value
    if (!style) return
    id = liveId(id)
    if (editorStore.selectedHotspotId === id) { pasteHotspotStyle(); return }
    const h = activeSceneHotspots.value.find(x => x.id === id)
    if (!h) return
    restyle(selectedSceneId.value, h, style)
    showToast(sameFamily(style, draftFromHotspot(h)) ? 'Style pasted' : 'Different kind of hotspot: size and label style pasted')
  }

  /** A new hotspot (quick editor): the look goes on the draft; Save keeps it. */
  function pasteStyleToDraft() {
    if (copiedStyle.value) editDraft.value = pasteStyle(editDraft.value, copiedStyle.value)
  }

  /** Every hotspot of the copied kind in this scene. */
  const styleTargetsInScene = computed(() => {
    const style = copiedStyle.value
    return style ? activeSceneHotspots.value.filter(h => sameFamily(style, draftFromHotspot(h))) : []
  })

  function pasteStyleToScene() {
    const style = copiedStyle.value
    if (!style) return
    const sceneId = selectedSceneId.value
    const targets = styleTargetsInScene.value
    const open = editorStore.selectedHotspotId
    for (const h of targets) {
      if (h.id === open) editDraft.value = pasteStyle(editDraft.value, style)
      restyle(sceneId, h, style)
    }
    showToast(targets.length === 1 ? 'Style pasted on 1 hotspot' : `Style pasted on ${targets.length} hotspots`)
  }

  function handleHotspotDragDrop(payload: { id: string; yaw: number; pitch: number }) {
    void repositionHotspot(payload.id, payload.yaw, payload.pitch)
  }

  /** Placed but not saved yet: its quick editor is still open. */
  function isDraftHotspot(h: EditorHotspot): boolean {
    return !!h._pending && isTempId(h.id) && !pendingCreates.has(h.id) && !realIdOf.has(h.id)
  }

  return {
    setDoorArrival,
    liveId,
    isDraftHotspot,
    editDraft,
    savingHotspot,
    addingHotspot,
    deletingHotspot,
    quickEditHotspotId,
    quickEditScreenPos,
    repositioningHotspotId,
    hotspotDraftType,
    hotspotDraftKind,
    showTypePicker,
    isTracing,
    traceMode,
    tracePoints,
    traceClosable,
    traceCanFinish,
    redrawPlotId,
    splitPlotIntoGrid: capture('Split into plots', splitPlotIntoGrid),
    deleteCandidate,
    inlineEditMode,
    activeSceneHotspots,
    hotspotCount,
    activeSceneHotspotsWithPreview,
    otherScenesForHotspot,
    roomHints,
    startTracing,
    startPlotDrawing,
    cancelTracing,
    undoTracePoint,
    reorderHighlights: capture('Reorder highlights', reorderHighlights),
    setHighlightHidden: capture('Hide highlight', setHighlightHidden),
    removeTracePoint,
    moveTracePoint,
    insertTracePoint,
    finishPlotDrawing: capture('Draw shape', finishPlotDrawing),
    handleUpdateTrace,
    placeHotspotDirect,
    placeLandMarker,
    onOpenTypePicker,
    onTypePicked,
    onCancelPlacement,
    onQuickEditCancel,
    handleViewerAddHotspot: capture('Place hotspot', handleViewerAddHotspot),
    handleHotspotDragDrop: capture('Move hotspot', handleHotspotDragDrop),
    onQuickEditDone: capture('Add hotspot', onQuickEditDone),
    onQuickEditMore: capture('Add hotspot', onQuickEditMore),
    handleHotspotClick,
    handleHotspotEdit,
    deleteHotspot: capture('Delete hotspot', deleteHotspot),
    handleHotspotReposition,
    selectHotspot,
    patchHotspotDraft,
    changeHotspotType,
    closeHotspotPanel,
    confirmDeleteHotspot: capture('Delete hotspot', confirmDeleteHotspot),
    saveHotspotEdit: capture('Edit hotspot', saveHotspotEdit),
    copiedStyle,
    styleTargetsInScene,
    copyHotspotStyle,
    pasteHotspotStyle: capture('Paste style', pasteHotspotStyle),
    pasteStyleToScene: capture('Paste style to scene', pasteStyleToScene),
    pasteStyleToDraft,
    copyStyleFrom,
    pasteStyleOnto: capture('Paste style', pasteStyleOnto),
    pasteStyleToTour: capture('Paste style to tour', pasteStyleToTour),
    pastingToTour,
  }
}
