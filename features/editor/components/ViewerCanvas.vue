<template>
  <main
    class="absolute inset-0 z-0 overflow-hidden bg-bg"
    :class="[
      phonePreview ? 'phone-preview' : '',
      (isHotspotMode || isTracing) && hasScene ? 'cursor-crosshair' : '',
      hideNavArrows ? 'hide-nav-arrows' : ''
    ]"
    @dragenter.prevent="onDragenter"
    @dragover.prevent
    @dragleave="onDragleave"
    @drop.prevent="onDrop"
  >
    <!--
      Ownership boundary: ViewerCanvas controls visibility, overlays, and drag UI only.
      PSV lifecycle (init, destroy, navigation) lives exclusively in EditorCanvas.
      Never call PSV methods or import PSV types here.
    -->
    <!-- Panorama viewer — always mounted so PSV instance survives scene switches -->
    <EditorCanvas
      ref="editorCanvasRef"
      :visible="hasScene"
      :active-scene="activeScene"
      :photo-preview="photoPreview"
      :space-type="spaceType"
      :hotspots="hotspots"
      :is-editing="isHotspotMode"
      :is-tracing="isTracing"
      :trace-points="tracePoints"
      :trace-closable="traceClosable"
      :trace-open="traceMode === 'road'"
      :trace-corners="traceMode === 'screen'"
      @loaded="$emit('loaded')"
      @error="$emit('error', $event)"
      @add-hotspot="$emit('add-hotspot', $event)"
      @hotspot-click="$emit('hotspot-click', $event)"
      @hotspot-edit="$emit('hotspot-edit', $event)"
      :can-paste-style="canPasteStyle"
      @hotspot-copy-style="$emit('hotspot-copy-style', $event)"
      @hotspot-paste-style="$emit('hotspot-paste-style', $event)"
      @hotspot-delete="$emit('hotspot-delete', $event)"
      @hotspot-reposition="$emit('hotspot-reposition', $event)"
      @hotspot-drag-drop="$emit('hotspot-drag-drop', $event)"
      @update-trace="$emit('update-trace', $event)"
      @close-trace="$emit('close-trace')"
      @remove-trace-point="$emit('remove-trace-point', $event)"
      @move-trace-point="$emit('move-trace-point', $event)"
      @insert-trace-point="$emit('insert-trace-point', $event)"
    />

    <!-- Phone preview toggle (desktop only) -->
    <button
      v-if="hasScene"
      type="button"
      class="phone-toggle"
      :aria-pressed="phonePreview"
      :title="phonePreview ? 'Back to full width' : 'See this scene at phone size (360 px)'"
      @click="phonePreview = !phonePreview"
    >
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="6" y="2" width="12" height="20" rx="2.5"/><path d="M11 18h2"/></svg>
      {{ phonePreview ? 'Full width' : 'Phone size' }}
    </button>
    <div v-if="wideOnPhone.length" class="phone-warn" role="status">
      <p v-for="h in wideOnPhone.slice(0, 3)" :key="h.id">
        <strong>{{ h.label || 'A highlight' }}</strong> is wider than a phone screen. On phones visitors drag to see all of it; choose Focus to keep them on it.
      </p>
      <p v-if="wideOnPhone.length > 3">And {{ wideOnPhone.length - 3 }} more.</p>
    </div>

    <!-- Tracing Overlay: 4-corner video surface -->
    <Transition name="badge-confirm">
      <div
        v-if="isTracing && traceMode === 'surface'"
        class="trace-surface-bar absolute left-1/2 -translate-x-1/2 z-20 flex flex-col items-center gap-3 w-[calc(100%-40px)] max-w-sm pointer-events-none"
      >
        <div class="px-4 py-3 rounded-2xl bg-blue-600/90 backdrop-blur-xl border border-white/20 shadow-2xl flex items-center gap-4">
          <div class="flex items-center gap-3">
            <div class="w-8 h-8 rounded-full bg-white/20 flex items-center justify-center">
               <span class="text-xs font-black text-white">{{ tracePoints?.length || 0 }}/4</span>
            </div>
            <div>
              <p class="text-[11px] font-black uppercase tracking-widest text-white">Spatial Mapping</p>
              <p class="text-[10px] text-white/70">Click 4 corners in the room</p>
            </div>
          </div>
        </div>
      </div>
    </Transition>

    <!-- Tracing Overlay: land plot boundary -->
    <Transition name="badge-confirm">
      <div
        v-if="isTracing && traceMode !== 'surface'"
        class="plot-bar"
        role="toolbar"
        aria-label="Plot boundary drawing"
      >
        <div class="plot-bar__count" :class="{ 'plot-bar__count--ok': traceCanFinish }">
          {{ tracePoints?.length || 0 }}
        </div>
        <div class="plot-bar__copy">
          <p class="plot-bar__title">{{ traceTitle }}</p>
          <p class="plot-bar__hint">{{ traceHint }}</p>
        </div>
        <div class="plot-bar__actions">
          <button class="plot-bar__btn" :disabled="!tracePoints?.length" title="Undo last corner (Backspace)" @click="$emit('undo-trace')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/></svg>
            <span>Undo</span>
          </button>
          <button class="plot-bar__btn plot-bar__btn--cancel" title="Cancel drawing (Esc)" aria-label="Cancel drawing" @click="$emit('cancel-trace')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            <span>Cancel</span>
          </button>
          <button class="plot-bar__btn plot-bar__btn--primary" :disabled="!traceCanFinish" title="Finish (Enter)" @click="$emit('close-trace')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Finish</span>
          </button>
        </div>
      </div>
    </Transition>

    <!-- Door portal: choose the arrival view in the room the door opens -->
    <Transition name="badge-confirm">
      <div v-if="arrivalPick" class="plot-bar" role="toolbar" aria-label="Arrival view">
        <div class="plot-bar__copy">
          <p class="plot-bar__title">{{ arrivalPick.versions ? 'Line up the photos' : 'Arrive facing' }}</p>
          <p v-if="arrivalPick.versions" class="plot-bar__hint">Centre the thing the badge sits on in the other photo.</p>
          <p v-else class="plot-bar__hint">Turn to face the way visitors should look when they come through the door into {{ arrivalPick.doorName }}.</p>
        </div>
        <div class="plot-bar__actions">
          <button class="plot-bar__btn plot-bar__btn--cancel" title="Cancel" @click="$emit('cancel-arrival')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M18 6L6 18M6 6l12 12"/></svg>
            <span>Cancel</span>
          </button>
          <button class="plot-bar__btn plot-bar__btn--primary" @click="$emit('use-arrival')">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
            <span>Use this view</span>
          </button>
        </div>
      </div>
    </Transition>

    <!-- Empty / upload state -->
    <Transition name="guide-fade">
      <div
        v-if="!hasScene"
        class="absolute inset-0 z-10 flex flex-col items-center justify-center gap-3"
      >
        <p
          v-if="!isDragging"
          class="text-[11px] font-medium text-gray-600 uppercase tracking-widest select-none pointer-events-none"
        >
          {{ spaceType === 'automotive' ? 'Optional' : 'Start by adding your first 360° image' }}
        </p>

        <!-- Drop zone card -->
        <div
          class="max-w-[300px] w-full p-6 rounded-2xl text-center transition-all duration-200"
          :class="isDragging
            ? 'border-2 border-dashed border-blue-500/60 bg-blue-500/[0.05] scale-[1.02]'
            : 'border border-dashed border-white/10 bg-white/[0.03]'"
        >
          <!-- Icon -->
          <div
            class="w-12 h-12 rounded-2xl flex items-center justify-center mx-auto mb-4 transition-colors duration-200"
            :class="isDragging ? 'bg-blue-500/20 border border-blue-500/30' : 'bg-white/[0.04] border border-white/8'"
          >
            <svg
              v-if="!isDragging"
              width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"
              class="text-gray-600" aria-hidden="true"
            >
              <circle cx="12" cy="12" r="10"/>
              <line x1="2" y1="12" x2="22" y2="12"/>
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
            </svg>
            <svg
              v-else
              width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"
              class="text-blue-400" aria-hidden="true"
            >
              <polyline points="16 16 12 12 8 16"/>
              <line x1="12" y1="12" x2="12" y2="21"/>
              <path d="M20.39 18.39A5 5 0 0 0 18 9h-1.26A8 8 0 1 0 3 16.3"/>
            </svg>
          </div>

          <template v-if="!isDragging">
            <p class="text-[13px] font-semibold text-gray-100 mb-2">{{ spaceType === 'automotive' ? 'Inside the car, in 360°' : 'Upload your first 360° image' }}</p>
            <p v-if="spaceType === 'automotive'" class="text-[11px] text-gray-500 leading-relaxed mb-5">One 360° photo from the driver's seat. No 360° camera? Skip it.</p>
            <p v-else class="text-[11px] text-gray-500 leading-relaxed mb-5">Choose an equirectangular panorama (2:1 ratio) to start building your interactive tour.</p>

            <button
              class="inline-flex items-center justify-center gap-2 h-8 px-4 rounded-lg text-[12px] font-semibold bg-blue-600 text-white hover:bg-blue-500 hover:scale-[1.03] active:scale-[0.96] transition-all duration-[180ms] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50 w-full mb-2"
              @click="$emit('request-upload')"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <line x1="12" y1="5" x2="12" y2="19"/>
                <line x1="5" y1="12" x2="19" y2="12"/>
              </svg>
              {{ spaceType === 'automotive' ? 'Choose 360° photo' : 'Choose File' }}
            </button>

            <p class="text-[10px] text-gray-600 font-medium">
              Drop a 360° image or click to upload
            </p>
            <NuxtLink
              v-if="spaceType === 'automotive'"
              :to="{ query: { tab: 'photos' } }"
              class="inline-flex items-center justify-center h-11 mt-2 text-[12px] font-semibold text-gray-300 hover:text-white"
            >Skip</NuxtLink>

            <NuxtLink
              v-if="spaceType !== 'automotive'"
              :to="shootHref"
              class="inline-flex items-center justify-center gap-2 h-8 px-4 rounded-lg text-[12px] font-semibold text-gray-400 border border-white/[0.08] hover:text-gray-100 hover:border-white/20 hover:bg-white/[0.04] transition-all duration-[180ms] w-full mt-1"
            >
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                <circle cx="12" cy="13" r="4"/>
              </svg>
              Book a Shoot
            </NuxtLink>

            <!-- No 360 image ready yet? Move on rather than get stuck here —
                 Photos supports regular flat photos, and Details/Publish
                 work fine for a gallery-only listing with zero scenes. -->
            <div v-if="spaceType !== 'automotive'" class="flex items-center justify-center gap-3 mt-4 pt-3 border-t border-white/[0.06] w-full text-[11px] font-semibold">
              <NuxtLink :to="{ query: { tab: 'photos' } }" class="text-gray-400 hover:text-gray-100 transition-colors">Next: Add Photos →</NuxtLink>
              <span class="text-gray-700">·</span>
              <NuxtLink :to="{ query: { tab: 'details' } }" class="text-gray-500 hover:text-gray-200 transition-colors">Skip to Details</NuxtLink>
            </div>
          </template>

          <template v-else>
            <p class="text-[13px] font-semibold text-blue-300 mb-1">Drop to upload</p>
            <p class="text-[11px] text-blue-400/70">Release to upload your panorama</p>
          </template>
        </div>

        <!-- Drop error -->
        <Transition name="error-fade">
          <p
            v-if="dropError"
            class="text-[11px] text-red-400 font-medium select-none pointer-events-none"
            role="alert"
          >{{ dropError }}</p>
        </Transition>
      </div>
    </Transition>
  </main>
</template>

<script setup lang="ts">
import { ref, computed, watch, onBeforeUnmount } from 'vue'
import { toast } from 'vue-sonner'
import EditorCanvas from '~/features/editor/EditorCanvas.vue'
import { useEditorStore } from '~/features/editor/store/useEditorStore'
import type { ScenePhotoPreview } from '~/features/editor/composables/usePhotoSaves'
import type { TourScene } from '~/domain/scene'
import type { Hotspot } from '~/domain/hotspot'
import type { LiveViewerSettings } from '~/shared/utils/viewerAdapters/psvAdapter'
import { orderedHighlights, widerThanPhone } from '~/shared/spotlight/fromHotspot'
import { industryForSpaceType, quoteLink } from '~/features/quote/entryLinks'

const props = defineProps<{
  activeScene: TourScene | null
  /** An edit being saved, shown over the photo until the real one is ready. */
  photoPreview?: ScenePhotoPreview | null
  spaceType?: string
  hotspots?: Hotspot[]
  isTracing?: boolean
  tracePoints?: Array<{ yaw: number; pitch: number }>
  traceMode?: 'surface' | 'plot' | 'zone' | 'road' | 'object' | 'area' | 'screen'
  traceClosable?: boolean
  traceCanFinish?: boolean
  redrawingPlot?: boolean
  /** Door portal: choosing which way visitors face in this room, once through the door. */
  arrivalPick?: { doorName: string; versions?: boolean } | null
  hideNavArrows?: boolean
  canPasteStyle?: boolean
}>()

// "Book a Shoot" with no 360° photo yet: straight to the price form, set to
// this tour's type, when the quote engine is on; else the Capture page.
const shootHref = computed(() => useRuntimeConfig().public.quoteEngine
  ? quoteLink({ source: 'app-upload', industry: industryForSpaceType(props.spaceType), fromApp: true })
  : '/app/capture')

const editorStore = useEditorStore()

// Phone preview: the canvas narrows to a 360 px phone, and highlights too wide
// for a phone screen are listed (visitors there drag to see the rest).
const phonePreview = ref(false)
const wideOnPhone = computed(() => phonePreview.value
  ? orderedHighlights(props.hotspots ?? []).filter(h => !h.hidden && widerThanPhone(h))
  : [])

const emit = defineEmits<{
  (e: 'loaded'): void
  (e: 'error', err: Error): void
  (e: 'add-hotspot', payload: { yaw: number; pitch: number; screenX: number; screenY: number }): void
  (e: 'cancel-placement'): void
  (e: 'hotspot-click', id: string): void
  (e: 'hotspot-edit', id: string): void
  (e: 'hotspot-copy-style', id: string): void
  (e: 'hotspot-paste-style', id: string): void
  (e: 'hotspot-delete', id: string): void
  (e: 'hotspot-reposition', id: string): void
  (e: 'hotspot-drag-drop', payload: { id: string; yaw: number; pitch: number }): void
  (e: 'request-upload', file?: File): void
  (e: 'update-trace', payload: { yaw: number; pitch: number }): void
  (e: 'close-trace'): void
  (e: 'undo-trace'): void
  (e: 'cancel-trace'): void
  (e: 'use-arrival'): void
  (e: 'cancel-arrival'): void
  (e: 'remove-trace-point', index: number): void
  (e: 'move-trace-point', payload: { index: number; yaw: number; pitch: number }): void
  (e: 'insert-trace-point', payload: { index: number; yaw: number; pitch: number }): void
}>()

const isTouch = typeof window !== 'undefined' && window.matchMedia?.('(pointer: coarse)').matches
const traceTitle = computed(() => {
  const redo = props.redrawingPlot
  if (props.traceMode === 'road') return redo ? 'Redraw road arrow' : 'Draw road arrow'
  if (props.traceMode === 'zone') return redo ? 'Redraw estate outline' : 'Draw estate / phase outline'
  if (props.traceMode === 'object' || props.traceMode === 'area') return redo ? 'Redraw the outline' : 'Draw a highlight'
  if (props.traceMode === 'screen') return redo ? 'Move the screen\'s corners' : 'Put a screen on a wall'
  return redo ? 'Redraw boundary' : 'Draw plot boundary'
})

const traceHint = computed(() => {
  const n = props.tracePoints?.length || 0
  if (props.traceMode === 'road') {
    if (n === 0) return `${isTouch ? 'Tap' : 'Click'} along the road where the arrow starts`
    if (n === 1) return `${isTouch ? 'Tap' : 'Click'} where the arrow should point (add bends on the way)`
    return isTouch ? 'Add points, drag a dot to move it, or tap Finish' : 'Add points, drag a dot to move it, press Enter, or Finish'
  }
  if (props.traceMode === 'screen') {
    if (n === 4) return isTouch ? 'Drag a corner to fit it · Finish to save' : 'Drag a corner to fit it · Enter or Finish to save'
    if (n === 0) return `${isTouch ? 'Tap' : 'Click'} the 4 corners of the TV, wall or board, in any order. Zoom in for accuracy.`
    return `${4 - n} more corner${4 - n === 1 ? '' : 's'} · ${isTouch ? 'tap' : 'click'} a dot to remove it`
  }
  const hl = props.traceMode === 'object' || props.traceMode === 'area'
  if (n === 0 && hl) return isTouch ? 'Tap around the edge of the object, in order' : 'Click around the edge of the object, in order. Zoom in for accuracy.'
  if (n === 0) return isTouch ? 'Tap each corner of the plot, in order' : 'Click each corner of the plot, in order. Zoom in for accuracy.'
  if (n < 3) return `Add ${3 - n} more corner${3 - n === 1 ? '' : 's'} · tap a dot to remove it`
  return isTouch ? 'Drag a dot to move it, + adds one · Finish to save' : 'Drag a dot to move it, + adds one · Enter or Finish to save'
})

const hasScene = computed(() => Boolean(props.activeScene?.imageUrl))
const isHotspotMode = computed(() => editorStore.mode === 'hotspot')
const isDragging = ref(false)
const dropError = ref('')
let dropErrorTimer: ReturnType<typeof setTimeout> | null = null

let dragCounter = 0

function showDropError(msg: string) {
  if (dropErrorTimer) clearTimeout(dropErrorTimer)
  dropError.value = msg
  dropErrorTimer = setTimeout(() => { dropError.value = '' }, 3000)
}

function onDragenter() {
  if (hasScene.value) return
  dragCounter++
  isDragging.value = true
}

function onDragleave() {
  dragCounter--
  if (dragCounter === 0) isDragging.value = false
}

function onDrop(e: DragEvent) {
  dragCounter = 0
  isDragging.value = false
  if (hasScene.value) return
  const file = e.dataTransfer?.files[0]
  if (!file) return
  if (!file.type.startsWith('image/')) {
    showDropError('Only image files are supported')
    return
  }
  emit('request-upload', file)
}

let hotspotToastId: string | number | null = null

watch(() => isHotspotMode.value && hasScene.value && !props.isTracing, (isActive) => {
  if (isActive) {
    if (!hotspotToastId) {
      hotspotToastId = toast.info('Click anywhere to place hotspot', {
        duration: Number.POSITIVE_INFINITY,
        action: {
          label: 'Cancel',
          onClick: () => emit('cancel-placement')
        }
      })
    }
  } else {
    if (hotspotToastId) {
      toast.dismiss(hotspotToastId)
      hotspotToastId = null
    }
  }
}, { immediate: true })

onBeforeUnmount(() => {
  if (hotspotToastId) {
    toast.dismiss(hotspotToastId)
    hotspotToastId = null
  }
})

const editorCanvasRef = ref<InstanceType<typeof EditorCanvas> | null>(null)

function refreshSettings(settings: LiveViewerSettings, animate = true) {
  editorCanvasRef.value?.refreshSettings(settings, animate)
}

function clientToSpherical(clientX: number, clientY: number) {
  return editorCanvasRef.value?.clientToSpherical(clientX, clientY) ?? null
}

function currentView() {
  return editorCanvasRef.value?.currentView() ?? null
}

/** Preview: keep the view inside the scene's viewing limits (null: free). */
function setSceneLimit(limit: any) {
  editorCanvasRef.value?.setSceneLimit(limit)
}

defineExpose({ refreshSettings, clientToSpherical, currentView, setSceneLimit })
</script>

<style scoped>
.phone-toggle {
  position: absolute; right: 16px; bottom: 150px; z-index: 25;
  display: none; align-items: center; gap: 6px;
  min-height: 36px; padding: 0 12px; border-radius: 9px;
  background: rgba(15, 17, 21, 0.82); color: #fff; border: 1px solid rgba(255, 255, 255, 0.14);
  font-size: 12px; font-weight: 600; cursor: pointer;
}
.phone-toggle:hover { background: rgba(15, 17, 21, 0.95); }
.phone-toggle[aria-pressed='true'] { background: #fff; color: #0e0f12; }
.phone-toggle:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
@media (min-width: 1024px) { .phone-toggle { display: inline-flex; } }
.phone-preview { background: #0b0c0f; }
.phone-preview :deep(.canvas) {
  left: calc(50% - 180px); right: auto; width: 360px;
  top: 120px; bottom: 24px; max-height: 760px;
  border-radius: 18px; overflow: hidden; outline: 1px solid rgba(255, 255, 255, 0.16);
}
.phone-warn {
  position: absolute; right: 16px; bottom: 196px; z-index: 25; width: 280px;
  padding: 10px 12px; border-radius: 10px;
  background: rgba(15, 17, 21, 0.92); border: 1px solid rgba(250, 204, 21, 0.45);
  color: rgba(255, 255, 255, 0.85); font-size: 12px; line-height: 1.45;
}
.phone-warn p + p { margin-top: 6px; }
.phone-warn strong { color: #fde68a; }
.trace-surface-bar { top: 132px; }
/* Sits below the TopBar (ends ~68px) and the 360/Photos/Details tabs (ends
   ~120px). It used to sit at 16px — underneath the header, which is in a
   higher stacking context, so Undo/Cancel/Finish were unreachable. */
.plot-bar {
  position: absolute;
  top: 132px;
  left: 50%;
  transform: translateX(-50%);
  z-index: 25;
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 10px 10px 10px 12px;
  width: max-content;
  max-width: calc(100% - 32px);
  border-radius: 18px;
  background: rgba(10, 12, 20, 0.88);
  border: 1px solid rgba(255, 255, 255, 0.14);
  box-shadow: 0 18px 48px rgba(0, 0, 0, 0.5);
  backdrop-filter: blur(18px);
  -webkit-backdrop-filter: blur(18px);
  color: #fff;
}
.plot-bar__count {
  flex-shrink: 0;
  width: 34px; height: 34px;
  border-radius: 50%;
  display: flex; align-items: center; justify-content: center;
  font-size: 13px; font-weight: 900;
  background: rgba(255, 255, 255, 0.12);
  transition: background 0.2s;
}
.plot-bar__count--ok { background: #22c55e; color: #0b0d14; }
.plot-bar__copy { min-width: 0; }
.plot-bar__title { font-size: 11px; font-weight: 900; text-transform: uppercase; letter-spacing: 0.12em; }
.plot-bar__hint { font-size: 11px; color: rgba(255, 255, 255, 0.62); margin-top: 2px; }
.plot-bar__actions { display: flex; gap: 6px; flex-shrink: 0; }
.plot-bar__btn {
  display: inline-flex; align-items: center; gap: 5px;
  height: 34px; padding: 0 12px;
  border-radius: 10px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.1);
  color: #fff;
  font-size: 12px; font-weight: 700;
  transition: background 0.15s, opacity 0.15s;
}
.plot-bar__btn:hover:not(:disabled) { background: rgba(255, 255, 255, 0.16); }
.plot-bar__btn:disabled { opacity: 0.4; cursor: not-allowed; }
.plot-bar__btn--cancel { color: #fca5a5; }
.plot-bar__btn--primary { background: #22c55e; border-color: #22c55e; color: #0b0d14; }
.plot-bar__btn--primary:hover:not(:disabled) { background: #4ade80; }
@media (max-width: 640px) {
  .trace-surface-bar { top: 100px; }
  .plot-bar { flex-wrap: wrap; justify-content: center; top: 100px; }
  .plot-bar__copy { flex: 1 1 calc(100% - 50px); }
  .plot-bar__btn span { display: none; }
  .plot-bar__btn { padding: 0 11px; }
  .plot-bar__btn--primary span { display: inline; }
}

.badge-confirm-enter-active { animation: badge-confirm 200ms ease-out forwards; }
.badge-confirm-leave-active { transition: opacity 150ms ease, transform 150ms ease; }
.badge-confirm-leave-to     { opacity: 0; transform: translateY(-4px); }

@keyframes badge-confirm {
  0%   { opacity: 0; transform: translateY(-4px); }
  60%  { opacity: 1; transform: translateY(0); }
  75%  { opacity: 0.6; }
  100% { opacity: 1; }
}

.guide-fade-enter-active { transition: opacity 250ms ease, transform 250ms ease; }
.guide-fade-leave-active { transition: opacity 150ms ease; }
.guide-fade-enter-from   { opacity: 0; transform: translateY(6px); }
.guide-fade-leave-to     { opacity: 0; }

.error-fade-enter-active,
.error-fade-leave-active { transition: opacity 200ms ease; }
.error-fade-enter-from,
.error-fade-leave-to     { opacity: 0; }
</style>
