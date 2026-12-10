<template>
  <!--
    Focus mode for picking what an AI photo edit changes. While it is open the
    editor's chrome (bars, dock, panels, hotspot labels) fades away so only
    the photo is left. Three ways to pick:
      draw  — drag a box on the photo as it is on screen
      move  — turn and zoom the view first (the overlay lets the viewer through)
      whole — the whole 360° photo, flattened, for areas too big for one screen
    Picking an area closes it and everything comes back.
  -->
  <!-- On body: the editor sits in a lower stacking layer than the page tabs -->
  <Teleport to="body">
  <div
    class="area-overlay"
    :class="[`area-overlay--${mode}`]"
    role="application"
    :aria-label="hint ? `Drag a box ${hint}` : 'Pick the area you want the AI to change'"
  >
    <!-- Draw directly on the photo -->
    <div
      v-if="mode === 'draw'"
      class="area-overlay__surface"
      @pointerdown="onDown"
      @pointermove="onMove"
      @pointerup="onUp"
      @pointercancel="cancelDrag"
    >
      <div
        v-if="box"
        class="area-overlay__box"
        :style="{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }"
      />
    </div>

    <!-- The whole photo, flattened and rolled so the way you were facing is in the middle -->
    <div v-else-if="mode === 'whole'" class="area-whole">
      <div
        ref="frameEl"
        class="area-whole__frame"
        @pointerdown="onDown"
        @pointermove="onMove"
        @pointerup="onUp"
        @pointercancel="cancelDrag"
      >
        <div class="area-whole__strip" :style="{ transform: `translateX(${stripShift}%)` }" aria-hidden="true">
          <img v-for="i in 3" :key="i" :src="panoramaUrl!" alt="" draggable="false" @load="loaded = true" />
        </div>
        <div v-if="!loaded" class="area-whole__loading"><span class="area-spinner" /> Unrolling the photo…</div>
        <div class="area-whole__facing" :style="{ top: `${facingTopPct}%` }" aria-hidden="true">
          <span class="area-whole__facing-dot" />
          <span class="area-whole__facing-label">You were facing here</span>
        </div>
        <div
          v-if="box"
          class="area-overlay__box"
          :style="{ left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` }"
        />
      </div>
    </div>

    <!-- Guide: what to do now, and the other ways to pick -->
    <div v-show="!dragging" class="area-guide" :class="{ 'area-guide--low': mode === 'whole' }" @pointerdown.stop>
      <p class="area-guide__title">
        <template v-if="mode === 'draw' && hint">Drag a box {{ hint }}</template>
        <template v-else-if="mode === 'draw'">Draw a box around what you’d like to change</template>
        <template v-else-if="mode === 'move'">Turn and zoom until it’s in view</template>
        <template v-else>Here’s the whole 360° photo, laid flat</template>
      </p>
      <p class="area-guide__sub">
        <template v-if="mode === 'draw'">Drag across the photo. Everything else is tucked away until you’re done.</template>
        <template v-else-if="mode === 'move'">Drag to look around, scroll to zoom, then go back to drawing.</template>
        <template v-else>Drag a box around everything you want changed, even floor to ceiling. Straight lines look curved here, and that’s normal.</template>
      </p>
      <div class="area-guide__actions">
        <template v-if="mode === 'draw'">
          <button type="button" class="area-btn" @click="mode = 'move'">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>
            Move the view
          </button>
          <button v-if="panoramaUrl" type="button" class="area-btn area-btn--accent" @click="openWhole">
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
            Too big to fit? See the whole photo
          </button>
        </template>
        <button v-else-if="mode === 'move'" type="button" class="area-btn area-btn--accent" @click="mode = 'draw'">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="4 3"/></svg>
          Back to drawing
        </button>
        <button v-else type="button" class="area-btn" @click="mode = 'draw'">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg>
          Back to the normal view
        </button>
        <button type="button" class="area-btn area-btn--ghost" @click="emit('cancel')">Cancel <kbd>Esc</kbd></button>
      </div>
    </div>
  </div>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { frameToYawPitch, stripShiftPct } from '~/shared/utils/wholePhoto'

type Point = { yaw: number; pitch: number }
export type AreaShape = 'view' | 'latlong'

const props = defineProps<{
  /** Page coords → panorama position (from the viewer). */
  toSpherical: (clientX: number, clientY: number) => Point | null
  /** The scene's flat 360° picture (2:1), for "See the whole photo". */
  panoramaUrl?: string | null
  /** Where the camera points when the overlay opens. */
  facing?: Point | null
  /** Replaces the default "what to change" wording after "Drag a box" (Retouch uses this). */
  hint?: string
}>()

const emit = defineEmits<{
  /** 'view' = drawn on screen, 'latlong' = drawn on the flat whole photo */
  (e: 'select', corners: Point[], shape: AreaShape): void
  (e: 'cancel'): void
}>()

const MIN_SIZE = 16   // px — smaller drags are treated as accidental taps

const mode    = ref<'draw' | 'move' | 'whole'>('draw')
const loaded  = ref(false)
const frameEl = ref<HTMLElement | null>(null)

const start = ref<{ x: number; y: number; cx: number; cy: number } | null>(null)
const end   = ref<{ x: number; y: number; cx: number; cy: number } | null>(null)
const dragging = computed(() => !!start.value)

const box = computed(() => {
  if (!start.value || !end.value) return null
  return {
    x: Math.min(start.value.x, end.value.x),
    y: Math.min(start.value.y, end.value.y),
    w: Math.abs(end.value.x - start.value.x),
    h: Math.abs(end.value.y - start.value.y),
  }
})

// ── Whole photo: rolled so `facing` is centred (maths in shared/utils/wholePhoto.ts) ──
const stripShift   = computed(() => stripShiftPct(props.facing?.yaw ?? 0))
const facingTopPct = computed(() => (0.5 - (props.facing?.pitch ?? 0) / Math.PI) * 100)

function openWhole() {
  loaded.value = false
  mode.value = 'whole'
}

// ── Dragging a box (shared by both surfaces) ──
function local(e: PointerEvent) {
  const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
  const x = Math.min(rect.width, Math.max(0, e.clientX - rect.left))
  const y = Math.min(rect.height, Math.max(0, e.clientY - rect.top))
  return { x, y, cx: rect.left + x, cy: rect.top + y }
}

function onDown(e: PointerEvent) {
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  start.value = local(e)
  end.value   = local(e)
}

function onMove(e: PointerEvent) {
  if (start.value) end.value = local(e)
}

function onUp(e: PointerEvent) {
  if (!start.value) return
  end.value = local(e)
  const s = start.value, t = end.value
  start.value = null
  end.value   = null
  if (Math.abs(t.x - s.x) < MIN_SIZE || Math.abs(t.y - s.y) < MIN_SIZE) return

  // Clockwise from top-left — the backend centres its crop on these
  if (mode.value === 'whole') {
    const rect = (e.currentTarget as HTMLElement).getBoundingClientRect()
    const l = Math.min(s.x, t.x), r = Math.max(s.x, t.x), top = Math.min(s.y, t.y), bot = Math.max(s.y, t.y)
    const corners = [[l, top], [r, top], [r, bot], [l, bot]].map(([x, y]) => frameToYawPitch(x, y, rect.width, rect.height, props.facing?.yaw ?? 0))
    emit('select', corners, 'latlong')
    return
  }
  const left = Math.min(s.cx, t.cx), right = Math.max(s.cx, t.cx)
  const top  = Math.min(s.cy, t.cy), bottom = Math.max(s.cy, t.cy)
  const corners = [[left, top], [right, top], [right, bottom], [left, bottom]].map(([x, y]) => props.toSpherical(x, y))
  if (corners.some(c => !c)) return
  emit('select', corners as Point[], 'view')
}

function cancelDrag() {
  start.value = null
  end.value   = null
}

watch(mode, cancelDrag)

function onKey(e: KeyboardEvent) {
  if (e.key !== 'Escape') return
  if (mode.value === 'whole' || mode.value === 'move') mode.value = 'draw'
  else emit('cancel')
}

// The editor's chrome hides while this is open (styles below)
onMounted(() => {
  window.addEventListener('keydown', onKey)
  document.body.classList.add('viewora-area-focus')
})
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  document.body.classList.remove('viewora-area-focus')
})
</script>

<style>
/* Focus mode: everything but the photo and this overlay is hidden.
   visibility (not opacity): it reaches through display:contents wrappers
   such as the dock's, which opacity cannot. */
body.viewora-area-focus .editor-root > :not(main):not(.area-overlay),
body.viewora-area-focus .editor-root main .phone-toggle,
body.viewora-area-focus .editor-root main .phone-warn,
body.viewora-area-focus .editor-root .psv-marker,
body.viewora-area-focus .mode-switch {
  visibility: hidden !important;
  pointer-events: none !important;
}
</style>

<style scoped>
.area-overlay {
  position: fixed;
  inset: 0;
  z-index: 1000;   /* above the page tabs and the dock */
  pointer-events: none;   /* only the active surface and the guide take input */
  animation: area-in 0.2s ease;
}
@keyframes area-in { from { opacity: 0; } to { opacity: 1; } }

.area-overlay__surface {
  position: absolute;
  inset: 0;
  cursor: crosshair;
  touch-action: none;
  pointer-events: auto;
  background: rgba(0, 0, 0, 0.06);
}

.area-overlay__box {
  position: absolute;
  border: 2px solid #ff3b5c;
  border-radius: 4px;
  background: rgba(255, 59, 92, 0.12);
  box-shadow: 0 0 0 9999px rgba(0, 0, 0, 0.3);
  pointer-events: none;
}

/* ── Whole photo ── */
.area-whole {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  padding: 24px 24px 180px;
  pointer-events: auto;
  background: rgba(6, 8, 14, 0.82);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.area-whole__frame {
  position: relative;
  width: min(94vw, calc((100vh - 220px) * 2));
  aspect-ratio: 2 / 1;
  overflow: hidden;
  border-radius: 14px;
  cursor: crosshair;
  touch-action: none;
  background: #0b0d14;
  box-shadow: 0 24px 80px rgba(0, 0, 0, 0.55), 0 0 0 1px rgba(255, 255, 255, 0.12);
  animation: area-whole-in 0.25s ease;
}
@keyframes area-whole-in { from { transform: scale(0.96); opacity: 0; } to { transform: scale(1); opacity: 1; } }
.area-whole__strip {
  position: absolute;
  inset: 0;
  width: 300%;
  display: flex;
  pointer-events: none;
}
.area-whole__strip img {
  width: calc(100% / 3);
  height: 100%;
  object-fit: fill;
  user-select: none;
}
.area-whole__loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  gap: 8px;
  color: rgba(255, 255, 255, 0.7);
  font-size: 13px;
}
.area-whole__facing {
  position: absolute;
  left: 50%;
  display: flex;
  align-items: center;
  gap: 6px;
  transform: translate(-6px, -50%);
  pointer-events: none;
}
.area-whole__facing-dot {
  width: 12px;
  height: 12px;
  border-radius: 999px;
  background: #3b82f6;
  box-shadow: 0 0 0 3px rgba(255, 255, 255, 0.85), 0 0 12px rgba(59, 130, 246, 0.8);
}
.area-whole__facing-label {
  padding: 2px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  color: #fff;
  background: rgba(0, 0, 0, 0.6);
}

/* ── Guide ── */
.area-guide {
  position: absolute;
  top: 24px;
  left: 50%;
  transform: translateX(-50%);
  width: max-content;
  max-width: calc(100vw - 32px);
  padding: 14px 18px;
  border-radius: 18px;
  text-align: center;
  color: #fff;
  pointer-events: auto;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.02) 100%),
    rgba(12, 14, 22, 0.72);
  backdrop-filter: blur(24px) saturate(1.1);
  -webkit-backdrop-filter: blur(24px) saturate(1.1);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 12px 40px rgba(0, 0, 0, 0.35);
}
.area-guide--low { top: auto; bottom: 28px; }
.area-guide__title { font-size: 15px; font-weight: 800; letter-spacing: -0.01em; }
.area-guide__sub { margin-top: 4px; font-size: 12px; color: rgba(255, 255, 255, 0.65); max-width: 560px; margin-inline: auto; }
.area-guide__actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; margin-top: 12px; }

.area-btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 999px;
  font-size: 12.5px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.9);
  background: rgba(255, 255, 255, 0.1);
  border: 1px solid rgba(255, 255, 255, 0.12);
  transition: background 0.15s;
}
.area-btn:hover { background: rgba(255, 255, 255, 0.18); }
.area-btn--accent { background: #3b82f6; border-color: transparent; color: #fff; }
.area-btn--accent:hover { background: #2563eb; }
.area-btn--ghost { background: transparent; color: rgba(255, 255, 255, 0.6); }
.area-btn kbd { font: inherit; font-size: 10.5px; opacity: 0.6; margin-left: 2px; }

.area-spinner {
  width: 16px;
  height: 16px;
  border-radius: 999px;
  border: 2px solid rgba(255, 255, 255, 0.25);
  border-top-color: #fff;
  animation: area-spin 0.8s linear infinite;
}
@keyframes area-spin { to { transform: rotate(360deg); } }

@media (max-width: 640px) {
  .area-guide { top: 12px; padding: 12px 14px; }
  .area-guide__title { font-size: 14px; }
  .area-whole { padding: 12px 12px 200px; }
}
</style>
