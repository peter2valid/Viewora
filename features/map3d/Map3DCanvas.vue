<template>
  <div ref="rootEl" class="m3c" :class="{ 'm3c--placing': placing, 'm3c--dragging': !!dragId }">
    <canvas
      ref="canvasEl"
      class="m3c__canvas"
      :aria-label="canvasLabel"
      role="img"
      @pointerdown="onCanvasDown"
      @pointerup="onCanvasUp"
      @pointercancel="downAt = null"
    />

    <!-- Markers: real buttons over the canvas (focusable, readable labels). -->
    <div class="m3c__markers" :class="{ 'm3c__markers--hidden': !ready }">
      <button
        v-for="m in markers"
        :key="m.id"
        :ref="(el) => setMarkerEl(m.id, el as HTMLElement | null)"
        type="button"
        class="m3c-marker"
        :class="[
          `m3c-marker--${m.category}`,
          {
            'm3c-marker--selected': m.id === selectedId,
            'm3c-marker--active': m.id === activeId,
            'm3c-marker--unlinked': m.unlinked,
            'm3c-marker--named': showLabels || m.id === selectedId || m.id === activeId,
          },
        ]"
        :aria-label="m.ariaLabel || m.label"
        :aria-current="m.id === activeId ? 'location' : undefined"
        :aria-pressed="editable ? m.id === selectedId : undefined"
        @pointerenter="hoverId = m.id"
        @pointerleave="hoverId === m.id && (hoverId = null)"
        @focus="hoverId = m.id"
        @blur="hoverId === m.id && (hoverId = null)"
        @pointerdown.stop="onMarkerDown($event, m.id)"
        @click.stop="onMarkerClick(m.id)"
        @keydown="onMarkerKey($event, m.id)"
      >
        <span class="m3c-marker__dot" aria-hidden="true" />
        <span class="m3c-marker__label">
          <span v-if="m.id === activeId" class="m3c-marker__here">{{ hereLabel }}</span>
          {{ m.label }}
        </span>
        <span v-if="m.thumb && (m.id === hoverId || m.id === selectedId)" class="m3c-marker__card" aria-hidden="true">
          <img :src="m.thumb" alt="" loading="lazy" decoding="async" />
        </span>
      </button>
    </div>

    <!-- Loading: honest progress, then processing. -->
    <div v-if="!ready && !failed" class="m3c__loading" role="status" aria-live="polite">
      <div class="m3c__skeleton" aria-hidden="true" />
      <div class="m3c__progress">
        <div class="m3c__bar"><span :style="{ width: progressPct != null ? `${progressPct}%` : '35%' }" :class="{ 'm3c__bar--busy': progressPct == null }" /></div>
        <span class="m3c__progress-text">{{ progressText }}</span>
      </div>
    </div>

    <div v-if="restoring" class="m3c__restoring" role="status">Restoring the 3D map…</div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from 'vue'
import type { CameraMode, MapFloor, MapTransform, MarkerCategory, Vec3 } from '~/shared/utils/map3d/doc'
import type { MapQuality } from '~/shared/utils/map3d/quality'
import type { MapFileSet } from '~/shared/utils/map3d/files'
import { formatBytes } from '~/shared/utils/map3d/files'
import type { MapEngine, ModelInfo } from './engine'
import { fetchModelBytes, evictModel, MapLoadError } from './modelCache'

export interface CanvasMarker {
  id: string
  position: Vec3
  label: string
  ariaLabel?: string
  category: MarkerCategory
  thumb?: string | null
  unlinked?: boolean
}
export type MapSource =
  | { kind: 'url'; url: string; format: 'glb' | 'gltf'; bytes?: number }
  | { kind: 'files'; set: MapFileSet }
export interface MapCanvasError { code: string; message: string; fatal: boolean }

const props = withDefaults(defineProps<{
  source: MapSource | null
  transform: MapTransform
  quality: MapQuality
  markers?: CanvasMarker[]
  floors?: MapFloor[]
  hiddenFloors?: string[]
  mode?: CameraMode
  initialView?: { position: Vec3; target: Vec3; aspect?: number } | null
  editable?: boolean
  placing?: boolean
  selectedId?: string | null
  activeId?: string | null
  showLabels?: boolean
  label?: string
  hereLabel?: string
  /** Only start downloading once the map is on screen. */
  lazy?: boolean
}>(), {
  markers: () => [],
  floors: () => [],
  hiddenFloors: () => [],
  mode: 'perspective',
  initialView: null,
  editable: false,
  placing: false,
  selectedId: null,
  activeId: null,
  showLabels: true,
  label: '3D map',
  hereLabel: 'You are here',
  lazy: true,
})

const emit = defineEmits<{
  (e: 'ready', info: ModelInfo): void
  (e: 'error', err: MapCanvasError): void
  (e: 'pick', p: { local: Vec3; normal: Vec3 | null }): void
  (e: 'marker-click', id: string): void
  (e: 'marker-move', p: { id: string; local: Vec3 }): void
  (e: 'marker-drag-end', p: { id: string; from: Vec3; to: Vec3 }): void
  (e: 'view-change'): void
}>()

const rootEl = ref<HTMLElement | null>(null)
const canvasEl = ref<HTMLCanvasElement | null>(null)
const engine = shallowRef<MapEngine | null>(null)
const ready = ref(false)
const failed = ref(false)
const restoring = ref(false)
const progress = ref<{ phase: 'wait' | 'download' | 'process'; loaded: number; total: number | null }>({ phase: 'wait', loaded: 0, total: null })
const hoverId = ref<string | null>(null)
const dragId = ref<string | null>(null)

const progressPct = computed(() => {
  const p = progress.value
  if (p.phase === 'download' && p.total) return Math.min(99, Math.round((p.loaded / p.total) * 100))
  return null
})
const progressText = computed(() => {
  const p = progress.value
  if (p.phase === 'download') return p.total ? `Downloading the 3D map… ${formatBytes(p.loaded)} of ${formatBytes(p.total)}` : `Downloading the 3D map… ${formatBytes(p.loaded)}`
  if (p.phase === 'process') return 'Preparing the 3D map…'
  return 'Loading the 3D map…'
})
const canvasLabel = computed(() => `${props.label}. Drag to turn, pinch or scroll to zoom.`)

// ── Lifecycle: start when visible, pause when hidden ───────────────────────
let io: IntersectionObserver | null = null
let ro: ResizeObserver | null = null
let onScreen = false
let started = false
let loadAbort: AbortController | null = null
let loadToken = 0
const reducedMotion = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const lossTimes: number[] = []
let restoreTimer: ReturnType<typeof setTimeout> | null = null

function updateActive() {
  const visible = onScreen && document.visibilityState === 'visible'
  engine.value?.setActive(visible)
}

async function start() {
  if (started) return
  started = true
  if (typeof window === 'undefined' || !('WebGLRenderingContext' in window)) {
    fail('webgl', 'This browser or device can\'t show 3D maps.', true)
    return
  }
  // Start the download now; the renderer and its code load in parallel.
  prefetchModel()
  try {
    const mod = await import('./engine')
    if (!canvasEl.value) return
    engine.value = mod.createMapEngine({
      canvas: canvasEl.value,
      quality: props.quality,
      reducedMotion,
      onFrame: placeMarkers,
      onContextLost,
      onContextRestored,
    })
  } catch (err: any) {
    fail(err?.code === 'webgl' ? 'webgl' : 'init', err?.message || 'The 3D map could not start on this device.', true)
    return
  }
  engine.value.setTransform(props.transform)
  updateActive()
  void load()
}

function fail(code: string, message: string, fatal: boolean) {
  failed.value = true
  emit('error', { code, message, fatal })
}

let prefetch: { url: string; promise: Promise<ArrayBuffer> } | null = null
function fetchUrl(src: { url: string; bytes?: number }): Promise<ArrayBuffer> {
  loadAbort?.abort()
  const ctrl = new AbortController()
  loadAbort = ctrl
  progress.value = { phase: 'download', loaded: 0, total: src.bytes ?? null }
  return fetchModelBytes(src.url, {
    signal: ctrl.signal,
    onProgress: (loaded, total) => { if (loadAbort === ctrl) progress.value = { phase: 'download', loaded, total: total ?? src.bytes ?? null } },
  })
}
function prefetchModel() {
  const src = props.source
  if (src?.kind !== 'url') return
  const promise = fetchUrl(src)
  promise.catch(() => {}) // surfaced by load()
  prefetch = { url: src.url, promise }
}

async function load() {
  const eng = engine.value
  const src = props.source
  if (!eng || !src) return
  const token = ++loadToken
  if (!prefetch || src.kind !== 'url' || prefetch.url !== src.url) { loadAbort?.abort(); prefetch = null }
  ready.value = false
  failed.value = false
  try {
    let info: ModelInfo
    if (src.kind === 'url') {
      const buf = await (prefetch?.url === src.url ? prefetch.promise : fetchUrl(src))
      prefetch = null
      if (token !== loadToken) return
      progress.value = { phase: 'process', loaded: 0, total: null }
      const base = src.url.slice(0, src.url.lastIndexOf('/') + 1)
      try {
        info = await eng.loadFromBuffer(buf, src.format, base)
      } catch (err) {
        await evictModel(src.url)
        throw err
      }
    } else {
      progress.value = { phase: 'process', loaded: 0, total: null }
      info = await eng.loadFromFiles(src.set)
    }
    if (token !== loadToken || engine.value !== eng) return
    eng.setTransform(props.transform)
    applyFloors()
    if (props.initialView) {
      eng.setMode(props.mode, false)
      eng.flyTo(props.initialView, false)
    } else {
      eng.setMode(props.mode, false)
    }
    ready.value = true
    emit('ready', info)
  } catch (err: any) {
    if (token !== loadToken) return
    if (err instanceof MapLoadError && err.code === 'aborted') return
    const code = err?.code || 'parse'
    fail(code, err?.message || 'The 3D map could not be loaded.', code === 'webgl' || code === 'too-complex')
  }
}

function onContextLost() {
  lossTimes.push(Date.now())
  while (lossTimes.length && Date.now() - lossTimes[0] > 60_000) lossTimes.shift()
  restoring.value = true
  if (restoreTimer) clearTimeout(restoreTimer)
  // Lost twice in a minute, or never comes back: this device can't keep it up.
  if (lossTimes.length >= 2) { restoring.value = false; fail('context-lost', 'The 3D map stopped working on this device.', true); return }
  restoreTimer = setTimeout(() => {
    if (restoring.value) { restoring.value = false; fail('context-lost', 'The 3D map stopped working on this device.', true) }
  }, 6000)
}
function onContextRestored() {
  restoring.value = false
  if (restoreTimer) { clearTimeout(restoreTimer); restoreTimer = null }
}

onMounted(() => {
  const root = rootEl.value!
  const onVis = () => updateActive()
  document.addEventListener('visibilitychange', onVis)
  cleanups.push(() => document.removeEventListener('visibilitychange', onVis))
  if ('ResizeObserver' in window) {
    ro = new ResizeObserver(() => { engine.value?.resize(); placeMarkers() })
    ro.observe(root)
  }
  if (props.lazy && 'IntersectionObserver' in window) {
    io = new IntersectionObserver((entries) => {
      onScreen = entries.some(e => e.isIntersecting)
      if (onScreen) void start()
      updateActive()
    }, { threshold: 0.01 })
    io.observe(root)
  } else {
    onScreen = true
    void start()
  }
})

const cleanups: Array<() => void> = []
onBeforeUnmount(() => {
  loadToken++
  loadAbort?.abort()
  io?.disconnect()
  ro?.disconnect()
  if (restoreTimer) clearTimeout(restoreTimer)
  if (dragRaf) cancelAnimationFrame(dragRaf)
  for (const c of cleanups) c()
  engine.value?.dispose()
  engine.value = null
  markerEls.clear()
})

// ── Reactive inputs → engine ───────────────────────────────────────────────
watch(() => props.source, () => { if (engine.value) void load() })
watch(() => props.transform, (t) => { engine.value?.setTransform(t); placeMarkers() }, { deep: true })
watch(() => props.mode, (m) => { if (ready.value && engine.value?.getMode() !== m) engine.value?.setMode(m) })
watch([() => props.floors, () => props.hiddenFloors], applyFloors, { deep: true })
watch(() => props.markers, () => { engine.value?.requestRender(); requestAnimationFrame(placeMarkers) }, { deep: true })
watch([hoverId, () => props.selectedId, () => props.activeId], () => requestAnimationFrame(placeMarkers))

function applyFloors() {
  engine.value?.setFloors(props.floors, new Set(props.hiddenFloors))
}

// ── Markers: positioned straight from the projection each frame ───────────
const markerEls = new Map<string, HTMLElement>()
function setMarkerEl(id: string, el: HTMLElement | null) {
  if (el) markerEls.set(id, el)
  else markerEls.delete(id)
}

function placeMarkers() {
  const eng = engine.value
  if (!eng) return
  const list = props.markers
  const pts = eng.project(list.map(m => m.position))
  list.forEach((m, i) => {
    const el = markerEls.get(m.id)
    if (!el) return
    const p = pts[i]
    el.style.transform = `translate3d(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px, 0)`
    el.style.visibility = p.visible ? 'visible' : 'hidden'
    // Nearer markers on top; the one being pointed at, picked or stood in
    // goes above all, so a neighbour's label can never hide it.
    const lift = m.id === hoverId.value || m.id === props.selectedId || m.id === dragId.value ? 2000 : m.id === props.activeId ? 1500 : 0
    el.style.zIndex = String(lift + 1000 - Math.round(p.depth * 500))
  })
  emit('view-change')
}

// ── Pointer: click to place, drag markers ──────────────────────────────────
let downAt: { x: number; y: number; t: number } | null = null
function onCanvasDown(e: PointerEvent) {
  downAt = { x: e.clientX, y: e.clientY, t: performance.now() }
}
function onCanvasUp(e: PointerEvent) {
  const d = downAt
  downAt = null
  if (!d || !props.editable || !props.placing || !engine.value) return
  // A tap, not the end of an orbit drag.
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 500) return
  const hit = engine.value.pick(e.clientX, e.clientY)
  if (hit) emit('pick', hit)
}

let dragFrom: Vec3 | null = null
let dragLast: Vec3 | null = null
let dragRaf = 0
let pendingMove: { x: number; y: number } | null = null
let dragMoved = false
function onMarkerDown(e: PointerEvent, id: string) {
  hoverId.value = id
  if (!props.editable || e.button !== 0) return
  const m = props.markers.find(x => x.id === id)
  if (!m) return
  dragId.value = id
  dragFrom = [...m.position] as Vec3
  dragLast = null
  dragMoved = false
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  engine.value?.setControlsEnabled(false)
  const startX = e.clientX, startY = e.clientY
  const move = (ev: PointerEvent) => {
    if (!dragMoved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < 4) return
    dragMoved = true
    pendingMove = { x: ev.clientX, y: ev.clientY }
    if (!dragRaf) dragRaf = requestAnimationFrame(stepDrag)
  }
  const up = () => {
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', up)
    window.removeEventListener('pointercancel', up)
    engine.value?.setControlsEnabled(true)
    if (dragRaf) { cancelAnimationFrame(dragRaf); dragRaf = 0; stepDrag() }
    if (dragMoved && dragFrom && dragLast) emit('marker-drag-end', { id, from: dragFrom, to: dragLast })
    suppressClick = dragMoved
    dragId.value = null
  }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', up)
}
function stepDrag() {
  dragRaf = 0
  if (!pendingMove || !dragId.value || !engine.value) return
  const hit = engine.value.pick(pendingMove.x, pendingMove.y)
  pendingMove = null
  if (!hit) return
  dragLast = hit.local
  emit('marker-move', { id: dragId.value, local: hit.local })
}
let suppressClick = false
function onMarkerClick(id: string) {
  if (suppressClick) { suppressClick = false; return }
  emit('marker-click', id)
}
function onMarkerKey(e: KeyboardEvent, id: string) {
  if (e.key === 'Escape') (e.currentTarget as HTMLElement).blur()
  if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); emit('marker-click', id) }
}

defineExpose({
  fit: (animate = true) => engine.value?.fit(animate),
  setMode: (m: CameraMode, animate = true) => engine.value?.setMode(m, animate),
  flyTo: (v: { position: Vec3; target: Vec3; aspect?: number }, animate = true) => engine.value?.flyTo(v, animate),
  focusMarker(id: string, animate = true) {
    const m = props.markers.find(x => x.id === id)
    if (m) engine.value?.focusLocal(m.position, animate)
  },
  getView: () => {
    const v = engine.value?.getView()
    const el = rootEl.value
    return v ? { ...v, aspect: el && el.clientHeight ? Math.round((el.clientWidth / el.clientHeight) * 1000) / 1000 : undefined } : null
  },
  snapshot: (type?: string, q?: number) => engine.value?.snapshot(type, q) ?? Promise.resolve(null),
  stats: () => engine.value?.stats() ?? null,
  retry: () => { failed.value = false; if (engine.value) void load(); else { started = false; void start() } },
  isReady: () => ready.value,
})
</script>

<style scoped>
.m3c { position: relative; width: 100%; height: 100%; overflow: hidden; background: #efebe4; touch-action: none; user-select: none; -webkit-user-select: none; }
.m3c__canvas { display: block; width: 100%; height: 100%; outline: none; cursor: grab; }
.m3c__canvas:active { cursor: grabbing; }
.m3c--placing .m3c__canvas { cursor: crosshair; }
.m3c__markers { position: absolute; inset: 0; pointer-events: none; }
.m3c__markers--hidden { visibility: hidden; }

/* Marker: a dot on the spot, a label pill beside it. Positioned by transform. */
.m3c-marker {
  position: absolute; left: 0; top: 0;
  display: flex; align-items: center; gap: 6px;
  min-width: 48px; min-height: 48px; margin: -24px 0 0 -24px; padding: 0 0 0 16px;
  border: 0; background: transparent; color: #111; font: inherit;
  pointer-events: auto; cursor: pointer; will-change: transform;
  -webkit-tap-highlight-color: transparent;
}
.m3c-marker__dot {
  flex: none; width: 16px; height: 16px; border-radius: 50%;
  background: #111; border: 3px solid #fff;
  box-shadow: 0 1px 4px rgba(17, 17, 17, 0.35);
  transition: transform 140ms ease-out, background-color 140ms;
}
.m3c-marker--facility .m3c-marker__dot { border-radius: 4px; }
.m3c-marker--entrance .m3c-marker__dot { border-radius: 4px; transform: rotate(45deg); }
.m3c-marker--pathway .m3c-marker__dot { width: 12px; height: 12px; background: #5f5f5c; }
.m3c-marker--outdoor .m3c-marker__dot { background: #3f6212; }
.m3c-marker--unlinked .m3c-marker__dot { background: #fff; border-color: #8c8c87; border-style: dashed; }
.m3c-marker__label {
  display: none; max-width: 180px; padding: 5px 10px; border-radius: 999px;
  background: rgba(255, 255, 255, 0.96); color: #111; border: 1px solid #dededb;
  font-size: 12.5px; font-weight: 650; line-height: 1.2; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  box-shadow: 0 1px 2px rgba(17, 17, 17, 0.06);
}
.m3c-marker--named .m3c-marker__label { display: block; }
.m3c-marker:hover .m3c-marker__label, .m3c-marker:focus-visible .m3c-marker__label { display: block; }
.m3c-marker:hover .m3c-marker__dot { transform: scale(1.2); }
.m3c-marker--entrance:hover .m3c-marker__dot { transform: rotate(45deg) scale(1.2); }
.m3c-marker:focus-visible { outline: none; }
.m3c-marker:focus-visible .m3c-marker__label { outline: 2px solid #111; outline-offset: 2px; }
.m3c-marker:active .m3c-marker__dot { transform: scale(0.92); }
.m3c-marker--selected .m3c-marker__label { background: #111; color: #fff; border-color: #111; }
.m3c-marker--selected .m3c-marker__dot { background: #16a34a; transform: scale(1.25); }
.m3c-marker--active .m3c-marker__dot { background: #16a34a; box-shadow: 0 0 0 5px rgba(22, 163, 74, 0.25), 0 1px 4px rgba(17, 17, 17, 0.35); }
.m3c-marker__here { display: block; font-size: 10px; font-weight: 750; letter-spacing: 0.04em; text-transform: uppercase; color: #15803d; }
.m3c-marker--selected .m3c-marker__here { color: #86efac; }
.m3c-marker__card {
  pointer-events: none;
  position: absolute; left: 16px; bottom: 44px; width: 132px; height: 74px; overflow: hidden;
  border-radius: 10px; border: 2px solid #fff; background: #dededb;
  box-shadow: 0 8px 20px rgba(17, 17, 17, 0.18);
}
.m3c-marker__card img { width: 100%; height: 100%; object-fit: cover; display: block; }
.m3c--dragging .m3c-marker { cursor: grabbing; }

.m3c__loading { position: absolute; inset: 0; display: flex; align-items: flex-end; justify-content: center; padding: 24px; }
.m3c__skeleton {
  position: absolute; left: 50%; top: 46%; width: min(56%, 360px); aspect-ratio: 1.6; transform: translate(-50%, -50%) skewY(-8deg);
  border-radius: 10px; background: linear-gradient(90deg, #e4dfd6 0%, #ece8e1 50%, #e4dfd6 100%); background-size: 200% 100%;
  animation: m3c-shimmer 1.4s linear infinite;
}
.m3c__progress { position: relative; width: min(320px, 100%); display: grid; gap: 8px; text-align: left; }
.m3c__bar { height: 4px; border-radius: 999px; background: #dededb; overflow: hidden; }
.m3c__bar span { display: block; height: 100%; background: #111; border-radius: inherit; transition: width 150ms linear; }
.m3c__bar--busy { animation: m3c-busy 1.1s ease-in-out infinite alternate; }
.m3c__progress-text { font-size: 12.5px; color: #5f5f5c; font-variant-numeric: tabular-nums; }
.m3c__restoring { position: absolute; left: 50%; top: 16px; transform: translateX(-50%); padding: 6px 12px; border-radius: 999px; background: #fff; border: 1px solid #dededb; font-size: 12.5px; color: #111; }
@keyframes m3c-shimmer { to { background-position: -200% 0; } }
@keyframes m3c-busy { from { transform: translateX(-60%); } to { transform: translateX(220%); } }
@media (prefers-reduced-motion: reduce) {
  .m3c__skeleton, .m3c__bar--busy { animation: none; }
  .m3c-marker__dot, .m3c__bar span { transition: none; }
}
</style>
