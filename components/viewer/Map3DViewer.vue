<template>
  <div class="m3v" role="dialog" aria-modal="false" :aria-label="`3D map of ${title}`" @keydown.esc.stop="onEsc">
    <!-- Map, or the static fallback -->
    <Map3DCanvas
      v-if="mode === 'map'"
      ref="canvasRef"
      class="m3v__canvas"
      :source="source"
      :transform="model.doc.transform"
      :quality="quality"
      :markers="canvasMarkers"
      :floors="model.doc.floors"
      :hidden-floors="hiddenFloors"
      :initial-view="openingView"
      :active-id="activeMarkerId"
      :selected-id="focusId"
      :show-labels="showLabels"
      :label="`3D map of ${title}`"
      :lazy="false"
      @ready="onReady"
      @error="onError"
      @marker-click="openMarker"
    />

    <!-- Large model on a slow link / weak device: ask before downloading. -->
    <div v-else-if="mode === 'ask'" class="m3v__panel m3v__panel--center">
      <img v-if="model.preview_url" :src="model.preview_url" alt="" class="m3v__preview" />
      <p class="m3v__title">This 3D map is {{ sizeText }}</p>
      <p class="m3v__text">{{ askReason }}</p>
      <div class="m3v__row">
        <button type="button" class="m3v__btn m3v__btn--primary" @click="loadAnyway">Load the 3D map</button>
        <button type="button" class="m3v__btn" @click="listOpen = true">Show rooms as a list</button>
      </div>
    </div>

    <!-- Can't show 3D here: honest message, picture, and the list. -->
    <div v-else class="m3v__panel m3v__panel--center" role="alert">
      <img v-if="model.preview_url" :src="model.preview_url" alt="Picture of the 3D map" class="m3v__preview" />
      <p class="m3v__title">The 3D map can't be shown here</p>
      <p class="m3v__text">{{ failText }}</p>
      <div class="m3v__row">
        <button v-if="canRetry" type="button" class="m3v__btn m3v__btn--primary" @click="retry">Try again</button>
        <button v-if="hasFloorPlan" type="button" class="m3v__btn" @click="$emit('use-floor-plan')">Use the floor plan</button>
        <button type="button" class="m3v__btn" @click="listOpen = true">Show rooms as a list</button>
      </div>
    </div>

    <!-- Top: back to the tour, and the title -->
    <div class="m3v__top">
      <button v-if="closable" ref="closeBtn" type="button" class="m3v__back" @click="$emit('close')">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
        <span>{{ backLabel }}</span>
      </button>
      <span v-if="ready && hint" class="m3v__hint" aria-hidden="true">{{ hint }}</span>
    </div>

    <!-- Bottom: few, useful actions -->
    <div class="m3v__bar" role="toolbar" aria-label="Map actions">
      <div v-if="model.doc.floors.length > 1 && mode === 'map'" class="m3v__floors" role="group" aria-label="Floors">
        <button
          v-for="f in sortedFloors"
          :key="f.id"
          type="button"
          class="m3v__chip"
          :class="{ 'm3v__chip--on': !hiddenFloors.includes(f.id) }"
          :aria-pressed="!hiddenFloors.includes(f.id)"
          @click="toggleFloor(f.id)"
        >{{ f.name }}</button>
      </div>
      <div class="m3v__actions">
        <button v-if="mode === 'map' && activeMarkerId" type="button" class="m3v__btn" :disabled="!ready" @click="findMe">Find me on map</button>
        <button v-if="mode === 'map'" type="button" class="m3v__btn" :disabled="!ready" @click="fit">Fit map</button>
        <button type="button" class="m3v__btn" :aria-expanded="listOpen" aria-controls="m3v-list" @click="listOpen = !listOpen">
          {{ listOpen ? 'Hide list' : 'Rooms list' }}
        </button>
      </div>
    </div>

    <!-- Accessible list of every place on the map -->
    <section v-if="listOpen" id="m3v-list" class="m3v__list" aria-label="Places on the map">
      <div class="m3v__list-head">
        <h2>Places</h2>
        <button type="button" class="m3v__icon" aria-label="Close list" @click="listOpen = false">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
        </button>
      </div>
      <p v-if="!listItems.length" class="m3v__text">No places are linked yet.</p>
      <ul>
        <li v-for="it in listItems" :key="it.id">
          <button type="button" class="m3v__item" :aria-current="it.id === activeMarkerId ? 'location' : undefined" @click="openMarker(it.id)">
            <img v-if="it.thumb" :src="it.thumb" alt="" loading="lazy" />
            <span v-else class="m3v__item-ph" aria-hidden="true" />
            <span class="m3v__item-text">
              <b>{{ it.label }}</b>
              <small>{{ it.meta }}</small>
            </span>
          </button>
        </li>
      </ul>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import Map3DCanvas from '~/features/map3d/Map3DCanvas.vue'
import type { CanvasMarker, MapCanvasError, MapSource } from '~/features/map3d/Map3DCanvas.vue'
import type { PublicMapModel } from '~/shared/utils/map3d/doc'
import { MARKER_CATEGORIES, visibleMarkers } from '~/shared/utils/map3d/doc'
import { isSlowNetwork, pickMapQuality, probeWebgl, saveDataOn, type MapQuality } from '~/shared/utils/map3d/quality'
import { formatBytes } from '~/shared/utils/map3d/files'
import type { DeviceTier } from '~/composables/useDeviceTier'

export interface Map3DScene { id: string; name: string; thumb?: string | null; index?: number }

const props = withDefaults(defineProps<{
  model: PublicMapModel
  scenes: Map3DScene[]
  activeSceneId?: string | null
  title?: string
  closable?: boolean
  backLabel?: string
  hasFloorPlan?: boolean
  /** Editor preview: never ask before downloading. */
  preview?: boolean
}>(), { activeSceneId: null, title: 'this place', closable: true, backLabel: '360° tour', hasFloorPlan: false, preview: false })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'open-scene', id: string): void
  (e: 'use-floor-plan'): void
  (e: 'track', event: string, props?: Record<string, unknown>): void
}>()

const canvasRef = ref<InstanceType<typeof Map3DCanvas> | null>(null)
const closeBtn = ref<HTMLButtonElement | null>(null)
const ready = ref(false)
const listOpen = ref(false)
const failure = ref<MapCanvasError | null>(null)
const hiddenFloors = ref<string[]>([])
const focusId = ref<string | null>(null)
const hint = ref('Drag to turn · pinch to zoom · tap a place to stand there')
let hintTimer: ReturnType<typeof setTimeout> | null = null

function tier(): DeviceTier {
  if (typeof document === 'undefined') return 'high'
  const c = document.documentElement.classList
  return c.contains('device-tier-low') ? 'low' : c.contains('device-tier-mid') ? 'mid' : 'high'
}
const webgl = typeof window !== 'undefined' ? probeWebgl() : { ok: false, webgl2: false, maxTextureSize: 0 }
const quality: MapQuality = pickMapQuality({
  tier: tier(),
  saveData: saveDataOn(),
  maxTextureSize: webgl.maxTextureSize,
  devicePixelRatio: typeof window !== 'undefined' ? window.devicePixelRatio : 1,
  slowNetwork: isSlowNetwork(),
})

const tooBig = !props.preview && props.model.total_bytes > quality.autoLoadBytes
const tooComplex = !props.preview && props.model.triangles > quality.maxTriangles
const userChoseLoad = ref(false)
const mode = computed<'map' | 'ask' | 'failed'>(() => {
  if (!webgl.ok || failure.value) return 'failed'
  if ((tooBig || tooComplex) && !userChoseLoad.value) return 'ask'
  return 'map'
})
const sizeText = formatBytes(props.model.total_bytes)
const askReason = tooComplex
  ? 'It is very detailed and may run slowly on this device. You can load it anyway, or pick a room from the list.'
  : 'That will take a while on this connection. You can load it anyway, or pick a room from the list.'
const failText = computed(() => {
  if (!webgl.ok) return 'This browser or device doesn\'t support 3D graphics. The rooms list below opens every 360° view.'
  const f = failure.value
  if (!f) return ''
  if (f.code === 'timeout' || f.code === 'network') return `${f.message} Your 360° tour still works.`
  if (f.code === 'context-lost') return 'The 3D map stopped working on this device. The rooms list still opens every 360° view.'
  return `${f.message} The rooms list still opens every 360° view.`
})
const canRetry = computed(() => webgl.ok && !!failure.value && !['webgl', 'context-lost', 'too-complex'].includes(failure.value.code))

const source = computed<MapSource>(() => ({ kind: 'url', url: props.model.model_url, format: props.model.format, bytes: props.model.total_bytes }))
const sceneById = computed(() => new Map(props.scenes.map((s, i) => [s.id, { ...s, index: s.index ?? i + 1 }])))
const markers = computed(() => visibleMarkers(props.model.doc, new Set(props.scenes.map(s => s.id))))
const catLabel = (c: string) => MARKER_CATEGORIES.find(x => x.id === c)?.label ?? 'Room'
const canvasMarkers = computed<CanvasMarker[]>(() => markers.value.map((m) => {
  const sc = sceneById.value.get(m.scene_id!)
  const label = m.label || sc?.name || 'View'
  return { id: m.id, position: m.position, label, ariaLabel: `${label}, open 360° view`, category: m.category, thumb: sc?.thumb ?? null }
}))
const activeMarkerId = computed(() => (props.activeSceneId ? markers.value.find(m => m.scene_id === props.activeSceneId)?.id ?? null : null))
const showLabels = computed(() => canvasMarkers.value.length <= 14)
const sortedFloors = computed(() => [...props.model.doc.floors].sort((a, b) => a.order - b.order))
const floorName = (id: string | null) => props.model.doc.floors.find(f => f.id === id)?.name
const listItems = computed(() => markers.value.map((m) => {
  const sc = sceneById.value.get(m.scene_id!)
  const parts = [catLabel(m.category), floorName(m.floor_id), m.id === activeMarkerId.value ? 'You are here' : null].filter(Boolean)
  return { id: m.id, label: m.label || sc?.name || 'View', thumb: sc?.thumb ?? null, meta: parts.join(' · ') }
}))
const openingView = computed(() => {
  const c = props.model.doc.camera
  const p = c.presets.find(x => x.id === c.default_preset_id)
  return p ? { position: p.position, target: p.target, aspect: p.aspect } : null
})

onMounted(() => {
  emit('track', 'map3d_opened', { mode: mode.value, quality: quality.level })
  closeBtn.value?.focus({ preventScroll: true })
  // Open on the visitor's floor only when floors are set up.
  const cur = activeMarkerId.value ? markers.value.find(m => m.id === activeMarkerId.value) : null
  if (cur?.floor_id && props.model.doc.floors.length > 1) {
    const order = props.model.doc.floors.find(f => f.id === cur.floor_id)?.order ?? 0
    hiddenFloors.value = props.model.doc.floors.filter(f => f.order > order).map(f => f.id)
  } else {
    hiddenFloors.value = props.model.doc.floors.filter(f => !f.visible).map(f => f.id)
  }
})

onBeforeUnmount(() => { if (hintTimer) clearTimeout(hintTimer) })

function onReady() {
  ready.value = true
  emit('track', 'map3d_ready', { quality: quality.level })
  hintTimer = setTimeout(() => { hint.value = '' }, 5000)
}
function onError(err: MapCanvasError) {
  failure.value = err
  emit('track', 'map3d_failed', { code: err.code })
}
function retry() {
  failure.value = null
  ready.value = false
}
function loadAnyway() {
  userChoseLoad.value = true
  emit('track', 'map3d_load_anyway')
}
function openMarker(id: string) {
  const m = markers.value.find(x => x.id === id)
  if (!m?.scene_id) return
  emit('track', 'map3d_marker_opened', { category: m.category })
  emit('open-scene', m.scene_id)
}
function findMe() {
  if (!activeMarkerId.value) return
  const m = markers.value.find(x => x.id === activeMarkerId.value)
  if (m?.floor_id && hiddenFloors.value.includes(m.floor_id)) hiddenFloors.value = hiddenFloors.value.filter(f => f !== m.floor_id)
  focusId.value = activeMarkerId.value
  canvasRef.value?.focusMarker(activeMarkerId.value)
}
function fit() {
  focusId.value = null
  canvasRef.value?.fit()
}
function toggleFloor(id: string) {
  hiddenFloors.value = hiddenFloors.value.includes(id) ? hiddenFloors.value.filter(f => f !== id) : [...hiddenFloors.value, id]
}
function onEsc() {
  if (listOpen.value) { listOpen.value = false; return }
  if (props.closable) emit('close')
}
defineExpose({ stats: () => canvasRef.value?.stats() ?? null, isReady: () => ready.value })
</script>

<style scoped>
.m3v { position: absolute; inset: 0; z-index: 70; background: #efebe4; color: #111; font-variant-numeric: tabular-nums; }
.m3v__canvas { position: absolute; inset: 0; }
.m3v__top {
  position: absolute; z-index: 5; display: flex; align-items: center; gap: 10px; pointer-events: none;
  top: calc(12px + env(safe-area-inset-top, 0px)); left: calc(12px + env(safe-area-inset-left, 0px)); right: calc(12px + env(safe-area-inset-right, 0px));
}
.m3v__top > * { pointer-events: auto; }
.m3v__back {
  display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 16px 0 12px; border-radius: 999px;
  border: 1px solid #dededb; background: #fff; color: #111; font: inherit; font-size: 13.5px; font-weight: 700; cursor: pointer;
}
.m3v__back:hover { background: #f1f1f0; }
.m3v__back:focus-visible, .m3v__btn:focus-visible, .m3v__chip:focus-visible, .m3v__item:focus-visible, .m3v__icon:focus-visible { outline: 2px solid #111; outline-offset: 2px; }
.m3v__hint { margin-left: auto; padding: 8px 14px; border-radius: 999px; background: rgba(255, 255, 255, 0.92); border: 1px solid #dededb; color: #5f5f5c; font-size: 12.5px; pointer-events: none; }

.m3v__bar {
  position: absolute; z-index: 5; left: 12px; right: 12px; bottom: calc(12px + env(safe-area-inset-bottom, 0px));
  display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: 8px; pointer-events: none;
}
.m3v__bar > * { pointer-events: auto; }
.m3v__actions, .m3v__floors, .m3v__row { display: flex; flex-wrap: wrap; gap: 8px; }
.m3v__actions { margin-left: auto; }
.m3v__btn, .m3v__chip {
  min-height: 48px; padding: 0 16px; border-radius: 12px; border: 1px solid #dededb; background: #fff; color: #111;
  font: inherit; font-size: 13.5px; font-weight: 650; cursor: pointer; transition: background-color 120ms, transform 120ms;
}
.m3v__btn:hover:not(:disabled), .m3v__chip:hover { background: #f1f1f0; }
.m3v__btn:active:not(:disabled), .m3v__chip:active { transform: scale(0.98); }
.m3v__btn:disabled { opacity: 0.5; cursor: default; }
.m3v__btn--primary { background: #111; border-color: #111; color: #fff; }
.m3v__btn--primary:hover:not(:disabled) { background: #2a2a2a; }
.m3v__chip { min-height: 40px; padding: 0 12px; color: #5f5f5c; }
.m3v__chip--on { background: #111; border-color: #111; color: #fff; }
.m3v__chip--on:hover { background: #2a2a2a; }

.m3v__panel--center { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: flex-start; justify-content: center; gap: 10px; padding: 80px 20px 120px; max-width: 520px; margin: 0 auto; }
.m3v__preview { width: 100%; max-height: 40vh; object-fit: contain; border-radius: 12px; border: 1px solid #dededb; background: #fff; }
.m3v__title { margin: 6px 0 0; font-size: 18px; font-weight: 750; }
.m3v__text { margin: 0; color: #5f5f5c; font-size: 14px; line-height: 1.5; }

.m3v__list {
  position: absolute; z-index: 6; right: 12px; top: calc(68px + env(safe-area-inset-top, 0px)); bottom: calc(76px + env(safe-area-inset-bottom, 0px));
  width: min(340px, calc(100% - 24px)); overflow-y: auto; overscroll-behavior: contain;
  padding: 12px; border-radius: 14px; background: #fff; border: 1px solid #dededb;
}
.m3v__list-head { display: flex; align-items: center; justify-content: space-between; margin-bottom: 6px; }
.m3v__list h2 { margin: 0; font-size: 15px; font-weight: 750; }
.m3v__list ul { list-style: none; margin: 0; padding: 0; display: grid; gap: 4px; }
.m3v__icon { width: 44px; height: 44px; border: 0; border-radius: 10px; background: transparent; color: #111; cursor: pointer; display: grid; place-items: center; }
.m3v__icon:hover { background: #f1f1f0; }
.m3v__item { width: 100%; min-height: 56px; display: flex; align-items: center; gap: 10px; padding: 6px; border: 0; border-radius: 10px; background: transparent; color: #111; text-align: left; font: inherit; cursor: pointer; }
.m3v__item:hover { background: #f1f1f0; }
.m3v__item[aria-current] { background: #f0fdf4; }
.m3v__item img, .m3v__item-ph { flex: none; width: 64px; height: 40px; border-radius: 6px; object-fit: cover; background: #f1f1f0; }
.m3v__item-text { display: grid; gap: 2px; min-width: 0; }
.m3v__item-text b { font-size: 14px; font-weight: 650; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.m3v__item-text small { font-size: 12px; color: #5f5f5c; }

@media (max-width: 640px) {
  .m3v__hint { display: none; }
  .m3v__bar { flex-direction: column; align-items: stretch; }
  .m3v__actions { margin-left: 0; display: grid; grid-auto-flow: column; grid-auto-columns: 1fr; }
  .m3v__floors { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; }
  .m3v__list { left: 12px; right: 12px; width: auto; top: auto; max-height: 55vh; bottom: calc(76px + env(safe-area-inset-bottom, 0px)); }
  .m3v__btn { padding: 0 10px; font-size: 13px; }
}
@media (prefers-reduced-motion: reduce) { .m3v__btn, .m3v__chip { transition: none; } }
</style>
