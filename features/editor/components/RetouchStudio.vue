<template>
  <div class="rs" role="dialog" aria-modal="true" aria-labelledby="rs-title" @keydown="onKey" tabindex="-1" ref="root">
    <header class="rs-head">
      <div class="rs-head__text">
        <h2 id="rs-title">Retouch</h2>
        <p>{{ headline }}</p>
      </div>
      <p v-if="editsLeftLabel" class="rs-head__meta">{{ editsLeftLabel }}</p>
      <button type="button" class="rs-icon" aria-label="Close retouch" @click="requestClose">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>

    <div
      ref="stage"
      class="rs-stage"
      :class="{ 'rs-stage--pan': panning || spaceDown, 'rs-stage--busy': busy }"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="onUp"
      @pointerleave="cursor = null"
      @wheel.prevent="onWheel"
    >
      <div class="rs-world" :style="worldStyle">
        <img
          ref="imgEl"
          :src="shownUrl"
          :width="size"
          :height="size"
          alt="The area you're retouching"
          draggable="false"
          @load="imageReady = true"
        >
        <canvas ref="paint" class="rs-paint" :class="{ 'rs-paint--hidden': comparing }" :width="size" :height="size" />
      </div>
      <div
        v-if="cursor && !busy && !panning && !spaceDown"
        class="rs-cursor"
        :class="{ 'rs-cursor--erase': tool === 'eraser' }"
        :style="{ left: `${cursor.x}px`, top: `${cursor.y}px`, width: `${brush * view.k}px`, height: `${brush * view.k}px` }"
      />

      <div v-if="!imageReady" class="rs-status">Loading the photo…</div>
      <div v-if="retouch.stage.value === 'erasing'" class="rs-status" role="status">
        <span class="rs-spinner" aria-hidden="true" />
        <span>
          <strong>{{ retouch.slow.value ? 'Still erasing…' : 'Erasing…' }}</strong>
          <small v-if="retouch.slow.value">Large areas take up to a minute, and the first erase after a quiet spell also has to start the engine. Keep this window open.</small>
        </span>
      </div>
      <div v-if="retouch.stage.value === 'saving'" class="rs-status" role="status">
        <span class="rs-spinner" aria-hidden="true" /><strong>Saving into the 360° photo…</strong>
      </div>
      <p v-if="comparing" class="rs-badge">Before</p>
    </div>

    <p v-if="retouch.error.value" class="rs-error" role="alert">{{ retouch.error.value }}</p>

    <footer class="rs-bar">
      <div class="rs-group" role="group" aria-label="Brush">
        <button type="button" class="rs-tool" :aria-pressed="tool === 'brush'" @click="tool = 'brush'" title="Brush (B)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9.06 11.9l8.07-8.06a2.85 2.85 0 1 1 4.03 4.03l-8.06 8.08"/><path d="M7.07 14.94c-1.66 0-3 1.35-3 3.02 0 1.33-2.5 1.52-2 2.02 1.08 1.1 2.49 2.02 4 2.02 2.2 0 4-1.8 4-4.04a3.01 3.01 0 0 0-3-3.02z"/></svg>
          <span>Brush</span>
        </button>
        <button type="button" class="rs-tool" :aria-pressed="tool === 'eraser'" @click="tool = 'eraser'" title="Unbrush (E)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3a1 1 0 0 1 0-1.4l10-10a1 1 0 0 1 1.4 0l5.6 5.6a1 1 0 0 1 0 1.4L11 21"/><path d="M22 21H7M5 11l9 9"/></svg>
          <span>Unbrush</span>
        </button>
        <label class="rs-size">
          <span class="sr-only">Brush size</span>
          <input v-model.number="brushPct" type="range" :min="BRUSH_MIN_PCT" :max="BRUSH_MAX_PCT" step="0.1" aria-label="Brush size ([ and ])">
        </label>
      </div>

      <div class="rs-group">
        <button type="button" class="rs-tool" :disabled="!strokes.length || busy" @click="undoStroke" title="Undo stroke (Ctrl+Z)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7v6h6"/><path d="M21 17a9 9 0 0 0-15-6.7L3 13"/></svg>
          <span>Undo stroke</span>
        </button>
        <button
          type="button"
          class="rs-tool"
          :disabled="!session.step || busy"
          @pointerdown="comparing = true"
          @pointerup="comparing = false"
          @pointerleave="comparing = false"
          @keydown.space.prevent="comparing = true"
          @keyup.space.prevent="comparing = false"
          title="Hold to see the original (C)"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>
          <span>Hold to compare</span>
        </button>
        <button type="button" class="rs-tool rs-tool--text" :disabled="!session.step || busy" @click="retouch.undo()" title="Undo the last erase">
          <span>Undo erase</span>
        </button>
        <button type="button" class="rs-tool rs-tool--quiet rs-tool--text" @click="fit" title="Fit to screen (0)">
          <span>Fit</span>
        </button>
      </div>

      <div class="rs-group rs-group--main">
        <button
          v-if="strokes.length || !session.step"
          type="button"
          class="rs-primary"
          :disabled="!hasPaint || busy"
          @click="runErase"
        >
          Erase brushed area
        </button>
        <template v-else>
          <button type="button" class="rs-primary" :disabled="busy" @click="emit('save')">Save to photo</button>
        </template>
      </div>
    </footer>

    <div v-if="confirmClose" class="rs-confirm" role="alertdialog" aria-labelledby="rs-confirm-title">
      <div class="rs-confirm__box">
        <h3 id="rs-confirm-title">Leave without saving?</h3>
        <p>Your erases in this area won't be added to the photo.</p>
        <div class="rs-confirm__actions">
          <button type="button" class="rs-tool" @click="confirmClose = false">Keep editing</button>
          <button type="button" class="rs-danger" @click="emit('close')">Discard</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import type { RetouchApi, RetouchSession } from '~/features/editor/composables/useRetouch'

const props = defineProps<{ retouch: RetouchApi; session: RetouchSession }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'save'): void }>()

// Brush size as a share of the crop side: the same stroke covers the same part
// of the room whatever the photo's resolution.
const BRUSH_MIN_PCT = 0.4
const BRUSH_MAX_PCT = 12
const BRUSH_DEFAULT_PCT = 3
const ZOOM_MAX = 8                     // screen px per photo px
const STROKE_COLOUR = '#ff3b5c'

type Stroke = { tool: 'brush' | 'eraser'; width: number; pts: number[] }

const root  = ref<HTMLElement | null>(null)
const stage = ref<HTMLElement | null>(null)
const paint = ref<HTMLCanvasElement | null>(null)
const imgEl = ref<HTMLImageElement | null>(null)

const size = computed(() => props.session.size)
const tool = ref<'brush' | 'eraser'>('brush')
const brushPct = ref(BRUSH_DEFAULT_PCT)
const brush = computed(() => Math.max(2, size.value * brushPct.value / 100))
const strokes = ref<Stroke[]>([])
const hasPaint = ref(false)
const comparing = ref(false)
const confirmClose = ref(false)
const imageReady = ref(false)
const shownUrl = ref(props.session.imageUrl)
const cursor = ref<{ x: number; y: number } | null>(null)
const spaceDown = ref(false)
const panning = ref(false)

const view = reactive({ k: 1, tx: 0, ty: 0, fitK: 1 })
const worldStyle = computed(() => ({
  width: `${size.value}px`,
  height: `${size.value}px`,
  transform: `translate(${view.tx}px, ${view.ty}px) scale(${view.k})`,
}))

const busy = computed(() => props.retouch.stage.value === 'erasing' || props.retouch.stage.value === 'saving')
const headline = computed(() => {
  if (strokes.value.length) return 'Cover the object and its shadow, a little past its edges. Then press Erase.'
  if (props.session.step) return 'Looks right? Save it to the photo, or brush again to refine.'
  return 'Brush over what you want to remove: sand, a spill, a bin.'
})
const editsLeftLabel = computed(() => {
  const n = props.retouch.editsLeft.value
  if (n === null || n === Infinity) return ''
  return `${n} photo edit${n === 1 ? '' : 's'} left this month`
})

// ── New image from the server: preload, then swap (no flash) ───────────────
watch(() => [props.session.imageUrl, comparing.value] as const, ([url, before]) => {
  const next = before ? props.session.beforeUrl : url
  if (next === shownUrl.value) return
  const img = new Image()
  img.onload = () => { shownUrl.value = next }
  img.src = next
})

// ── View: fit, zoom, pan ───────────────────────────────────────────────────
function fit() {
  const el = stage.value
  if (!el) return
  const r = el.getBoundingClientRect()
  view.fitK = Math.min(r.width / size.value, r.height / size.value) * 0.96
  view.k = view.fitK
  view.tx = (r.width - size.value * view.k) / 2
  view.ty = (r.height - size.value * view.k) / 2
}

function zoomAt(px: number, py: number, factor: number) {
  const k = Math.min(ZOOM_MAX, Math.max(view.fitK * 0.5, view.k * factor))
  view.tx = px - (px - view.tx) * (k / view.k)
  view.ty = py - (py - view.ty) * (k / view.k)
  view.k = k
}

function local(e: { clientX: number; clientY: number }) {
  const r = stage.value!.getBoundingClientRect()
  return { x: e.clientX - r.left, y: e.clientY - r.top }
}
function toImage(p: { x: number; y: number }) {
  return { x: (p.x - view.tx) / view.k, y: (p.y - view.ty) / view.k }
}

function onWheel(e: WheelEvent) {
  const p = local(e)
  zoomAt(p.x, p.y, Math.exp(-e.deltaY * 0.0015))
}

// ── Pointers: one finger/mouse paints, two fingers pinch, Space/middle pans ─
const pointers = new Map<number, { x: number; y: number }>()
let drawing: Stroke | null = null
let pinch: { d: number; mid: { x: number; y: number } } | null = null
let panFrom: { x: number; y: number } | null = null

function onDown(e: PointerEvent) {
  if (busy.value || !imageReady.value) return
  stage.value!.setPointerCapture(e.pointerId)
  const p = local(e)
  pointers.set(e.pointerId, p)

  if (pointers.size === 2) {           // second finger: stop painting, start pinch
    cancelStroke()
    const [a, b] = [...pointers.values()]
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } }
    return
  }
  if (spaceDown.value || e.button === 1) {
    panning.value = true
    panFrom = p
    return
  }
  if (e.button !== 0) return
  const q = toImage(p)
  drawing = { tool: tool.value, width: brush.value, pts: [q.x, q.y] }
  drawSegment(drawing, 0)
}

function onMove(e: PointerEvent) {
  const p = local(e)
  cursor.value = e.pointerType === 'mouse' ? p : null
  if (!pointers.has(e.pointerId)) return
  pointers.set(e.pointerId, p)

  if (pinch && pointers.size === 2) {
    const [a, b] = [...pointers.values()]
    const d = Math.hypot(a.x - b.x, a.y - b.y)
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    view.tx += mid.x - pinch.mid.x
    view.ty += mid.y - pinch.mid.y
    zoomAt(mid.x, mid.y, d / pinch.d)
    pinch = { d, mid }
    return
  }
  if (panning.value && panFrom) {
    view.tx += p.x - panFrom.x
    view.ty += p.y - panFrom.y
    panFrom = p
    return
  }
  if (drawing) {
    const q = toImage(p)
    const n = drawing.pts.length
    // Skip sub-pixel moves so long strokes stay light
    if (Math.hypot(q.x - drawing.pts[n - 2], q.y - drawing.pts[n - 1]) < Math.max(1, drawing.width * 0.08)) return
    drawing.pts.push(q.x, q.y)
    drawSegment(drawing, drawing.pts.length - 4)
  }
}

function onUp(e: PointerEvent) {
  pointers.delete(e.pointerId)
  if (pointers.size < 2) pinch = null
  if (panning.value && pointers.size === 0) { panning.value = false; panFrom = null }
  if (drawing && pointers.size === 0) {
    strokes.value.push(drawing)
    drawing = null
    hasPaint.value = computeHasPaint()
  }
}

function cancelStroke() {
  if (!drawing) return
  drawing = null
  redraw()
}

// ── Painting ───────────────────────────────────────────────────────────────
function ctx() { return paint.value!.getContext('2d', { willReadFrequently: false })! }

function drawSegment(s: Stroke, from: number) {
  const c = ctx()
  c.save()
  c.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over'
  c.strokeStyle = c.fillStyle = STROKE_COLOUR
  c.lineWidth = s.width
  c.lineCap = c.lineJoin = 'round'
  const p = s.pts
  if (p.length === 2 || from < 0) {
    c.beginPath(); c.arc(p[0], p[1], s.width / 2, 0, Math.PI * 2); c.fill()
  }
  if (p.length >= 4) {
    const i = Math.max(0, from)
    c.beginPath(); c.moveTo(p[i], p[i + 1])
    for (let j = i + 2; j < p.length; j += 2) c.lineTo(p[j], p[j + 1])
    c.stroke()
  }
  c.restore()
}

function redraw() {
  const c = ctx()
  c.clearRect(0, 0, size.value, size.value)
  for (const s of strokes.value) drawSegment(s, -1)
  hasPaint.value = computeHasPaint()
}

/** Any brushed pixel left after "unbrush" strokes? Checked on a small copy. */
function computeHasPaint(): boolean {
  if (!strokes.value.some(s => s.tool === 'brush')) return false
  const probe = document.createElement('canvas')
  probe.width = probe.height = 256
  const pc = probe.getContext('2d')!
  pc.drawImage(paint.value!, 0, 0, 256, 256)
  const d = pc.getImageData(0, 0, 256, 256).data
  for (let i = 3; i < d.length; i += 4) if (d[i] > 0) return true
  return false
}

function undoStroke() {
  strokes.value.pop()
  redraw()
}

function clearStrokes() {
  strokes.value = []
  redraw()
}

/** The brush layer as the server wants it: PNG, crop-sized, alpha = brushed. */
function maskBase64(): string {
  return paint.value!.toDataURL('image/png').split(',')[1]
}

async function runErase() {
  if (!hasPaint.value || busy.value) return
  const ok = await props.retouch.erase(maskBase64())
  if (ok) clearStrokes()   // the fill is now part of the image; on failure strokes stay
}

// ── Keyboard ───────────────────────────────────────────────────────────────
function onKey(e: KeyboardEvent) {
  const k = e.key.toLowerCase()
  if ((e.ctrlKey || e.metaKey) && k === 'z') { e.preventDefault(); undoStroke(); return }
  if (e.ctrlKey || e.metaKey || e.altKey) return
  if (k === 'escape') { e.preventDefault(); confirmClose.value ? (confirmClose.value = false) : requestClose(); return }
  if (k === ' ' && !(e.target as HTMLElement)?.closest('button')) { e.preventDefault(); spaceDown.value = true; return }
  if (k === 'b') tool.value = 'brush'
  else if (k === 'e') tool.value = 'eraser'
  else if (k === '[') brushPct.value = Math.max(BRUSH_MIN_PCT, +(brushPct.value / 1.25).toFixed(2))
  else if (k === ']') brushPct.value = Math.min(BRUSH_MAX_PCT, +(brushPct.value * 1.25).toFixed(2))
  else if (k === '0') fit()
  else if (k === 'c' && props.session.step) comparing.value = true
  else if (k === 'enter' && hasPaint.value) runErase()
}
function onKeyUp(e: KeyboardEvent) {
  if (e.key === ' ') spaceDown.value = false
  if (e.key.toLowerCase() === 'c') comparing.value = false
}

function requestClose() {
  if (busy.value) return
  if (props.session.step || strokes.value.length) confirmClose.value = true
  else emit('close')
}

const onResize = () => fit()
onMounted(async () => {
  await nextTick()
  // A cached crop can finish loading before this component is listening
  if (imgEl.value?.complete && imgEl.value.naturalWidth) imageReady.value = true
  fit()
  root.value?.focus()
  window.addEventListener('resize', onResize)
  window.addEventListener('keyup', onKeyUp)
})
onBeforeUnmount(() => {
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keyup', onKeyUp)
})
</script>

<style scoped>
.rs {
  position: fixed; inset: 0; z-index: 60;
  display: grid; grid-template-rows: auto 1fr auto auto;
  background: #111113; color: #f4f4f5;
  font-family: var(--font-sans);
  outline: none;
}
.rs-head {
  display: flex; align-items: center; gap: 16px;
  padding: 12px 16px; border-bottom: 1px solid #2a2a2e;
}
.rs-head__text { flex: 1; min-width: 0; }
.rs-head h2 { margin: 0; font-size: 15px; font-weight: 650; }
.rs-head p { margin: 2px 0 0; color: #a1a1aa; font-size: 13px; }
.rs-head__meta { margin: 0; color: #a1a1aa; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }

.rs-stage { position: relative; overflow: hidden; touch-action: none; cursor: none; background: #0b0b0c; }
.rs-stage--pan { cursor: grab; }
.rs-stage--busy { cursor: progress; }
.rs-world { position: absolute; left: 0; top: 0; transform-origin: 0 0; }
.rs-world img, .rs-paint { position: absolute; inset: 0; width: 100%; height: 100%; user-select: none; -webkit-user-drag: none; }
.rs-world img { image-rendering: auto; }
.rs-paint { opacity: 0.5; }
.rs-paint--hidden { opacity: 0; }

.rs-cursor {
  position: absolute; pointer-events: none;
  transform: translate(-50%, -50%);
  border: 1.5px solid #fff; border-radius: 50%;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
}
.rs-cursor--erase { border-style: dashed; }

.rs-status {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  display: flex; align-items: center; gap: 12px;
  max-width: min(420px, calc(100% - 32px));
  padding: 14px 18px; border-radius: 12px;
  background: rgba(17, 17, 19, 0.92); color: #fff; font-size: 14px;
}
.rs-status small { display: block; margin-top: 4px; color: #a1a1aa; font-size: 12px; line-height: 1.45; }
.rs-spinner {
  flex: none; width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.25); border-top-color: #fff;
  animation: rs-spin 0.8s linear infinite;
}
@keyframes rs-spin { to { transform: rotate(360deg); } }
.rs-badge {
  position: absolute; left: 16px; top: 16px; margin: 0;
  padding: 4px 10px; border-radius: 999px; background: rgba(0, 0, 0, 0.7); font-size: 12px; font-weight: 600;
}

.rs-error {
  margin: 0; padding: 10px 16px;
  background: rgba(248, 113, 113, 0.12); color: #fca5a5; font-size: 13px;
  border-top: 1px solid rgba(248, 113, 113, 0.25);
}

.rs-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px;
  padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  border-top: 1px solid #2a2a2e;
}
.rs-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.rs-group--main { margin-left: auto; }

.rs-tool, .rs-icon, .rs-primary, .rs-danger {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 0 12px; border-radius: 10px;
  font: inherit; font-size: 13px; font-weight: 550; cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.rs-tool { min-width: 44px; border: 1px solid #34343a; background: #1c1c20; color: #e4e4e7; }
.rs-tool:hover:not(:disabled) { background: #26262b; }
.rs-tool[aria-pressed='true'] { background: #f4f4f5; border-color: #f4f4f5; color: #111113; }
.rs-tool--quiet { background: transparent; }
.rs-icon { width: 44px; padding: 0; border: 1px solid #34343a; background: transparent; color: #e4e4e7; }
.rs-primary { padding: 0 18px; border: 0; background: #f4f4f5; color: #111113; font-weight: 650; }
.rs-primary:hover:not(:disabled) { background: #fff; }
.rs-danger { border: 0; background: #dc2626; color: #fff; }
.rs-tool:active:not(:disabled), .rs-primary:active:not(:disabled), .rs-danger:active { transform: scale(0.97); }
.rs-tool:disabled, .rs-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.rs-tool:focus-visible, .rs-icon:focus-visible, .rs-primary:focus-visible, .rs-danger:focus-visible, .rs-size input:focus-visible {
  outline: 2px solid #fff; outline-offset: 2px;
}

.rs-size { display: inline-flex; align-items: center; min-height: 44px; padding: 0 4px; }
.rs-size input { width: 120px; accent-color: #f4f4f5; }

.rs-confirm {
  position: absolute; inset: 0; z-index: 2;
  display: grid; place-items: center; padding: 16px;
  background: rgba(0, 0, 0, 0.6);
}
.rs-confirm__box { width: min(360px, 100%); padding: 20px; border-radius: 14px; background: #1c1c20; border: 1px solid #34343a; }
.rs-confirm__box h3 { margin: 0 0 6px; font-size: 16px; }
.rs-confirm__box p { margin: 0 0 16px; color: #a1a1aa; font-size: 14px; line-height: 1.5; }
.rs-confirm__actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 720px) {
  .rs-head__meta { display: none; }
  .rs-bar { gap: 8px; padding-inline: 12px; }
  .rs-tool:not(.rs-tool--text) span { display: none; }
  .rs-tool { min-width: 48px; min-height: 48px; }
  .rs-group--main { width: 100%; margin-left: 0; }
  .rs-primary { flex: 1; min-height: 48px; }
  .rs-size input { width: 96px; }
}
@media (hover: none) { .rs-stage { cursor: auto; } }
@media (prefers-reduced-motion: reduce) {
  .rs-tool, .rs-icon, .rs-primary, .rs-danger { transition: none; }
  .rs-spinner { animation-duration: 2.4s; }
}
</style>
