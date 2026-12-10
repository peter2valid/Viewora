<template>
  <div class="ls" role="dialog" aria-modal="true" aria-labelledby="ls-title" tabindex="-1" ref="root" @keydown="onKey" @keyup="onKeyUp">
    <header class="ls-head">
      <div class="ls-head__text">
        <h2 id="ls-title">Light</h2>
        <p>Brighten dark corners or tone down glare. It changes the whole 360° photo.</p>
      </div>
      <p v-if="editsLeftLabel" class="ls-head__meta">{{ editsLeftLabel }}</p>
      <button type="button" class="ls-icon" aria-label="Close light" @click="requestClose">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"/></svg>
      </button>
    </header>

    <div class="ls-view">
      <div ref="strip" class="ls-stage" tabindex="0" aria-label="The whole 360° photo, flattened. Scroll sideways to see all of it.">
        <img
          v-if="shownUrl"
          ref="photo"
          :src="shownUrl"
          class="ls-photo"
          :alt="comparing || !light.previewUrl.value ? 'The photo as it is now' : 'The photo with your light settings'"
          draggable="false"
          @load="onImageLoad"
        >
      </div>
      <div v-if="!session" class="ls-status" role="status"><span class="ls-spinner" aria-hidden="true" /><strong>Opening the photo…</strong></div>
      <div v-else-if="!imageReady" class="ls-status">Loading the photo…</div>
      <div v-else-if="light.slow.value" class="ls-status" role="status">
        <span class="ls-spinner" aria-hidden="true" />
        <span>
          <strong>Starting the light engine…</strong>
          <small>The first change after a quiet spell takes up to a minute. After that each change shows in a few seconds.</small>
        </span>
      </div>
      <div v-if="light.stage.value === 'saving'" class="ls-status" role="status">
        <span class="ls-spinner" aria-hidden="true" /><strong>Saving into the 360° photo…</strong>
      </div>
      <p class="ls-badge" :class="{ 'ls-badge--busy': light.previewing.value && !light.slow.value }" aria-live="polite">
        {{ badge }}
      </p>
    </div>

    <p v-if="light.error.value" class="ls-error" role="alert">{{ light.error.value }}</p>

    <footer class="ls-bar">
      <div class="ls-sliders">
        <label v-for="s in sliders" :key="s.key" class="ls-slider">
          <span class="ls-slider__top">
            <span class="ls-slider__name">{{ s.label }}</span>
            <output class="ls-slider__value">{{ s.show(light.params.value[s.key]) }}</output>
          </span>
          <input
            type="range"
            :min="RANGES[s.key].min"
            :max="RANGES[s.key].max"
            :step="RANGES[s.key].step"
            :value="light.params.value[s.key]"
            :disabled="busy"
            :aria-label="s.label"
            :aria-valuetext="s.show(light.params.value[s.key])"
            @input="light.set({ [s.key]: Number(($event.target as HTMLInputElement).value) })"
          >
          <small class="ls-slider__hint">{{ s.hint }}</small>
        </label>
      </div>

      <div class="ls-actions">
        <div class="ls-group">
          <button type="button" class="ls-tool ls-tool--text" :disabled="busy" @click="light.auto()" title="Let Viewora balance the light">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>
            <span>Auto</span>
          </button>
          <button
            type="button"
            class="ls-tool"
            :disabled="!light.previewUrl.value || busy"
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
          <button type="button" class="ls-tool ls-tool--text" :disabled="!light.changed.value || busy" @click="light.reset()">
            <span>Reset</span>
          </button>
        </div>
        <button type="button" class="ls-primary" :disabled="!canSave" @click="emit('save')">
          {{ light.previewing.value ? 'Updating preview…' : 'Save to photo' }}
        </button>
      </div>
    </footer>

    <div v-if="confirmClose" class="ls-confirm" role="alertdialog" aria-labelledby="ls-confirm-title">
      <div class="ls-confirm__box">
        <h3 id="ls-confirm-title">Leave without saving?</h3>
        <p>Your light settings won't be added to the photo.</p>
        <div class="ls-confirm__actions">
          <button type="button" class="ls-tool" @click="confirmClose = false">Keep editing</button>
          <button type="button" class="ls-danger" @click="emit('close')">Discard</button>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref, watch } from 'vue'
import { RANGES, type LightApi, type LightParams, type LightSession } from '~/features/editor/composables/useLight'

const props = defineProps<{ light: LightApi; session: LightSession | null; editsLeft: number | null }>()
const emit = defineEmits<{ (e: 'close'): void; (e: 'save'): void }>()

const root = ref<HTMLElement | null>(null)
const strip = ref<HTMLElement | null>(null)
const photo = ref<HTMLImageElement | null>(null)
const imageReady = ref(false)
const comparing = ref(false)
const confirmClose = ref(false)

const signed = (v: number) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(Math.round(v * 100))}`
const sliders: Array<{ key: keyof LightParams; label: string; hint: string; show: (v: number) => string }> = [
  { key: 'exposure',   label: 'Brightness', hint: 'The whole photo',                     show: signed },
  { key: 'shadows',    label: 'Shadows',    hint: 'Lifts dark corners only',             show: v => String(Math.round(v * 100)) },
  { key: 'highlights', label: 'Highlights', hint: 'Tones down glare, doors and windows', show: v => String(Math.round(v * 100)) },
]

const busy = computed(() => props.light.stage.value !== 'adjusting')
const shownUrl = computed(() => (comparing.value || !props.light.previewUrl.value) ? props.session?.sourceUrl : props.light.previewUrl.value)
const canSave = computed(() =>
  props.light.changed.value && props.light.upToDate.value && !props.light.previewing.value && !busy.value)

const badge = computed(() => {
  if (comparing.value) return 'Original'
  if (props.light.previewing.value) return 'Updating…'
  return props.light.previewUrl.value ? 'With your settings' : 'Original'
})

const editsLeftLabel = computed(() => {
  const n = props.editsLeft
  if (n === null || n === Infinity) return ''
  return n === 1 ? '1 photo edit left this month' : `${n} photo edits left this month`
})

function onImageLoad() {
  if (!imageReady.value && strip.value) {
    // Start in the middle of the panorama, where the camera was facing
    const el = strip.value
    el.scrollLeft = Math.max(0, (el.scrollWidth - el.clientWidth) / 2)
  }
  imageReady.value = true
}

function requestClose() {
  if (props.light.stage.value === 'saving') return
  if (props.light.changed.value) confirmClose.value = true
  else emit('close')
}

function onKey(e: KeyboardEvent) {
  if (e.key === 'Escape') { e.preventDefault(); confirmClose.value ? (confirmClose.value = false) : requestClose(); return }
  const t = e.target as HTMLElement
  if (t.tagName === 'INPUT') return
  if (e.key === 'c' || e.key === 'C') { if (props.light.previewUrl.value) comparing.value = true }
}
function onKeyUp(e: KeyboardEvent) {
  if (e.key === 'c' || e.key === 'C') comparing.value = false
}

// A cached photo can finish loading before the page is listening for it
function checkLoaded() {
  if (!imageReady.value && photo.value?.complete && photo.value.naturalWidth) onImageLoad()
}
watch(photo, () => nextTick(checkLoaded))

onMounted(async () => {
  await nextTick()
  checkLoaded()
  root.value?.focus()
})
</script>

<style scoped>
.ls {
  position: fixed; inset: 0; z-index: 60;
  display: grid; grid-template-rows: auto 1fr auto auto;
  background: #111113; color: #f4f4f5;
  font-family: var(--font-sans);
  outline: none;
}
.ls-head {
  display: flex; align-items: center; gap: 16px;
  padding: 12px 16px; border-bottom: 1px solid #2a2a2e;
}
.ls-head__text { flex: 1; min-width: 0; }
.ls-head h2 { margin: 0; font-size: 15px; font-weight: 650; }
.ls-head p { margin: 2px 0 0; color: #a1a1aa; font-size: 13px; }
.ls-head__meta { margin: 0; color: #a1a1aa; font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }

/* The 360° photo, flattened: as tall as the space allows, scroll sideways for the rest */
.ls-view { position: relative; min-height: 0; background: #0b0b0c; }
.ls-stage {
  position: absolute; inset: 0;
  display: flex; justify-content: safe center;
  overflow-x: auto; overflow-y: hidden;
  scrollbar-color: #3f3f46 transparent;
}
.ls-stage:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.ls-photo { display: block; height: 100%; width: auto; max-width: none; user-select: none; -webkit-user-drag: none; }

.ls-status {
  position: absolute; left: 50%; top: 50%; transform: translate(-50%, -50%);
  display: flex; align-items: center; gap: 12px;
  width: max-content; max-width: min(420px, calc(100% - 32px));
  padding: 14px 18px; border-radius: 12px;
  background: rgba(17, 17, 19, 0.92); color: #fff; font-size: 14px;
}
.ls-status small { display: block; margin-top: 4px; color: #a1a1aa; font-size: 12px; line-height: 1.45; }
.ls-spinner {
  flex: none; width: 18px; height: 18px; border-radius: 50%;
  border: 2px solid rgba(255, 255, 255, 0.25); border-top-color: #fff;
  animation: ls-spin 0.8s linear infinite;
}
@keyframes ls-spin { to { transform: rotate(360deg); } }
.ls-badge {
  position: absolute; left: 16px; top: 16px; margin: 0; pointer-events: none;
  padding: 4px 10px; border-radius: 999px; background: rgba(0, 0, 0, 0.72); font-size: 12px; font-weight: 600;
}
.ls-badge--busy { color: #d4d4d8; }

.ls-error {
  margin: 0; padding: 10px 16px;
  background: rgba(248, 113, 113, 0.12); color: #fca5a5; font-size: 13px;
  border-top: 1px solid rgba(248, 113, 113, 0.25);
}

.ls-bar {
  display: flex; flex-wrap: wrap; align-items: flex-end; gap: 12px 24px;
  padding: 12px 16px calc(12px + env(safe-area-inset-bottom));
  border-top: 1px solid #2a2a2e;
}
.ls-sliders { display: flex; flex-wrap: wrap; gap: 8px 24px; flex: 1 1 520px; }
.ls-slider { display: grid; gap: 2px; flex: 1 1 150px; min-width: 150px; }
.ls-slider__top { display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; }
.ls-slider__name { font-weight: 600; }
.ls-slider__value { color: #d4d4d8; font-variant-numeric: tabular-nums; }
.ls-slider input { width: 100%; min-height: 32px; accent-color: #f4f4f5; }
.ls-slider__hint { color: #8b8b94; font-size: 12px; }

.ls-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 16px; margin-left: auto; }
.ls-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }

.ls-tool, .ls-icon, .ls-primary, .ls-danger {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  min-height: 44px; padding: 0 12px; border-radius: 10px;
  font: inherit; font-size: 13px; font-weight: 550; cursor: pointer;
  transition: background 120ms ease, border-color 120ms ease, transform 80ms ease;
}
.ls-tool { min-width: 44px; border: 1px solid #34343a; background: #1c1c20; color: #e4e4e7; }
.ls-tool:hover:not(:disabled) { background: #26262b; }
.ls-icon { width: 44px; padding: 0; border: 1px solid #34343a; background: transparent; color: #e4e4e7; }
.ls-primary { padding: 0 18px; border: 0; background: #f4f4f5; color: #111113; font-weight: 650; min-width: 160px; }
.ls-primary:hover:not(:disabled) { background: #fff; }
.ls-danger { border: 0; background: #dc2626; color: #fff; }
.ls-tool:active:not(:disabled), .ls-primary:active:not(:disabled), .ls-danger:active { transform: scale(0.97); }
.ls-tool:disabled, .ls-primary:disabled { opacity: 0.4; cursor: not-allowed; }
.ls-tool:focus-visible, .ls-icon:focus-visible, .ls-primary:focus-visible, .ls-danger:focus-visible, .ls-slider input:focus-visible {
  outline: 2px solid #fff; outline-offset: 2px;
}

.ls-confirm {
  position: absolute; inset: 0; z-index: 2;
  display: grid; place-items: center; padding: 16px;
  background: rgba(0, 0, 0, 0.6);
}
.ls-confirm__box { width: min(360px, 100%); padding: 20px; border-radius: 14px; background: #1c1c20; border: 1px solid #34343a; }
.ls-confirm__box h3 { margin: 0 0 6px; font-size: 16px; }
.ls-confirm__box p { margin: 0 0 16px; color: #a1a1aa; font-size: 14px; line-height: 1.5; }
.ls-confirm__actions { display: flex; justify-content: flex-end; gap: 8px; }

@media (max-width: 720px) {
  .ls-head__meta { display: none; }
  .ls-head p { font-size: 12px; }
  .ls-bar { padding-inline: 12px; gap: 10px; }
  .ls-sliders { flex-basis: 100%; gap: 6px; }
  .ls-slider { flex-basis: 100%; }
  .ls-slider__hint { display: none; }
  .ls-slider input { min-height: 40px; }
  .ls-actions { width: 100%; margin-left: 0; }
  .ls-tool:not(.ls-tool--text) span { display: none; }
  .ls-tool { min-width: 48px; min-height: 48px; }
  .ls-primary { flex: 1; min-height: 48px; }
}
@media (prefers-reduced-motion: reduce) {
  .ls-tool, .ls-icon, .ls-primary, .ls-danger { transition: none; }
  .ls-spinner { animation-duration: 2.4s; }
}
</style>
