<template>
  <div class="bs" role="dialog" aria-modal="true" aria-labelledby="bs-title" tabindex="-1" ref="root" @keydown="onKey">
    <header class="bs-head">
      <div class="bs-head__text">
        <h2 id="bs-title">Blur faces</h2>
        <p>Faces Viewora finds are ticked. Untick any to keep sharp, or add an area it missed, like a number plate.</p>
      </div>
      <button type="button" class="bs-icon" aria-label="Close blur faces" @click="requestClose">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>

    <div class="bs-view">
      <div ref="strip" class="bs-stage" :class="{ 'bs-stage--draw': drawing }" tabindex="0" aria-label="The whole 360° photo, flattened. Scroll sideways to see all of it.">
        <div
          v-if="session"
          ref="canvas"
          class="bs-canvas"
          @pointerdown="onDown"
          @pointermove="onMove"
          @pointerup="onUp"
          @pointercancel="draft = null"
        >
          <img ref="photo" :src="session.sourceUrl" class="bs-photo" alt="The photo as it is now" draggable="false" @load="onImageLoad">
          <template v-if="imageReady">
            <template v-for="(it, i) in blur.items.value" :key="it.id">
              <span v-if="it.on" class="bs-blur" :style="blurStyle(it)" aria-hidden="true" />
              <button
                type="button"
                class="bs-mark"
                :class="{ 'bs-mark--off': !it.on, 'bs-mark--focus': focused === it.id }"
                :style="markStyle(it)"
                :aria-label="`${itemName(it, i)}: ${it.on ? 'will be blurred' : 'stays sharp'}`"
                :aria-pressed="it.on"
                :disabled="busy || drawing"
                @click="toggle(it.id)"
              />
            </template>
            <span v-if="draft" class="bs-draft" :style="draftStyle" aria-hidden="true" />
          </template>
        </div>
      </div>

      <div v-if="!session" class="bs-status" role="status"><span class="bs-spinner" aria-hidden="true" /><strong>Opening the photo…</strong></div>
      <div v-else-if="!imageReady" class="bs-status">Loading the photo…</div>
      <div v-else-if="blur.stage.value === 'finding'" class="bs-status bs-status--low" role="status">
        <span class="bs-spinner" aria-hidden="true" />
        <span>
          <strong>Looking for faces…</strong>
          <small v-if="blur.slow.value">Starting the engine and checking every part of the photo. This can take up to a minute. You can add areas meanwhile.</small>
        </span>
      </div>
      <div v-if="blur.stage.value === 'saving'" class="bs-status" role="status">
        <span class="bs-spinner" aria-hidden="true" /><strong>Saving into the 360° photo…</strong>
      </div>
      <p v-if="drawing" class="bs-badge" aria-live="polite">Drag a box around what to blur</p>
    </div>

    <p v-if="blur.error.value" class="bs-error" role="alert">{{ blur.error.value }}</p>
    <div v-else-if="blur.findError.value" class="bs-error bs-error--row" role="alert">
      <span>{{ blur.findError.value }} You can still add areas by hand.</span>
      <button type="button" class="bs-tool bs-tool--text" @click="blur.findFaces()">Look again</button>
    </div>

    <footer class="bs-bar">
      <div class="bs-list" aria-label="Areas to blur">
        <p v-if="blur.found.value && !blur.faceCount.value && !blur.items.value.length" class="bs-empty">
          No faces found. If someone is in the photo, choose <strong>Add an area</strong> and drag a box around them.
        </p>
        <p v-else-if="!blur.items.value.length" class="bs-empty">Faces appear here once found.</p>
        <button
          v-for="(it, i) in blur.items.value"
          :key="it.id"
          type="button"
          class="bs-chip"
          :class="{ 'bs-chip--off': !it.on }"
          :aria-pressed="it.on"
          :disabled="busy"
          @click="toggle(it.id)"
          @focus="show(it.id)"
        >
          <span class="bs-chip__thumb" :style="thumbStyle(it)" aria-hidden="true" />
          <span class="bs-chip__tick" aria-hidden="true">
            <svg v-if="it.on" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 5 5 9-10"/></svg>
          </span>
          <span class="bs-chip__name">{{ itemName(it, i) }}</span>
        </button>
      </div>

      <div class="bs-actions">
        <button type="button" class="bs-tool bs-tool--text" :aria-pressed="drawing" :class="{ 'bs-tool--on': drawing }" :disabled="busy" @click="drawing = !drawing" title="Add an area (A)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="4" width="16" height="16" rx="2" stroke-dasharray="3 3"/><path d="M12 9v6M9 12h6"/></svg>
          <span>{{ drawing ? 'Done adding' : 'Add an area' }}</span>
        </button>
        <button type="button" class="bs-primary" :disabled="!canSave" @click="emit('save')">{{ saveLabel }}</button>
      </div>
    </footer>

    <div v-if="confirmClose" class="bs-confirm" role="alertdialog" aria-labelledby="bs-confirm-title">
      <div class="bs-confirm__box">
        <h3 id="bs-confirm-title">Leave without blurring?</h3>
        <p>{{ blur.chosen.value.length === 1 ? 'The ticked area stays' : `The ${blur.chosen.value.length} ticked areas stay` }} sharp in the tour.</p>
        <div class="bs-confirm__actions">
          <button type="button" class="bs-tool" @click="confirmClose = false">Keep editing</button>
          <button type="button" class="bs-danger" @click="emit('close')">Leave</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { blurEllipse, type BlurApi, type BlurArea, type BlurItem, type BlurSession } from '~/features/editor/composables/useBlur'

const props = defineProps<{ blur: BlurApi; session: BlurSession | null }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'save'): void }>()

const root = ref<HTMLElement | null>(null)
const strip = ref<HTMLElement | null>(null)
const canvas = ref<HTMLElement | null>(null)
const photo = ref<HTMLImageElement | null>(null)
const imageReady = ref(false)
const shownWidth = ref(0)       // the photo's width on screen, for blur strength
const drawing = ref(false)
const confirmClose = ref(false)
const focused = ref<string | null>(null)
const draft = ref<{ x0: number; y0: number; x1: number; y1: number } | null>(null)

const busy = computed(() => props.blur.stage.value === 'saving' || props.blur.stage.value === 'opening')
const canSave = computed(() => !busy.value && props.blur.chosen.value.length > 0)
const saveLabel = computed(() => {
  const n = props.blur.chosen.value.length
  if (!n) return props.blur.stage.value === 'finding' ? 'Looking for faces…' : 'Nothing ticked'
  return n === 1 ? 'Blur 1 area and save' : `Blur ${n} areas and save`
})

const itemName = (it: BlurItem, i: number) => {
  const sameKind = props.blur.items.value.slice(0, i + 1).filter(x => x.kind === it.kind).length
  return it.kind === 'face' ? `Face ${sameKind}` : `Area ${sameKind}`
}
const pct = (v: number) => `${(v * 100).toFixed(4)}%`

function blurStyle(it: BlurItem) {
  const e = blurEllipse(it.area)
  // Strong enough that a face can't be recognised, scaled to its size on screen
  const r = Math.max(2, e.width * shownWidth.value / 7)
  return { left: pct(e.left), top: pct(e.top), width: pct(e.width), height: pct(e.height), '--r': `${r.toFixed(1)}px` }
}
function markStyle(it: BlurItem) {
  const e = blurEllipse(it.area)
  return { left: pct(e.left), top: pct(e.top), width: pct(e.width), height: pct(e.height) }
}
const draftStyle = computed(() => {
  const d = draft.value!
  return { left: pct(Math.min(d.x0, d.x1)), top: pct(Math.min(d.y0, d.y1)), width: pct(Math.abs(d.x1 - d.x0)), height: pct(Math.abs(d.y1 - d.y0)) }
})

/** A square close-up of the area, cut from the photo. */
function thumbStyle(it: BlurItem) {
  const s = props.session
  if (!s) return {}
  const a = it.area
  const side = 2 * Math.max(a.w * s.width, a.h * s.height)
  const cw = Math.min(1, side / s.width), ch = Math.min(1, side / s.height)
  const u0 = Math.min(Math.max(a.u + a.w / 2 - cw / 2, 0), 1 - cw)
  const v0 = Math.min(Math.max(a.v + a.h / 2 - ch / 2, 0), 1 - ch)
  return {
    backgroundImage: `url("${s.sourceUrl}")`,
    backgroundSize: `${100 / cw}% ${100 / ch}%`,
    backgroundPosition: `${cw < 1 ? (u0 / (1 - cw)) * 100 : 0}% ${ch < 1 ? (v0 / (1 - ch)) * 100 : 0}%`,
  }
}

function toggle(id: string) {
  props.blur.toggle(id)
  show(id)
}

/** Bring an area into view on the photo. */
function show(id: string) {
  focused.value = id
  const it = props.blur.items.value.find(i => i.id === id)
  const el = strip.value
  if (!it || !el || !shownWidth.value) return
  const x = (it.area.u + it.area.w / 2) * shownWidth.value
  if (x < el.scrollLeft + 40 || x > el.scrollLeft + el.clientWidth - 40) {
    el.scrollTo({ left: x - el.clientWidth / 2, behavior: reducedMotion() ? 'auto' : 'smooth' })
  }
}
const reducedMotion = () => typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches

// ── Drawing an area ──────────────────────────────────────────────────────────
function at(e: PointerEvent) {
  const r = photo.value!.getBoundingClientRect()
  return { x: Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), y: Math.min(1, Math.max(0, (e.clientY - r.top) / r.height)) }
}
function onDown(e: PointerEvent) {
  if (!drawing.value || busy.value || !photo.value) return
  e.preventDefault()
  ;(e.currentTarget as HTMLElement).setPointerCapture(e.pointerId)
  const p = at(e)
  draft.value = { x0: p.x, y0: p.y, x1: p.x, y1: p.y }
}
function onMove(e: PointerEvent) {
  if (!draft.value) return
  const p = at(e)
  draft.value = { ...draft.value, x1: p.x, y1: p.y }
}
function onUp() {
  const d = draft.value
  draft.value = null
  if (!d || !photo.value) return
  const r = photo.value.getBoundingClientRect()
  const w = Math.abs(d.x1 - d.x0), h = Math.abs(d.y1 - d.y0)
  if (w * r.width < 8 || h * r.height < 8) return   // a tap, not a box
  // The blur is an ellipse around the area (blurEllipse): choose the area so
  // that ellipse just covers the whole box drawn, corners included
  const k = Math.SQRT2
  const aw = Math.min(0.5, (w * k) / 1.35), ah = Math.min(0.5, (h * k) / 1.5)
  const cx = (d.x0 + d.x1) / 2, cy = (d.y0 + d.y1) / 2 + 0.06 * ah
  const area: BlurArea = {
    u: Math.min(Math.max(cx - aw / 2, 0), 1), v: Math.min(Math.max(cy - ah / 2, 0), 1), w: aw, h: ah,
  }
  if (props.blur.add(area)) focused.value = props.blur.items.value[props.blur.items.value.length - 1].id
}

// ── Photo ────────────────────────────────────────────────────────────────────
let ro: ResizeObserver | null = null
function onImageLoad() {
  if (!imageReady.value && strip.value) {
    const el = strip.value
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
  }
  imageReady.value = true
  shownWidth.value = photo.value?.clientWidth ?? 0
}
function checkLoaded() {
  if (!imageReady.value && photo.value?.complete && photo.value.naturalWidth) onImageLoad()
}
watch(photo, (el) => {
  nextTick(checkLoaded)
  ro?.disconnect()
  if (el && typeof ResizeObserver !== 'undefined') {
    ro = new ResizeObserver(() => { shownWidth.value = el.clientWidth })
    ro.observe(el)
  }
})

function requestClose() {
  if (props.blur.stage.value === 'saving') return
  if (props.blur.chosen.value.length) confirmClose.value = true
  else emit('close')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') {
    e.preventDefault()
    if (confirmClose.value) confirmClose.value = false
    else if (draft.value) draft.value = null
    else if (drawing.value) drawing.value = false
    else requestClose()
    return
  }
  if ((e.target as HTMLElement).tagName === 'INPUT') return
  if ((e.key === 'a' || e.key === 'A') && !busy.value) drawing.value = !drawing.value
}

onMounted(async () => {
  await nextTick()
  checkLoaded()
  root.value?.focus()
})
onBeforeUnmount(() => ro?.disconnect())
</script>

<style scoped>
.bs {
  position: fixed; inset: 0; z-index: 60;
  display: grid; grid-template-rows: auto 1fr auto auto; grid-template-columns: minmax(0, 1fr);
  background: #111113; color: #f4f4f5;
  font-family: var(--font-sans);
  outline: none;
}
.bs-head { display: flex; align-items: center; gap: 16px; padding: 12px 16px; border-bottom: 1px solid #2a2a2e; }
.bs-head__text { flex: 1; min-width: 0; }
.bs-head h2 { margin: 0; font-size: 15px; font-weight: 650; }
.bs-head p { margin: 2px 0 0; color: #a1a1aa; font-size: 13px; }

.bs-view { position: relative; min-height: 0; background: #0b0b0c; }
.bs-stage {
  position: absolute; inset: 0;
  display: flex; justify-content: safe center;
  overflow-x: auto; overflow-y: hidden;
  scrollbar-color: #3f3f46 transparent;
}
.bs-stage:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.bs-stage--draw .bs-canvas { cursor: crosshair; touch-action: none; }
.bs-canvas { position: relative; height: 100%; flex: none; overflow: hidden; }
.bs-photo { display: block; height: 100%; width: auto; max-width: none; user-select: none; -webkit-user-drag: none; }

/* The blur as it will be saved: a soft-edged ellipse */
.bs-blur {
  position: absolute; border-radius: 50%; pointer-events: none;
  backdrop-filter: blur(var(--r)); -webkit-backdrop-filter: blur(var(--r));
  -webkit-mask-image: radial-gradient(closest-side, #000 80%, transparent 100%);
          mask-image: radial-gradient(closest-side, #000 80%, transparent 100%);
}
/* Outline you can tap (at least 24 px so a distant face is still findable) */
.bs-mark {
  position: absolute; min-width: 24px; min-height: 24px; translate: 0 0;
  padding: 0; border: 2px solid #fff; border-radius: 50%; background: transparent; cursor: pointer;
  box-shadow: 0 0 0 1px rgba(0, 0, 0, 0.6);
  transition: border-color 120ms ease;
}
.bs-mark--off { border-style: dashed; border-color: rgba(255, 255, 255, 0.55); }
.bs-mark--focus { border-color: #facc15; }
.bs-mark:focus-visible { outline: 2px solid #facc15; outline-offset: 2px; }
.bs-stage--draw .bs-mark { pointer-events: none; }
.bs-draft { position: absolute; border: 2px dashed #facc15; background: rgba(250, 204, 21, 0.12); pointer-events: none; }

.bs-status {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  display: flex; align-items: center; gap: 12px;
  width: max-content; max-width: min(420px, calc(100% - 32px));
  padding: 14px 18px; border-radius: 12px;
  background: rgba(17, 17, 19, 0.92); color: #fff; font-size: 14px;
}
.bs-status--low { top: auto; bottom: 16px; transform: translateX(-50%); }
.bs-status small { display: block; margin-top: 4px; color: #a1a1aa; font-size: 12px; line-height: 1.45; }
.bs-spinner {
  flex: none; width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.25); border-top-color: #fff;
  animation: bs-spin 0.8s linear infinite;
}
@keyframes bs-spin { to { transform: rotate(360deg); } }
.bs-badge {
  position: absolute; left: 16px; top: 16px; margin: 0; pointer-events: none;
  padding: 4px 10px; border-radius: 999px; background: rgba(0, 0, 0, 0.72); font-size: 12px; font-weight: 600;
}

.bs-error {
  margin: 0; padding: 10px 16px;
  background: rgba(248, 113, 113, 0.12); color: #fca5a5; font-size: 13px;
  border-top: 1px solid rgba(248, 113, 113, 0.25);
}
.bs-error--row { display: flex; align-items: center; justify-content: space-between; gap: 12px; }

.bs-bar {
  display: flex; flex-wrap: wrap; align-items: center; gap: 12px 24px;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid #2a2a2e;
}
.bs-list { display: flex; gap: 8px; flex: 1 1 420px; min-width: 0; overflow-x: auto; padding: 2px; scrollbar-color: #3f3f46 transparent; }
.bs-empty { margin: 0; color: #a1a1aa; font-size: 13px; line-height: 1.5; align-self: center; }
.bs-empty strong { color: #f4f4f5; }
.bs-chip {
  position: relative; flex: none;
  display: grid; justify-items: center; gap: 4px;
  width: 64px; padding: 4px; border-radius: 10px;
  border: 1px solid #34343a; background: #1c1c20; color: #e4e4e7;
  font: inherit; font-size: 11px; cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.bs-chip:hover:not(:disabled) { background: #26262b; }
.bs-chip:active:not(:disabled) { transform: scale(0.97); }
.bs-chip:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.bs-chip--off .bs-chip__thumb { opacity: 0.45; }
.bs-chip__thumb { width: 54px; height: 54px; border-radius: 6px; background-color: #26262b; background-repeat: no-repeat; }
.bs-chip__tick {
  position: absolute; top: 2px; right: 2px;
  display: grid; place-items: center; width: 18px; height: 18px; border-radius: 50%;
  background: #f4f4f5; color: #111113; border: 1px solid #111113;
}
.bs-chip--off .bs-chip__tick { background: #111113; border-color: #71717a; }
.bs-chip__name { white-space: nowrap; font-variant-numeric: tabular-nums; }

.bs-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; margin-left: auto; }
.bs-tool, .bs-icon, .bs-primary, .bs-danger {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 0 12px; border-radius: 10px;
  font: inherit; font-size: 13px; font-weight: 550; cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.bs-tool { min-width: 44px; border: 1px solid #34343a; background: #1c1c20; color: #e4e4e7; }
.bs-tool:hover:not(:disabled) { background: #26262b; }
.bs-tool--on { border-color: #facc15; color: #fff; }
.bs-icon { width: 44px; padding: 0; border: 1px solid #34343a; background: transparent; color: #e4e4e7; }
.bs-primary { padding: 0 18px; border: 0; background: #f4f4f5; color: #111113; font-weight: 650; min-width: 180px; }
.bs-primary:hover:not(:disabled) { background: #fff; }
.bs-danger { border: 0; background: #dc2626; color: #fff; }
.bs-tool:active:not(:disabled), .bs-primary:active:not(:disabled), .bs-danger:active { transform: scale(0.97); }
.bs-tool:disabled, .bs-primary:disabled, .bs-chip:disabled { opacity: 0.4; cursor: not-allowed; }
.bs-tool:focus-visible, .bs-icon:focus-visible, .bs-primary:focus-visible, .bs-danger:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }

.bs-confirm { position: absolute; inset: 0; z-index: 2; display: grid; place-items: center; padding: 16px; background: rgba(0, 0, 0, 0.6); }
.bs-confirm__box { width: min(360px, 100%); padding: 20px; border-radius: 14px; background: #1c1c20; border: 1px solid #34343a; }
.bs-confirm__box h3 { margin: 0 0 6px; font-size: 16px; }
.bs-confirm__box p { margin: 0 0 16px; color: #a1a1aa; font-size: 14px; line-height: 1.5; }
.bs-confirm__actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 720px) {
  .bs-head p { font-size: 12px; }
  .bs-bar { padding-inline: 12px; gap: 10px; }
  .bs-list { flex-basis: 100%; }
  .bs-actions { width: 100%; margin-left: 0; }
  .bs-tool { min-height: 48px; }
  .bs-primary { flex: 1; min-height: 48px; min-width: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .bs-tool, .bs-icon, .bs-primary, .bs-danger, .bs-chip, .bs-mark { transition: none; }
  .bs-spinner { animation-duration: 2.4s; }
}
</style>
