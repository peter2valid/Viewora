<template>
  <div ref="rootEl" class="psv-root">
    <div ref="containerEl" :class="['psv-canvas', { 'psv-canvas--ready': state === 'ready', 'psv-canvas--focused': isFocusing, 'psv--tracing': isTracing }]" />

    <!-- Error -->
    <div v-if="state === 'error'" class="psv-overlay psv-overlay--error">
      <div class="psv-overlay-card">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="psv-overlay-icon">
          <circle cx="12" cy="12" r="9" />
          <path d="M12 8v4M12 16h.01" />
        </svg>
        <div class="psv-overlay-copy">
          <p class="psv-overlay-title">Panorama couldn't load</p>
          <p class="psv-overlay-msg">{{ errorMessage }}</p>
        </div>
        <div class="psv-overlay-actions">
          <button class="psv-overlay-btn" @click="retryCurrentScene">Retry</button>
        </div>
      </div>
    </div>

    <!-- Empty: no image URL provided -->
    <div v-if="state === 'empty'" class="psv-overlay">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" class="psv-overlay-icon">
        <circle cx="12" cy="12" r="9" />
        <path d="M3.6 9h16.8M3.6 15h16.8M12 3a9 9 0 0 1 0 18M12 3a9 9 0 0 0 0 18" />
      </svg>
      <p class="psv-overlay-msg">No panorama loaded</p>
    </div>



    <!-- Cinematic Vignette -->
    <div :class="['psv-vignette', { 'psv-vignette--active': isFocusing }]" />

    <!-- Hotspot action menu — always available in editor context -->
    <div class="psv-menu-layer" aria-hidden="true" ref="menuLayerRef">
      <HotspotActionMenu
        :visible="menu.visible"
        :right-px="menuGeom.right"
        :vert-px="menuGeom.vert"
        @edit="onMenuEdit"
        @delete="onMenuDelete"
        @reposition="onMenuReposition"
        :can-paste="!!props.canPasteStyle"
        @copy-style="onMenuCopyStyle"
        @paste-style="onMenuPasteStyle"
        @menu-enter="onMenuEnter"
        @menu-leave="onMenuLeave"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { attachSceneLimit, type SceneLimit } from '~/shared/focus/sceneLimits'
import { ref, reactive, watch, onMounted, onUnmounted, onBeforeUnmount } from 'vue'
import '@photo-sphere-viewer/compass-plugin/index.css'
import type { ScenePhotoPreview } from '~/features/editor/composables/usePhotoSaves'
import type { TourScene } from '~/domain/scene'
import { createPhotoPreviewLayer } from '~/shared/utils/viewerAdapters/photoPreview'
import type { Hotspot } from '~/domain/hotspot'
import { errorLogger } from '~/utils/errorLogger'
import {
  initViewer,
  loadScene,
  nudgeRender,
  syncHotspots,
  destroy,
  renderTrace,
  traceMidHandles,
  clearTrace,
  isTraceMarkerId,
  getHotspotScreenPos,
  hotspotDrawPosition,
  moveHotspotMarkers,
  focusHotspot,
  toggleHotspotActive,
  applyLiveSettings,
  setNadirCover,
  openSettings,
  toggleAutorotate,
  toggleStereo,
  type PsvViewerHandle,
  type InitViewerOptions,
  type LiveViewerSettings,
  isBadgeLink,
} from '~/shared/utils/viewerAdapters/psvAdapter'
import HotspotActionMenu from '~/features/viewer/panorama/HotspotActionMenu.vue'
import { attachSpotlights, isSpotlightMarkerId, spotlightWeakDevice, type SpotlightController } from '~/shared/spotlight'
import { attachScreens, screenItems, type ScreensController } from '~/shared/screens'

const props = defineProps<{
  /** A hotspot style is copied: the hover menu offers Paste style. */
  canPasteStyle?: boolean
  scene: TourScene | null
  hotspots?: Hotspot[]
  /** Editor: an edit being saved, shown over the photo until the real one is ready. */
  photoPreview?: ScenePhotoPreview | null
  isEditing?: boolean
  /** The editor: the view never turns by itself. */
  noAutorotate?: boolean
  isTracing?: boolean
  tracePoints?: Array<{ yaw: number; pitch: number }>
  traceClosable?: boolean
  /** Draw the trace as an open path (road arrows) instead of a closed shape. */
  traceOpen?: boolean
  /** A screen's 4 corners: no "+" handles to add points. */
  traceCorners?: boolean
}>()

const emit = defineEmits<{
  (e: 'loaded'): void
  (e: 'error', err: Error): void
  (e: 'add-hotspot', payload: { yaw: number; pitch: number; screenX: number; screenY: number }): void
  (e: 'hotspot-click', id: string): void
  (e: 'hotspot-edit', id: string): void
  (e: 'hotspot-copy-style', id: string): void
  (e: 'hotspot-paste-style', id: string): void
  (e: 'hotspot-delete', id: string): void
  (e: 'hotspot-reposition', id: string): void
  (e: 'hotspot-drag-drop', payload: { id: string; yaw: number; pitch: number }): void
  (e: 'update-trace', payload: { yaw: number; pitch: number }): void
  (e: 'close-trace'): void
  (e: 'remove-trace-point', index: number): void
  /** A drawn point dragged somewhere else. */
  (e: 'move-trace-point', payload: { index: number; yaw: number; pitch: number }): void
  /** "+" on an edge: a new point at `index`. */
  (e: 'insert-trace-point', payload: { index: number; yaw: number; pitch: number }): void
}>()

type State = 'loading' | 'ready' | 'error' | 'empty'

const containerEl = ref<HTMLElement | null>(null)
/** Wraps the panorama and the action menu layer, so hover tracking sees both. */
const rootEl = ref<HTMLElement | null>(null)
const handle = ref<PsvViewerHandle | null>(null)

// Object Spotlight (shared/spotlight): the same callouts as the public tour, so
// they can be tried here. They stand aside while placing a hotspot, drawing a
// boundary, using a hotspot's menu or switching scenes.
let spotlightCtl: SpotlightController | null = null
function attachSpotlightsTo(h: PsvViewerHandle | null, sceneId: string | undefined) {
  detachSpotlights()
  if (!h) return
  attachScreensTo(h)
  try {
    spotlightCtl = attachSpotlights(h, {
      isBlocked: () => !!props.isEditing || !!props.isTracing || menu.locked || sceneLoadInProgress
        || state.value !== 'ready' || dragTracker.active,
      // Phones: the open spotlight's sheet needs the bottom of the screen, so
      // the editor's tool bar and scene strip step aside (main.css).
      onStart: () => { closeMenu(); document.documentElement.classList.add('vo-editor-spot') },
      onEnd: () => document.documentElement.classList.remove('vo-editor-spot'),
      lite: spotlightWeakDevice,
      // Rings can be dragged off a hotspot here; useEditorSpotlights saves the move.
      editRings: true,
      edit: (id) => emit('hotspot-edit', id),
    })
    if (sceneId) spotlightCtl.setScene(sceneId)
  } catch {
    spotlightCtl = null // the editor works the same without them
  }
}
function detachSpotlights() {
  document.documentElement.classList.remove('vo-editor-spot')
  spotlightCtl?.destroy()
  spotlightCtl = null
  screensCtl?.destroy()
  screensCtl = null
}

// Screens (shared/screens): pictures, videos and maps fitted to 4 corners.
// In the editor (noAutorotate) a click on one opens it for editing; they let
// clicks through while placing a hotspot or drawing.
let screensCtl: ScreensController | null = null
function attachScreensTo(h: PsvViewerHandle) {
  try {
    screensCtl = attachScreens(h.viewer, {
      editing: () => !!props.noAutorotate,
      blocked: () => !!props.isEditing || !!props.isTracing || menu.locked || sceneLoadInProgress || state.value !== 'ready',
      onEdit: (id) => { closeMenu(); emit('hotspot-edit', id) },
    })
    showScreens()
  } catch (err) {
    console.warn('[Viewora] Screens failed to start', err)
    screensCtl = null
  }
}
function showScreens() {
  if (!screensCtl) return
  screensCtl.set(screenItems(props.hotspots, !!props.noAutorotate))
  screensCtl.setHidden(false)
}
/** loadScene clears every marker, the hint rings too: put them back for this scene. */
function showSpotlights(sceneId: string) {
  if (!spotlightCtl) return
  spotlightCtl.setScene(sceneId)
  spotlightCtl.reload()
}

// An edited photo shown at once, until the server's version of it is loaded.
let previewLayer: ReturnType<typeof createPhotoPreviewLayer> | null = null
let previewHold: ReturnType<typeof setTimeout> | null = null
/** After the new photo loads, its sharp tiles still need a moment: keep the preview over them. */
const PREVIEW_HOLD_MS = 1500
function showPhotoPreview() {
  if (previewHold) { clearTimeout(previewHold); previewHold = null }
  const p = props.photoPreview
  previewLayer?.set(p && p.sceneId === props.scene?.id ? p : null)
}
function dropPhotoPreview() {
  if (previewHold) { clearTimeout(previewHold); previewHold = null }
  previewLayer?.destroy()
  previewLayer = null
}

/** The photo the viewer last loaded. */
type LoadedPhoto = { id: string; imageUrl: string; tileManifestUrl?: string }
let loadedPhoto: LoadedPhoto | null = null
const photoOf = (s: TourScene): LoadedPhoto => ({ id: s.id, imageUrl: s.imageUrl, tileManifestUrl: s.tileManifestUrl })

const state = ref<State>('loading')
const errorMessage = ref('Unable to load panorama')
const isFocusing = ref(false)
let resizeObserver: ResizeObserver | null = null
let resizeRaf: number | null = null
let loadAbortController: AbortController | null = null
let sceneLoadInProgress = false

// Drag state
const dragTracker = {
  active: false,
  hotspotId: null as string | null,
  startX: 0,
  startY: 0,
  moved: false,
  // Pointer → hotspot anchor (a scene link's pin tip) at grab time, so the
  // pin moves with the hand instead of jumping its tip under the pointer.
  offsetX: 0,
  offsetY: 0,
  // Cached rect — set once on pointerdown, reused per-frame instead of forcing
  // a synchronous layout reflow via getBoundingClientRect() on every pointermove.
  rect: null as DOMRect | null,
}

// ── Hotspot action menu ────────────────────────────────────
const menuLayerRef = ref<HTMLElement | null>(null)
const menu = reactive({ visible: false, locked: false, hotspotId: null as string | null })
let menuRaf: number | null = null
let menuCloseTimer: ReturnType<typeof setTimeout> | null = null
let menuHovered = false
/**
 * The menu stays open while the pointer is within this many px of the point
 * it circles: the buttons sit 58px out (38px wide), so this covers them and
 * the gap between them and the pin with room to spare. Without it the gap
 * was dead space and the menu closed if the pointer took >260ms to cross it.
 */
const MENU_KEEP_RADIUS = 110
/** Default distance of the menu buttons from the point they circle (HotspotActionMenu). */
const MENU_RING_PX = 58
/**
 * Menu geometry for the open hotspot. Pins use the defaults; a "See interior"
 * badge is a wide pill, so the ring is centred on the pill and the right
 * button (Edit) moves out past the pill's edge instead of covering its label.
 */
const menuGeom = reactive({ lift: 0, right: MENU_RING_PX, vert: MENU_RING_PX, keep: MENU_KEEP_RADIUS })
/** Screen point the open menu circles (container px). */
let menuAt: { x: number; y: number } | null = null
/** Last pointer position over the viewer (container px), null once it leaves. */
let pointerAt: { x: number; y: number } | null = null
let hotspotSyncTimer: ReturnType<typeof setTimeout> | null = null
const isAdapterMismatchError = (err: unknown) => {
  const message = err instanceof Error ? err.message : String(err)
  return /right adapter|Invalid panorama configuration|Invalid panorama url/i.test(message)
}

async function retryCurrentScene() {
  if (!props.scene?.imageUrl) return
  closeMenu()
  
  // Cancel any pending load
  if (loadAbortController) {
    loadAbortController.abort()
    loadAbortController = null
  }
  
  state.value = 'loading'
  detachSpotlights()
  try {
    destroy(handle.value)
  } catch { /* noop */ }
  handle.value = null
  await initWithScene(props.scene)
}

/** Gap between the badge's pill and each menu button's edge (px). */
const BADGE_MENU_GAP = 16
/** Menu button radius (HotspotActionMenu: 38px buttons). */
const MENU_BTN_R = 19

/**
 * The badge ("See interior", day / night) whose menu is open. While open it keeps its hover
 * zoom (moving onto a button would otherwise shrink it under the ring) and
 * the ring is placed from the pill's real on-screen box every frame, so the
 * pill sits dead centre with the same gap to Move, Edit and Delete.
 */
let menuBadge: { pill: HTMLElement; marker: HTMLElement } | null = null

function holdBadge(hs: Hotspot) {
  releaseBadge()
  if (!isBadgeLink(hs)) return
  const root = containerEl.value?.querySelector<HTMLElement>(`.vhs-interior[data-vhs-id="${CSS.escape(hs.id)}"]`)
  const pill = root?.querySelector<HTMLElement>('.vhs-interior__pill')
  const marker = root?.closest<HTMLElement>('.psv-marker')
  if (!pill || !marker) return
  const canHover = !window.matchMedia?.('(hover: none)').matches
  marker.style.setProperty('--vhs-menu-scale', String(canHover ? Number(hs.hoverScale || 1.3) : 1))
  marker.classList.add('vhs-menu-open')
  menuBadge = { pill, marker }
}

function releaseBadge() {
  menuBadge?.marker.classList.remove('vhs-menu-open')
  menuBadge = null
}

/** Floor pin: the ring circles the pin's middle (40px tall at scale 1); other hotspots: the point itself. */
function measureMenuGeom(hs: Hotspot) {
  menuGeom.lift = hs.type === 'scene_link' ? 20 * Number(hs.scale || 1) : 0
  menuGeom.right = MENU_RING_PX
  menuGeom.vert = MENU_RING_PX
  menuGeom.keep = MENU_KEEP_RADIUS
}

/** Ring centre and spacing from the held badge's pill, or null if it's gone. */
function badgeAnchor(): { x: number; y: number } | null {
  if (!menuBadge || !menuBadge.pill.isConnected || !containerEl.value) return null
  const r = menuBadge.pill.getBoundingClientRect()
  if (!r.width) return null
  const c = containerEl.value.getBoundingClientRect()
  const right = Math.max(MENU_RING_PX, Math.round(r.width / 2 + BADGE_MENU_GAP + MENU_BTN_R))
  const vert = Math.max(MENU_RING_PX, Math.round(r.height / 2 + BADGE_MENU_GAP + MENU_BTN_R))
  if (right !== menuGeom.right) menuGeom.right = right
  if (vert !== menuGeom.vert) menuGeom.vert = vert
  menuGeom.keep = Math.max(MENU_KEEP_RADIUS, right + 52)
  return { x: r.left + r.width / 2 - c.left, y: r.top + r.height / 2 - c.top }
}

/** Screen point the action menu circles. */
function menuAnchor(hs: Hotspot): { x: number; y: number } | null {
  if (menuBadge) {
    const at = badgeAnchor()
    if (at) return at
  }
  const at = hotspotDrawPosition(hs)
  const pos = getHotspotScreenPos(handle.value, at.yaw, at.pitch)
  if (!pos || !menuGeom.lift) return pos
  return { x: pos.x, y: pos.y - menuGeom.lift }
}

function trackMenuPosition() {
  if (!menu.visible || !menu.hotspotId || !handle.value) return
  const hs = props.hotspots?.find(h => h.id === menu.hotspotId)
  if (hs) {
    const pos = menuAnchor(hs)
    if (pos && menuLayerRef.value) {
      menuAt = pos
      menuLayerRef.value.style.transform = `translate(${pos.x}px, ${pos.y}px)`
    }
  }
  menuRaf = requestAnimationFrame(trackMenuPosition)
}

function openMenu(id: string) {
  const hs = props.hotspots?.find(h => h.id === id)
  if (!hs) return
  if (menuRaf !== null) { cancelAnimationFrame(menuRaf); menuRaf = null }
  measureMenuGeom(hs)
  holdBadge(hs)
  const pos = menuAnchor(hs)
  menu.hotspotId = id
  menuAt = pos
  if (pos && menuLayerRef.value) {
    menuLayerRef.value.style.transform = `translate(${pos.x}px, ${pos.y}px)`
  }
  menu.visible = true
  menuRaf = requestAnimationFrame(trackMenuPosition)
}

function closeMenu() {
  if (menuCloseTimer) { clearTimeout(menuCloseTimer); menuCloseTimer = null }
  if (menuRaf !== null) { cancelAnimationFrame(menuRaf); menuRaf = null }
  releaseBadge()
  menu.visible = false
  menu.locked = false
  menu.hotspotId = null
  menuHovered = false
  menuAt = null
}

function pointerNearMenu(): boolean {
  if (!menuAt || !pointerAt) return false
  return Math.hypot(pointerAt.x - menuAt.x, pointerAt.y - menuAt.y) <= menuGeom.keep
}

/** Close the hover menu shortly, unless the pointer is back near it or on a button by then. */
function scheduleMenuClose(delay: number) {
  if (menuCloseTimer) return
  menuCloseTimer = setTimeout(() => {
    menuCloseTimer = null
    if (!menu.locked && !menuHovered && !pointerNearMenu()) closeMenu()
  }, delay)
}

// Hover menu: kept open while the pointer stays near it, closed once it moves away.
function onMenuPointerMove(e: PointerEvent) {
  if (e.pointerType === 'touch') return
  const rect = containerEl.value?.getBoundingClientRect()
  if (!rect) return
  pointerAt = { x: e.clientX - rect.left, y: e.clientY - rect.top }
  if (!menu.visible || menu.locked || dragTracker.active) return
  if (pointerNearMenu() || menuHovered) {
    if (menuCloseTimer) { clearTimeout(menuCloseTimer); menuCloseTimer = null }
  } else {
    scheduleMenuClose(150)
  }
}

function onMenuPointerLeave() {
  pointerAt = null
  if (menu.visible && !menu.locked) scheduleMenuClose(150)
}

function onMarkerEnterCb(id: string) {
  if (isSpotlightMarkerId(id)) return
  if (menuCloseTimer) { clearTimeout(menuCloseTimer); menuCloseTimer = null }
  if (menu.locked && menu.hotspotId !== id) return
  openMenu(id)
}

function onMarkerLeaveCb(id: string) {
  if (isSpotlightMarkerId(id)) return
  if (menu.locked) return
  if (menu.hotspotId !== id) return
  scheduleMenuClose(260)
}

function onMenuEnter() {
  menuHovered = true
  if (menuCloseTimer) { clearTimeout(menuCloseTimer); menuCloseTimer = null }
}

function onMenuLeave() {
  menuHovered = false
  if (!menu.locked) scheduleMenuClose(150)
}

function onMenuEdit() {
  const id = menu.hotspotId
  closeMenu()
  if (id) emit('hotspot-edit', id)
}

function onMenuCopyStyle() {
  const id = menu.hotspotId
  closeMenu()
  if (id) emit('hotspot-copy-style', id)
}

function onMenuPasteStyle() {
  const id = menu.hotspotId
  closeMenu()
  if (id) emit('hotspot-paste-style', id)
}

function onMenuDelete() {
  const id = menu.hotspotId
  closeMenu()
  if (id) emit('hotspot-delete', id)
}

function onMenuReposition() {
  const id = menu.hotspotId
  closeMenu()
  if (id) emit('hotspot-reposition', id)
}

function resizeViewer() {
  handle.value?.viewer?.resize?.()
}

function scheduleResize() {
  if (resizeRaf != null) return
  resizeRaf = window.requestAnimationFrame(() => {
    resizeRaf = null
    resizeViewer()
  })
}

async function initWithScene(scene: TourScene) {
  if (!containerEl.value || !scene?.imageUrl) return
  
  // Prevent concurrent loads
  if (sceneLoadInProgress) return
  sceneLoadInProgress = true
  
  // Cancel any pending load
  if (loadAbortController) {
    loadAbortController.abort()
  }
  loadAbortController = new AbortController()
  const signal = loadAbortController.signal
  
  state.value = 'loading'
  try {
    // Set timeout for viewer init (15 seconds)
    const timeoutPromise = new Promise<never>((_, reject) => 
      setTimeout(() => reject(new Error('Viewer initialization timeout')), 15000)
    )
    
    const viewerOptions: InitViewerOptions = {
      isEditing: props.isEditing ?? false,
      autorotate: !props.noAutorotate,
      onReady: () => {
        if (signal.aborted) return
        state.value = 'ready'
        emit('loaded')
        if (props.hotspots?.length) {
          syncHotspots(handle.value, props.hotspots)
          void nudgeRender(handle.value)
        }
      },
      onError: (err) => {
        if (signal.aborted) return
        detachSpotlights()
        dropPhotoPreview()
        try { destroy(handle.value) } catch { /* noop */ }
        handle.value = null
        state.value = 'error'
        const errMsg = err?.message || 'Failed to load panorama'
        errorMessage.value = errMsg.length > 80 ? errMsg.substring(0, 77) + '...' : errMsg
        
        // Log viewer error
        errorLogger.logViewerError(err, {
          component: 'PsvViewer',
          action: 'panorama_load',
          sceneId: scene.id,
          metadata: { imageUrl: scene.imageUrl },
        })
        
        emit('error', err)
      },
      onClick: (payload) => {
        if (sceneLoadInProgress) return
        // The click opened a screen for editing: it isn't a click on the panorama.
        if (screensCtl?.claimsTap()) return
        // Clear active hotspots (public viewer)
        if (handle.value && !props.isEditing) {
          props.hotspots?.forEach(h => toggleHotspotActive(handle.value, h.id, false))
        }

        // Dismiss the locked action menu; skip placement for this click
        if (menu.locked) { 
          closeMenu()
          isFocusing.value = false
          return 
        }
        
        isFocusing.value = false
        
        if (props.isTracing) {
          emit('update-trace', payload)
        } else if (props.isEditing) {
          // In editor mode, we want to add a hotspot immediately on click
          emit('add-hotspot', payload)
        }
      },
      onMarkerClick: async (id) => {
        if (sceneLoadInProgress || !handle.value) return
        if (isSpotlightMarkerId(id)) return // its ring opens it by itself
        if (props.isTracing) {
          // While drawing only the trace dots are clickable (CSS disables the
          // rest). The first dot closes the shape once it can be closed; any
          // other dot — or the first before that — removes that corner.
          const m = /^trace-dot-(\d+)$/.exec(id)
          if (!m) return
          const index = Number(m[1])
          if (index === 0 && props.traceClosable) emit('close-trace')
          else emit('remove-trace-point', index)
          return
        }
        if (isTraceMarkerId(id)) return
        if (props.isEditing) {
          // A room link still takes you to its room while placing a hotspot
          // (move/edit/delete stay on the hover menu).
          const clicked = props.hotspots?.find(h => h.id === id)
          if (clicked?.type === 'scene_link' && clicked.targetSceneId) {
            closeMenu()
            isFocusing.value = true
            emit('hotspot-click', id)
            return
          }
          // Lock the radial menu on hotspot click in editor mode
          openMenu(id)
          menu.locked = true
        } else {
          const hs = props.hotspots?.find(h => h.id === id)
          
          // Clear others first
          props.hotspots?.forEach(h => {
             if (h.id !== id && handle.value) toggleHotspotActive(handle.value, h.id, false)
          })

          // For scene_link hotspots, briefly activate the cinematic vignette so the
          // user sees a visual cue that a scene change is coming — matches the dock feel.
          // The blur lifts automatically when the scene watcher fires isFocusing = false.
          if (hs?.type === 'scene_link') {
            isFocusing.value = true
            // Emit immediately so EditorShell calls selectScene() without waiting for animation
            emit('hotspot-click', id)
            return
          }

          // For info hotspots, we trigger cinematic focus and show the custom card
          if (hs?.type === 'info' || hs?.type === 'url' || hs?.type === 'video' || hs?.type === 'youtube') {
            isFocusing.value = true
            if (handle.value) {
              toggleHotspotActive(handle.value, id, true)
              await focusHotspot(handle.value, id)
            }
          }
          emit('hotspot-click', id)
        }
      },
      onMarkerEnter: onMarkerEnterCb,
      onMarkerLeave: onMarkerLeaveCb,
    }
    
    const initPromise = initViewer(containerEl.value, scene, viewerOptions)
    handle.value = await Promise.race([initPromise, timeoutPromise])
    attachSpotlightsTo(handle.value, scene.id)
    loadedPhoto = photoOf(scene)
    dropPhotoPreview()
    if (handle.value) previewLayer = createPhotoPreviewLayer(handle.value.viewer)
    showPhotoPreview()
    scheduleResize()
  } catch (err: any) {
    if (signal.aborted) {
      state.value = 'empty'
      return
    }
    state.value = 'error'
    const errMsg = err?.message || 'Viewer initialisation failed'
    errorMessage.value = errMsg.length > 80 ? errMsg.substring(0, 77) + '...' : errMsg
    
    // Log initialization error
    errorLogger.logViewerError(err instanceof Error ? err : new Error(errMsg), {
      component: 'PsvViewer',
      action: 'init',
      sceneId: scene.id,
      metadata: { imageUrl: scene.imageUrl },
      severity: 'high',
    })
    
    emit('error', err instanceof Error ? err : new Error(String(err)))
  } finally {
    sceneLoadInProgress = false
  }
}

// ── Drawing: drag a point, click it (close / remove), or "+" to add one ──
// PSV pans on mousedown / touchstart, so those are stopped on the trace
// handles and the clicks are handled here instead of by the markers plugin.
const traceDrag = { index: -1, mid: -1, startX: 0, startY: 0, moved: false, rect: null as DOMRect | null, raf: 0, last: null as null | { yaw: number; pitch: number }, el: null as HTMLElement | null }
function traceHandleOf(e: Event): HTMLElement | null {
  if (!props.isTracing) return null
  return (e.target as HTMLElement | null)?.closest?.('[data-trace-i], [data-trace-mid]') as HTMLElement | null
}
function blockPanOnTraceHandle(e: Event) {
  if (traceHandleOf(e)) e.stopPropagation()
}
function traceCoords(e: PointerEvent) {
  const rect = traceDrag.rect
  if (!rect || !handle.value) return null
  try {
    return handle.value.viewer.dataHelper.viewerCoordsToSphericalCoords({ x: e.clientX - rect.left, y: e.clientY - rect.top }) as { yaw: number; pitch: number } | null
  } catch { return null }
}
const wrapYaw = (y: number) => (y > Math.PI ? y - 2 * Math.PI : y)
function onTracePointerDown(e: PointerEvent): boolean {
  const el = traceHandleOf(e)
  if (!el) return false
  traceDrag.index = el.hasAttribute('data-trace-i') ? Number(el.getAttribute('data-trace-i')) : -1
  traceDrag.mid = el.hasAttribute('data-trace-mid') ? Number(el.getAttribute('data-trace-mid')) : -1
  traceDrag.startX = e.clientX
  traceDrag.startY = e.clientY
  traceDrag.moved = false
  traceDrag.rect = containerEl.value?.getBoundingClientRect() ?? null
  traceDrag.el = el.closest('.psv-marker') as HTMLElement | null
  e.stopPropagation()
  e.preventDefault()
  return true
}
function onTracePointerMove(e: PointerEvent): boolean {
  if (traceDrag.index < 0) return traceDrag.mid >= 0
  if (!traceDrag.moved && Math.hypot(e.clientX - traceDrag.startX, e.clientY - traceDrag.startY) > 4) {
    traceDrag.moved = true
    traceDrag.el?.classList.add('is-dragging')
  }
  if (!traceDrag.moved) return true
  const c = traceCoords(e)
  if (c) {
    traceDrag.last = { yaw: wrapYaw(c.yaw), pitch: c.pitch }
    if (!traceDrag.raf) {
      traceDrag.raf = requestAnimationFrame(() => {
        traceDrag.raf = 0
        if (traceDrag.index >= 0 && traceDrag.last) emit('move-trace-point', { index: traceDrag.index, ...traceDrag.last })
      })
    }
  }
  return true
}
function onTracePointerUp(e: PointerEvent): boolean {
  if (traceDrag.index < 0 && traceDrag.mid < 0) return false
  const { index, mid, moved } = traceDrag
  if (traceDrag.raf) { cancelAnimationFrame(traceDrag.raf); traceDrag.raf = 0 }
  traceDrag.el?.classList.remove('is-dragging')
  if (index >= 0 && moved) {
    const c = traceCoords(e)
    if (c) emit('move-trace-point', { index, yaw: wrapYaw(c.yaw), pitch: c.pitch })
  } else if (index >= 0) {
    if (index === 0 && props.traceClosable) emit('close-trace')
    else emit('remove-trace-point', index)
  } else if (mid >= 0) {
    const pts = (props.tracePoints ?? []) as Array<{ yaw: number; pitch: number }>
    const h = traceMidHandles(pts, Boolean(props.traceOpen)).find(m => m.at === mid)
    if (h) emit('insert-trace-point', { index: mid, ...h.p })
  }
  traceDrag.index = -1; traceDrag.mid = -1; traceDrag.moved = false; traceDrag.el = null; traceDrag.last = null
  e.stopPropagation()
  return true
}

// ── Custom Drag-and-Drop Repositioning ──────────────────────────
function onPointerDown(e: PointerEvent) {
  if (onTracePointerDown(e)) return
  if (!props.isEditing) return
  const markerEl = (e.target as HTMLElement).closest('[data-vhs-id]')
  if (!markerEl) return

  dragTracker.hotspotId = markerEl.getAttribute('data-vhs-id')
  dragTracker.startX = e.clientX
  dragTracker.startY = e.clientY
  dragTracker.moved = false
  dragTracker.active = true
  // Cache rect once on pointerdown — avoids getBoundingClientRect() on every
  // pointermove which forces a synchronous layout reflow each frame.
  dragTracker.rect = containerEl.value?.getBoundingClientRect() ?? null
  dragTracker.offsetX = 0
  dragTracker.offsetY = 0
  const hs = props.hotspots?.find(h => h.id === dragTracker.hotspotId)
  const rect = dragTracker.rect
  if (hs && rect) {
    const at = hotspotDrawPosition(hs)
    const anchor = getHotspotScreenPos(handle.value, at.yaw, at.pitch)
    if (anchor) {
      dragTracker.offsetX = anchor.x - (e.clientX - rect.left)
      dragTracker.offsetY = anchor.y - (e.clientY - rect.top)
    }
  }

  e.stopPropagation()
}

function onPointerMove(e: PointerEvent) {
  if (onTracePointerMove(e)) return
  if (!dragTracker.active || !dragTracker.hotspotId || !handle.value) return

  const dx = e.clientX - dragTracker.startX
  const dy = e.clientY - dragTracker.startY

  if (!dragTracker.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
    dragTracker.moved = true
  }

  if (dragTracker.moved) {
    try {
      e.stopPropagation()
      const rect = dragTracker.rect
      if (!rect) return
      const coords = handle.value.viewer.dataHelper.viewerCoordsToSphericalCoords({
        x: e.clientX - rect.left + dragTracker.offsetX,
        y: e.clientY - rect.top + dragTracker.offsetY,
      })
      if (coords) {
        const hs = props.hotspots?.find(h => h.id === dragTracker.hotspotId)
        if (hs) moveHotspotMarkers(handle.value, hs, coords)
        else handle.value.markers.updateMarker({ id: dragTracker.hotspotId, position: coords })
      }
    } catch (err) {
      errorLogger.logHotspotError(err, {
        component: 'PsvViewer',
        action: 'hotspot_drag',
        hotspotId: dragTracker.hotspotId,
      })
    }
  }
}

function onPointerUp(e: PointerEvent) {
  if (onTracePointerUp(e)) return
  if (!dragTracker.active) return

  if (dragTracker.moved && dragTracker.hotspotId && handle.value) {
    e.stopPropagation()
    const rect = dragTracker.rect
    if (rect) {
      const coords = handle.value.viewer.dataHelper.viewerCoordsToSphericalCoords({
        x: e.clientX - rect.left + dragTracker.offsetX,
        y: e.clientY - rect.top + dragTracker.offsetY,
      })
      if (coords) {
        emit('hotspot-drag-drop', { id: dragTracker.hotspotId, yaw: coords.yaw, pitch: coords.pitch })
      }
    }
  }

  dragTracker.active = false
  dragTracker.hotspotId = null
  dragTracker.moved = false
  dragTracker.rect = null
}

// ── Lifecycle ──────────────────────────────────────────────────────────

onMounted(() => {
  if (containerEl.value) {
    resizeObserver = new ResizeObserver(scheduleResize)
    resizeObserver.observe(containerEl.value)
    containerEl.value.addEventListener('pointerdown', onPointerDown, { capture: true })
    containerEl.value.addEventListener('mousedown', blockPanOnTraceHandle, { capture: true })
    containerEl.value.addEventListener('touchstart', blockPanOnTraceHandle, { capture: true })
  }
  rootEl.value?.addEventListener('pointermove', onMenuPointerMove, { passive: true })
  rootEl.value?.addEventListener('pointerleave', onMenuPointerLeave)
  // passive: true — pointermove does not call preventDefault(), so marking it
  // passive lets the browser pipeline touch updates without waiting for JS.
  window.addEventListener('pointermove', onPointerMove, { capture: true, passive: true })
  window.addEventListener('pointerup', onPointerUp, { capture: true, passive: true })
  if (props.scene) void initWithScene(props.scene)
})

onBeforeUnmount(() => {
  if (containerEl.value) {
    containerEl.value.removeEventListener('pointerdown', onPointerDown, { capture: true })
    containerEl.value.removeEventListener('mousedown', blockPanOnTraceHandle, { capture: true })
    containerEl.value.removeEventListener('touchstart', blockPanOnTraceHandle, { capture: true })
  }
  rootEl.value?.removeEventListener('pointermove', onMenuPointerMove)
  rootEl.value?.removeEventListener('pointerleave', onMenuPointerLeave)
  window.removeEventListener('pointermove', onPointerMove, { capture: true })
  window.removeEventListener('pointerup', onPointerUp, { capture: true })
  if (resizeObserver) resizeObserver.disconnect()
  if (resizeRaf) cancelAnimationFrame(resizeRaf)
  if (menuRaf) cancelAnimationFrame(menuRaf)
  if (menuCloseTimer) clearTimeout(menuCloseTimer)
  if (hotspotSyncTimer) clearTimeout(hotspotSyncTimer)
  
  if (loadAbortController) {
    loadAbortController.abort()
  }
  detachSpotlights()
  dropPhotoPreview()
  destroy(handle.value)
  handle.value = null
})

// Tripod cover edited in the settings panel → show it at once on this scene.
// A scene change shows the next scene's own cover through loadScene().
watch(
  () => [props.scene?.id, JSON.stringify(props.scene?.nadirCover ?? null)] as const,
  (next, prev) => {
    if (!handle.value || next[0] !== prev?.[0]) return
    setNadirCover(handle.value, props.scene?.nadirCover ?? null)
  },
)

// Scene change → keep current panorama visible and switch smoothly.
// PSV can load the next panorama without showing a blocking loader.
watch(
  () => props.scene,
  async (next, prev) => {
    if (!next?.imageUrl) {
      state.value = 'empty'
      return
    }
    if (!handle.value) {
      await initWithScene(next)
      return
    }
    // Same scene → nothing to load, unless its image was replaced (AI photo edit /
    // restore re-tiles into new URLs, so both the image and the tile manifest change)
    // The server writes the image first and the tiles up to a minute later, and a
    // refresh can land in between: compare with what's really loaded, not with the last update.
    // Once it has tiles, a photo is new exactly when its tile folder is.
    if (next.id === prev?.id) {
      const loadedTiles = loadedPhoto?.id === next.id ? loadedPhoto.tileManifestUrl : undefined
      if (loadedTiles ? (next.tileManifestUrl ?? loadedTiles) === loadedTiles
        : next.imageUrl === prev?.imageUrl || next.tileManifestUrl === prev?.tileManifestUrl) return
    }

    // The saved version of an edit already on screen: swap it in underneath.
    const keepView = next.id === prev?.id && !!previewLayer?.showing()

    if (!keepView) {
      closeMenu()
      isFocusing.value = false
      spotlightCtl?.close()
    }
    
    // Same image already loaded (e.g. local scene ID → real scene ID mapping after upload).
    // Keep the current panorama visible — only sync markers, no reload or camera reset.
    if (next.id !== prev?.id && next.imageUrl === prev?.imageUrl) {
      if (loadedPhoto) loadedPhoto = { ...loadedPhoto, id: next.id }
      if (props.hotspots?.length) {
        syncHotspots(handle.value, props.hotspots ?? [])
      }
      showSpotlights(next.id)
      // IMPORTANT: reset the flag so the next real scene change isn't silently blocked.
      sceneLoadInProgress = false
      return
    }
    
    // Cancel any pending load and start new one
    if (loadAbortController) {
      loadAbortController.abort()
    }
    loadAbortController = new AbortController()
    const signal = loadAbortController.signal
    
    sceneLoadInProgress = true
    loadedPhoto = photoOf(next)
    try {
      // Set timeout for scene load (20 seconds)
      const timeoutPromise = new Promise<void>((_, reject) => 
        setTimeout(() => reject(new Error('Scene load timeout')), 20000)
      )
      
      const loadPromise = (async () => {
        if (keepView) {
          await loadScene(handle.value, next, props.hotspots ?? [], true)
          if (!signal.aborted) state.value = 'ready'
          return
        }
        screensCtl?.setHidden(true)
        // Another scene: the preview leaves as the new photo fades in.
        handle.value?.viewer.addEventListener('panorama-loaded', () => { if (!signal.aborted) previewLayer?.set(null, 800) }, { once: true })
        await loadScene(handle.value, next, props.hotspots ?? [])
        if (!signal.aborted) {
          state.value = 'ready'
          showSpotlights(next.id)
          showScreens()
          // Second enforcement check after a short delay for safety
          setTimeout(() => {
            if (!signal.aborted && handle.value && props.hotspots) {
              syncHotspots(handle.value, props.hotspots, true)
            }
          }, 300)
          void nudgeRender(handle.value)
        }
      })()
      
      await Promise.race([loadPromise, timeoutPromise])
    } catch (err: any) {
      if (loadAbortController?.signal.aborted) {
        state.value = 'empty'
        return
      }
      state.value = 'error'
      const errMsg = err?.message || 'Failed to switch scene'
      errorMessage.value = errMsg.length > 80 ? errMsg.substring(0, 77) + '...' : errMsg
      
      // Log scene load error
      errorLogger.logViewerError(err instanceof Error ? err : new Error(errMsg), {
        component: 'PsvViewer',
        action: 'scene_load',
        sceneId: next.id,
        metadata: { imageUrl: next.imageUrl, previousSceneId: prev?.id },
        severity: 'high',
      })
    } finally {
      sceneLoadInProgress = false
      if (!signal.aborted) {
        if (keepView && !previewHold) previewHold = setTimeout(showPhotoPreview, PREVIEW_HOLD_MS)
        else if (!keepView) showPhotoPreview()
      }
    }
  }
)

// After the scene watcher on purpose: when the saved photo arrives, both change
// together, and the preview must stay until that photo has loaded.
watch(() => props.photoPreview, () => {
  if (!sceneLoadInProgress && !previewHold) showPhotoPreview()
})

// Hotspot sync whenever the list changes.
// 50ms debounce: fast enough to feel instant, still batches rapid successive updates
// (e.g. during undo/redo or multi-hotspot imports) to avoid redundant marker rebuilds.
watch(
  () => props.hotspots,
  (next) => {
    if (state.value !== 'ready' || !handle.value) return
    if (!next || !Array.isArray(next)) return
    // A scene switch swaps the hotspot list at the same moment as the scene.
    // loadScene adds the new markers once the fade to the new panorama ends
    // (and re-syncs 300ms later for edits made meanwhile); syncing here would
    // pin the new scene's markers onto the old panorama mid-transition.
    if (sceneLoadInProgress) return
    
    if (hotspotSyncTimer) clearTimeout(hotspotSyncTimer)
    hotspotSyncTimer = setTimeout(() => {
      if (sceneLoadInProgress) return
      try {
        syncHotspots(handle.value, next ?? [])
        showScreens()
      } catch (err) {
        errorLogger.logHotspotError(err, {
          component: 'PsvViewer',
          action: 'sync_hotspots',
          metadata: { hotspotCount: next?.length },
        })
        console.error('Hotspot sync error:', err)
        // Continue without crashing
      }
    }, 50)
  },
  { deep: true }
)

// When placement mode is activated, dismiss any open action menu so menu.locked
// doesn't swallow the first placement click.
watch(() => props.isEditing, (isEditing) => {
  if (isEditing) closeMenu()
})

// Placing a hotspot or drawing a boundary needs the view: close an open spotlight.
watch(() => [props.isEditing, props.isTracing], ([editing, tracing]) => {
  if (editing || tracing) spotlightCtl?.close()
  // Screens let those clicks through to the panorama.
  screensCtl?.refresh()
})

// Tracing visualization
watch(
  [() => props.isTracing, () => props.tracePoints, () => props.traceClosable, () => props.traceOpen, () => props.traceCorners],
  ([isTracing, points, closable, open, corners]) => {
    if (!handle.value?.markers) return
    try {
      if (!isTracing || !points?.length) {
        clearTrace(handle.value)
        return
      }
      const safePoints = (Array.isArray(points) ? points : []).filter(p =>
        p && typeof p === 'object' && typeof p.yaw === 'number' && typeof p.pitch === 'number'
      )
      renderTrace(handle.value, safePoints, Boolean(closable), Boolean(open), Boolean(corners))
    } catch (err) {
      errorLogger.logViewerError(err, {
        component: 'PsvViewer',
        action: 'tracing',
        metadata: { isTracing, pointCount: points?.length },
      })
      console.error('Tracing error:', err)
    }
  },
  { deep: true }
)

/**
 * Apply tour settings to the live viewer immediately.
 * Called by EditorShell after saving settings to the backend so the
 * user sees the effect without a page reload.
 */
function refreshSettings(settings: LiveViewerSettings, animate = true) {
  applyLiveSettings(handle.value, settings, animate)
}

function toggleViewerSettings() {
  openSettings(handle.value)
}

function toggleViewerAutorotate() {
  toggleAutorotate(handle.value)
}

function toggleViewerStereo() {
  toggleStereo(handle.value)
}

/** Page coords → panorama yaw/pitch (yaw in -π..π), or null off the sphere. Used by the editor's AI area tool. */
function clientToSpherical(clientX: number, clientY: number): { yaw: number; pitch: number } | null {
  const viewer = handle.value?.viewer
  const el = containerEl.value
  if (!viewer || !el) return null
  const rect = el.getBoundingClientRect()
  try {
    const c = viewer.dataHelper.viewerCoordsToSphericalCoords({ x: clientX - rect.left, y: clientY - rect.top })
    if (!c) return null
    return { yaw: c.yaw > Math.PI ? c.yaw - 2 * Math.PI : c.yaw, pitch: c.pitch }
  } catch {
    return null
  }
}

/** Where the camera points now (radians, yaw in −π..π), for "Start facing here". */
function currentView(): { yaw: number; pitch: number; zoom: number; hFov: number; vFov: number } | null {
  const viewer = handle.value?.viewer
  if (!viewer) return null
  try {
    const p = viewer.getPosition()
    const zoom = Number(viewer.getZoomLevel?.() ?? 50)
    let hFov = Math.PI / 2, vFov = Math.PI / 3
    try {
      const v = viewer.dataHelper.zoomLevelToFov(zoom)
      vFov = (v * Math.PI) / 180
      hFov = (viewer.dataHelper.vFovToHFov(v) * Math.PI) / 180
    } catch { /* defaults */ }
    return { yaw: p.yaw > Math.PI ? p.yaw - 2 * Math.PI : p.yaw, pitch: p.pitch, zoom, hFov, vFov }
  } catch { return null }
}

// Editor Preview: the scene's viewing limits, as visitors get them.
let detachLimit: (() => void) | null = null
function setSceneLimit(limit: SceneLimit | null) {
  detachLimit?.(); detachLimit = null
  const viewer = handle.value?.viewer
  if (viewer && limit) detachLimit = attachSceneLimit(viewer, limit, () => sceneLoadInProgress)
}
onBeforeUnmount(() => { detachLimit?.(); detachLimit = null })

defineExpose({ refreshSettings, toggleViewerSettings, toggleViewerAutorotate, toggleViewerStereo, clientToSpherical, currentView, setSceneLimit })
</script>

<style scoped>
.psv-root {
  position: relative;
  width: 100%;
  height: 100%;
  background: #0a0a0a;
  overflow: hidden;
  overscroll-behavior: none;
}

.psv-canvas {
  position: absolute;
  inset: 0;
  transition: filter 0.5s ease;
  touch-action: none;
  overscroll-behavior: none;
}

.psv-canvas--focused :deep(.psv-canvas-container) {
  filter: blur(3px) brightness(0.7);
}

.psv-vignette {
  position: absolute;
  inset: 0;
  background: radial-gradient(circle, transparent 40%, rgba(0, 0, 0, 0.6) 100%);
  opacity: 0;
  pointer-events: none;
  transition: opacity 0.5s ease;
  z-index: 5;
}

.psv-vignette--active {
  opacity: 1;
}

.psv-menu-layer {
  position: absolute;
  inset: 0;
  pointer-events: none;
  z-index: 50;
}

.psv-canvas :deep(.psv-container) {
  width: 100% !important;
  height: 100% !important;
  touch-action: none;
  user-select: none;
  -webkit-user-select: none;
  -webkit-tap-highlight-color: transparent;
}

.psv-canvas :deep(.psv-markers) {
  z-index: 35 !important;
}

.psv-canvas--ready {
  animation: psv-intro 0.9s ease forwards;
}

@keyframes psv-intro {
  from { opacity: 0; }
  to   { opacity: 1; }
}

.psv-overlay {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 12px;
  pointer-events: none;
  background:
    radial-gradient(circle at 18% 16%, rgba(59, 130, 246, 0.18), transparent 38%),
    radial-gradient(circle at 86% 78%, rgba(148, 163, 184, 0.12), transparent 44%),
    rgba(8, 10, 16, 0.62);
  backdrop-filter: blur(12px);
  z-index: 10;
}

.psv-overlay--error {
  background: rgba(8, 10, 16, 0.55);
}

.psv-overlay-card {
  pointer-events: auto;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 320px;
  padding: 18px 18px 16px;
  border-radius: 20px;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.10) 0%, rgba(255,255,255,0.03) 26%, rgba(0,0,0,0.12) 100%),
    rgba(10, 12, 20, 0.42);
  border: 1px solid rgba(255,255,255,0.14);
  backdrop-filter: blur(24px) saturate(1.08) brightness(1.02);
  -webkit-backdrop-filter: blur(24px) saturate(1.08) brightness(1.02);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.12),
    0 24px 60px rgba(0, 0, 0, 0.35);
}

.psv-overlay-icon {
  width: 28px;
  height: 28px;
  color: rgba(255, 255, 255, 0.25);
}

.psv-overlay-copy {
  display: flex;
  flex-direction: column;
  gap: 4px;
  text-align: center;
}

.psv-overlay-title {
  font-size: 13px;
  font-weight: 800;
  color: rgba(255,255,255,0.92);
  letter-spacing: -0.01em;
}

.psv-overlay-msg {
  font-size: 12px;
  color: rgba(255, 255, 255, 0.58);
  font-weight: 500;
}

.psv-overlay-actions {
  display: flex;
  gap: 8px;
}

.psv-overlay-btn {
  height: 30px;
  padding: 0 12px;
  border-radius: 9px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.9);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms ease, transform 120ms ease;
}

.psv-overlay-btn:hover {
  background: rgba(255,255,255,0.14);
  transform: translateY(-1px);
}


/* ── Hotspot marker base ─────────────────────────── */
:global(.psv-marker) {
  overflow: visible !important; /* Prevent clipping of floating cards */
}

/* Safety net: Ensure the custom element tag is never 0x0px */
:global(viewora-hotspot) {
  display: block !important;
  width: 100% !important;
  height: 100% !important;
  position: relative !important;
}

:global(.psv-hs-marker) {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}

:global(.psv-hs-icon-img) {
  width: 100%;
  height: 100%;
  display: block;
  object-fit: contain;
  pointer-events: none;
  user-select: none;
  -webkit-user-drag: none;
  filter: drop-shadow(0 2px 8px rgba(0, 0, 0, 0.45));
  transition: filter 0.18s ease, transform 0.18s ease;
}

:global(.psv-hs-marker:hover .psv-hs-icon-img) {
  filter: drop-shadow(0 4px 16px rgba(0, 0, 0, 0.6));
}

/* ── 3D Spatial Containers ──────────────────────── */
:global(.psv-hs-spatial-container) {
  transition: transform 0.2s;
}

:global(.psv-hs-spatial-overlay) {
  position: absolute;
  inset: 0;
  z-index: 10;
  display: flex;
  align-items: center;
  justify-content: center;
  pointer-events: none; /* Let container handle clicks */
  transition: all 0.3s ease;
}

:global(.psv-hs-spatial--editable) {
  cursor: pointer !important;
  border: 2px solid transparent;
}

:global(.psv-hs-spatial--editable:hover) {
  border-color: rgba(59, 130, 246, 0.5);
  background: rgba(59, 130, 246, 0.1);
}

:global(.psv-hs-spatial-overlay--mapped) {
  background: radial-gradient(circle, rgba(59, 130, 246, 0.2) 0%, transparent 70%);
}

@media (hover: none) and (pointer: coarse) {
  :global(.psv-hs-pulse),
  :global(.vhs-nav__pulse),
  :global(.vhs-info__pin-ring) {
    animation: none;
  }
}


/* ── Pulse ring (scene_link only) ────────────────── */
:global(.psv-hs-pulse) {
  position: absolute;
  inset: -7px;
  border-radius: 50%;
  border: 2px solid rgba(59,130,246,0.55);
  animation: psv-hs-pulse 2.2s ease-out infinite;
  pointer-events: none;
}

@keyframes psv-hs-pulse {
  0%   { transform: scale(1);    opacity: 0.7; }
  100% { transform: scale(1.65); opacity: 0;   }
}

/* ── PSV side-panel overrides (info content panel) ── */
.psv-canvas :deep(.psv-panel) {
  background: rgba(10, 12, 20, 0.82);
  backdrop-filter: blur(16px);
  border-left: 1px solid rgba(255, 255, 255, 0.08);
}

.psv-canvas :deep(.psv-panel-content) {
  padding: 24px 20px;
}

:global(.psv-hs-panel) {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

:global(.psv-hs-panel-title) {
  font-size: 14px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.92);
  line-height: 1.3;
  margin: 0;
}

:global(.psv-hs-panel-desc) {
  font-size: 13px;
  color: rgba(255, 255, 255, 0.55);
  line-height: 1.6;
  margin: 0;
  white-space: pre-wrap;
}

/* ── PSV tooltip overrides ───────────────────────── */
.psv-canvas :deep(.psv-tooltip) {
  background: rgba(10, 12, 20, 0.75);
  border: 1px solid rgba(255, 255, 255, 0.12);
  backdrop-filter: blur(12px);
  border-radius: 12px;
  padding: 8px 16px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  letter-spacing: 0.03em;
  text-transform: uppercase;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.4);
  animation: tooltip-in 0.25s cubic-bezier(0.34, 1.56, 0.64, 1);
}

@keyframes tooltip-in {
  from { opacity: 0; transform: translateY(4px) scale(0.95); }
  to { opacity: 1; transform: translateY(0) scale(1); }
}

.psv-canvas :deep(.psv-tooltip-arrow) {
  border-top-color: rgba(255, 255, 255, 0.12);
}

/* ── Compass overrides ───────────────────────────── */
.psv-canvas :deep(.psv-compass) {
  background: rgba(10, 12, 20, 0.7);
  backdrop-filter: blur(8px);
  border: 1px solid rgba(255, 255, 255, 0.15);
  border-radius: 50%;
  margin-left: 12px;
  margin-bottom: 220px; /* High enough to clear SceneDock and LeftToolbar on mobile */
  width: 80px !important;
  height: 80px !important;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3), inset 0 0 0 1px rgba(255, 255, 255, 0.08);
}

.psv-canvas :deep(.psv-compass svg) {
  filter: drop-shadow(0 1px 2px rgba(0, 0, 0, 0.4));
}

@media (min-width: 640px) {
  .psv-canvas :deep(.psv-compass) {
    margin-left: 20px;
    margin-bottom: 20px; /* Bottom left corner for desktop */
    width: 120px !important;
    height: 120px !important;
  }
}


/* ── Tracing styles ──────────────────────────────── */
:global(.psv-hs-trace-dot) {
  /* Fills its marker box (20px, 24px for the first corner) so it is centred
     on the clicked point and is a comfortable tap target for removal. */
  width: 100%;
  height: 100%;
  box-sizing: border-box;
  background: #3b82f6;
  border: 2px solid #fff;
  border-radius: 50%;
  box-shadow: 0 0 10px rgba(59, 130, 246, 0.8);
}

/* ── Mobile performance ──────────────────────────── */
@media (hover: none) and (pointer: coarse) {
  .psv-canvas { contain: layout paint; }

  .psv-canvas :deep(.psv-tooltip),
  .psv-canvas :deep(.psv-compass),
  .psv-canvas :deep(.psv-panel) {
    backdrop-filter: none !important;
    -webkit-backdrop-filter: none !important;
  }

  :global(.psv-hs-icon-img),
  :global(.psv-hs-marker) {
    filter: none !important;
  }
}
</style>
