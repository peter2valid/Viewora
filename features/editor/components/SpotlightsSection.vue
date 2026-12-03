<template>
  <!-- Object Spotlights of the scene on screen. Made and published by Spotlight
       Studio on your computer; here they can be removed, or added from a file.
       Changes apply at once (not on the panel's Save). -->
  <div class="sp" @dragover.prevent="dragging = true" @dragleave.self="dragging = false" @drop.prevent="onDrop">
    <input ref="fileInput" type="file" accept=".spotlight,application/json" class="sp-hidden" @change="onFile" />

    <div class="sp-head">
      <div>
        <div class="sp-title">Object spotlights</div>
        <div class="sp-sub">Tap an object in the tour and it lights up, with a short note and a voice. Made in Spotlight Studio on your computer.</div>
      </div>
      <button class="sp-btn sp-btn--sm sp-btn--ghost" :disabled="s.loading" aria-label="Refresh" title="Refresh" @click="spotlights.refresh()">
        <span v-if="s.loading" class="sp-spin" />
        <svg v-else width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-3-6.7L21 8"/><path d="M21 3v5h-5"/></svg>
      </button>
    </div>

    <p v-if="!s.enabled" class="sp-hint">Spotlights need one database update before they can be added. Please contact Viewora support.</p>

    <template v-else>
      <div v-if="rows.length" class="sp-list">
        <div v-for="r in rows" :key="r.id" class="sp-row">
          <div class="sp-row__text">
            <div class="sp-row__title">{{ r.data.title }}</div>
            <div class="sp-row__meta">
              <span v-if="r.data.label">{{ r.data.label }}</span>
              <span v-if="r.voice_url">· voice</span>
              <span v-if="r.data.ring">· ring moved</span>
            </div>
            <button v-if="r.data.ring" class="sp-link" :disabled="!!s.busy" @click="spotlights.moveRing(r.scene_id, r.object_key, null)">Put the ring back on it</button>
          </div>
          <button
            class="sp-btn sp-btn--sm sp-btn--ghost"
            :disabled="!!s.busy"
            @click="confirmRemove(r)"
          >
            <span v-if="s.busy === r.id" class="sp-spin" />
            <template v-else>{{ confirming === r.id ? 'Sure?' : 'Delete' }}</template>
          </button>
        </div>
      </div>
      <p v-else class="sp-hint">{{ sceneName ? `None in ${sceneName} yet.` : 'None in this scene yet.' }}</p>
      <p v-if="rows.length" class="sp-hint">Is a ring covered by a hotspot? Drag the red ring in the preview to move it. It saves when you let go.</p>
      <p v-if="s.moveError" class="sp-hint sp-hint--err">{{ s.moveError }}</p>
      <p v-if="otherCount" class="sp-hint">{{ otherCount }} more in other scenes.</p>

      <!-- Highlight look: the outline's colour and glow, for this scene, the
           whole tour, or chosen scenes. The swatch shows it before applying. -->
      <section v-if="s.rows.length" class="sp-look" aria-labelledby="sp-look-title">
        <div class="sp-look__head">
          <div id="sp-look-title" class="sp-title">Highlight look</div>
          <svg class="sp-look__preview" viewBox="0 0 120 64" aria-hidden="true">
            <rect width="120" height="64" rx="6" fill="#3a3f47" />
            <rect x="8" y="8" width="104" height="48" rx="4" fill="#2a2e35" />
            <g fill="none" stroke-linejoin="round">
              <path v-for="(h, i) in previewHalos" :key="i" :d="PREVIEW_D" :stroke="h.color" :stroke-width="h.w" :stroke-opacity="h.o" />
              <path :d="PREVIEW_D" :stroke="look.color" :stroke-width="look.glow === 'strong' ? 2.25 : 2" />
            </g>
          </svg>
        </div>

        <div class="sp-field">
          <span class="sp-label" id="sp-col">Colour</span>
          <div class="sp-swatches" role="radiogroup" aria-labelledby="sp-col">
            <button
              v-for="c in COLOURS" :key="c.value" type="button" role="radio"
              class="sp-swatch" :class="{ 'is-on': look.color.toLowerCase() === c.value }"
              :style="{ background: c.value }" :aria-checked="look.color.toLowerCase() === c.value"
              :aria-label="c.name" :title="c.name" @click="look.color = c.value"
            />
            <label class="sp-swatch sp-swatch--custom" :class="{ 'is-on': isCustom }" title="Any colour">
              <input v-model="look.color" type="color" aria-label="Any colour" />
            </label>
          </div>
        </div>

        <div class="sp-field">
          <span class="sp-label" id="sp-glow">Glow</span>
          <div class="sp-seg" role="radiogroup" aria-labelledby="sp-glow">
            <button
              v-for="g in GLOWS" :key="g.value" type="button" role="radio"
              :class="{ 'is-on': look.glow === g.value }" :aria-checked="look.glow === g.value"
              @click="look.glow = g.value"
            >{{ g.label }}</button>
          </div>
        </div>

        <div class="sp-field">
          <span class="sp-label" id="sp-where">Apply to</span>
          <div class="sp-seg" role="radiogroup" aria-labelledby="sp-where">
            <button
              v-for="w in WHERE" :key="w.value" type="button" role="radio"
              :class="{ 'is-on': where === w.value }" :aria-checked="where === w.value"
              :disabled="w.value === 'scene' && !rows.length"
              @click="where = w.value"
            >{{ w.label }}</button>
          </div>
        </div>
        <div v-if="where === 'pick'" class="sp-picks">
          <label v-for="sc in spotScenes" :key="sc.id" class="sp-pick">
            <input v-model="picked" type="checkbox" :value="sc.id" />
            <span>{{ sc.name }}</span>
            <small>{{ sc.count }}</small>
          </label>
        </div>

        <div class="sp-look__actions">
          <button class="sp-btn sp-btn--primary" :disabled="!!s.busy || !targets.length" @click="applyLook(look)">
            <span v-if="s.busy === 'style'" class="sp-spin" />
            <template v-else>{{ applyLabel }}</template>
          </button>
          <button class="sp-link" :disabled="!!s.busy || !targets.length" @click="applyLook(null)">Reset to default</button>
        </div>
      </section>

      <div class="sp-drop" :class="{ 'sp-drop--on': dragging }">
        <button class="sp-btn sp-btn--sm" :disabled="!!s.busy" @click="fileInput?.click()">
          <span v-if="s.busy === 'upload'" class="sp-spin" />
          <template v-else>Add from file</template>
        </button>
        <span class="sp-hint">or drop a <b>.spotlight</b> file here. Spotlight Studio can also publish straight to this tour.</span>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import type { EditorSpotlight, useEditorSpotlights } from '~/features/editor/composables/useEditorSpotlights'
import { validStyle, type SpotlightGlow, type SpotlightStyle } from '~/shared/spotlight/types'

const props = defineProps<{
  spotlights: ReturnType<typeof useEditorSpotlights>
  activeSceneId: string | null
  sceneName?: string
}>()
const emit = defineEmits<{
  (e: 'error', message: string): void
  (e: 'notice', message: string): void
}>()

const s = props.spotlights.state
const rows = computed(() => props.spotlights.forScene(props.activeSceneId))
const otherCount = computed(() => s.rows.length - rows.value.length)
const fileInput = ref<HTMLInputElement | null>(null)
const dragging = ref(false)
const confirming = ref('')
let confirmTimer: ReturnType<typeof setTimeout> | null = null

const message = (e: any, fallback: string) => e?.data?.statusMessage || e?.message || fallback

// ── Highlight look ──
const DEFAULT_LOOK: SpotlightStyle = { color: '#ffffff', glow: 'none' }
const COLOURS = [
  { name: 'White', value: '#ffffff' },
  { name: 'Amber', value: '#f59e0b' },
  { name: 'Green', value: '#22c55e' },
  { name: 'Sky blue', value: '#38bdf8' },
  { name: 'Red', value: '#ef4444' },
  { name: 'Black', value: '#111111' },
]
const GLOWS: Array<{ value: SpotlightGlow; label: string }> = [
  { value: 'none', label: 'None' }, { value: 'soft', label: 'Soft' }, { value: 'strong', label: 'Strong' },
]
type Where = 'scene' | 'all' | 'pick'
const WHERE: Array<{ value: Where; label: string }> = [
  { value: 'scene', label: 'This scene' }, { value: 'all', label: 'Every scene' }, { value: 'pick', label: 'Choose' },
]
const look = reactive<SpotlightStyle>({ ...DEFAULT_LOOK })
const where = ref<Where>('scene')
const picked = ref<string[]>([])
const isCustom = computed(() => !COLOURS.some(c => c.value === look.color.toLowerCase()))

// Start from what this scene has now.
watch(() => [props.activeSceneId, rows.value.length] as const, () => {
  const cur = validStyle(rows.value[0]?.data.style) ?? DEFAULT_LOOK
  look.color = cur.color
  look.glow = cur.glow
  if (!rows.value.length && where.value === 'scene') where.value = 'all'
}, { immediate: true })

/** Scenes with at least one spotlight, in the order the API lists them. */
const spotScenes = computed(() => {
  const counts = new Map<string, number>()
  for (const r of s.rows) counts.set(r.scene_id, (counts.get(r.scene_id) ?? 0) + 1)
  return Object.keys(s.sceneNames).filter(id => counts.has(id))
    .map(id => ({ id, name: s.sceneNames[id] || 'Untitled scene', count: counts.get(id)! }))
})
/** The scenes the look goes to (an empty list: nothing to apply). */
const targets = computed<string[]>(() => {
  if (where.value === 'scene') return rows.value.length && props.activeSceneId ? [props.activeSceneId] : []
  if (where.value === 'all') return spotScenes.value.map(x => x.id)
  return picked.value.filter(id => spotScenes.value.some(x => x.id === id))
})
const applyLabel = computed(() => {
  const n = s.rows.filter(r => targets.value.includes(r.scene_id)).length
  return n === 1 ? 'Apply to 1 spotlight' : `Apply to ${n} spotlights`
})

async function applyLook(style: SpotlightStyle | null) {
  const ids = where.value === 'all' ? null : targets.value
  try {
    const n = await props.spotlights.setStyle(ids, style ? { color: style.color.toLowerCase(), glow: style.glow } : null)
    emit('notice', style ? `New look on ${n} spotlight${n === 1 ? '' : 's'}` : `Default look back on ${n} spotlight${n === 1 ? '' : 's'}`)
  } catch (e) {
    emit('error', message(e, 'Could not change the look. Check your connection.'))
  }
}

// The swatch: the same layered strokes as the tour's outline (spotlight.css).
const PREVIEW_D = 'M30 18 L92 16 L94 46 L28 48 Z'
const HALOS: Record<SpotlightGlow | 'default', Array<[number, number]>> = {
  default: [[30, 0.04], [22, 0.06], [15, 0.09], [10, 0.13], [6, 0.2]],
  none: [[30, 0.04], [22, 0.06], [15, 0.09], [10, 0.13], [6, 0.2]],
  soft: [[34, 0.04], [26, 0.06], [18, 0.09], [12, 0.13], [7, 0.2], [3.5, 0.4]],
  strong: [[48, 0.06], [37, 0.09], [27, 0.12], [19, 0.17], [12, 0.26], [6, 0.55]],
}
const previewHalos = computed(() => {
  const coloured = look.glow !== 'none'
  // Halos sit outside the shape in the tour; the swatch draws them at half width so the inside stays clean enough.
  return HALOS[look.glow].map(([w, o]) => ({ w: w / 2, o, color: coloured ? look.color : '#000' }))
})

async function confirmRemove(r: EditorSpotlight) {
  if (confirming.value !== r.id) {
    confirming.value = r.id
    if (confirmTimer) clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => { confirming.value = '' }, 3000)
    return
  }
  confirming.value = ''
  try {
    await props.spotlights.remove(r)
    emit('notice', `Removed "${r.data.title}"`)
  } catch (e) {
    emit('error', message(e, 'Could not remove it. Check your connection.'))
  }
}

async function add(file: File | undefined | null) {
  if (!file) return
  try {
    const { sceneId, title } = await props.spotlights.upload(file)
    const where = sceneId === props.activeSceneId ? '' : ` (in ${s.sceneNames[sceneId] || 'another scene'})`
    emit('notice', `Added "${title}"${where}`)
  } catch (e) {
    emit('error', message(e, 'Could not add it. Check your connection.'))
  }
}

function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  void add(input.files?.[0])
  input.value = ''
}

function onDrop(e: DragEvent) {
  dragging.value = false
  void add(e.dataTransfer?.files?.[0])
}
</script>

<style scoped>
.sp { display: flex; flex-direction: column; gap: 10px; }
.sp-hidden { display: none; }
.sp-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.sp-title { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.85); }
.sp-sub { font-size: 10px; color: rgba(255,255,255,0.32); font-weight: 500; margin-top: 2px; line-height: 1.5; }
.sp-hint { font-size: 10px; color: rgba(255,255,255,0.35); margin: 0; line-height: 1.5; }
.sp-hint b { color: rgba(255,255,255,0.6); font-weight: 600; }

.sp-list { display: flex; flex-direction: column; border: 1px solid rgba(255,255,255,0.08); border-radius: 9px; overflow: hidden; }
.sp-row { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; }
.sp-row + .sp-row { border-top: 1px solid rgba(255,255,255,0.06); }
.sp-row__text { min-width: 0; }
.sp-row__title { font-size: 12px; font-weight: 600; color: rgba(255,255,255,0.85); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-row__meta { font-size: 10px; color: rgba(127,231,247,0.7); display: flex; gap: 4px; }
.sp-link { margin-top: 3px; padding: 0; border: 0; background: none; color: rgba(255,255,255,0.55); font: inherit; font-size: 10px; font-weight: 600; text-decoration: underline; cursor: pointer; }
.sp-link:hover:not(:disabled) { color: rgba(255,255,255,0.85); }
.sp-link:disabled { opacity: 0.4; cursor: not-allowed; }
.sp-hint--err { color: #f87171; }

.sp-drop { display: flex; align-items: center; gap: 10px; padding: 8px; border: 1px dashed rgba(255,255,255,0.14); border-radius: 9px; transition: border-color 130ms, background 130ms; }
.sp-drop--on { border-color: rgba(127,231,247,0.8); background: rgba(127,231,247,0.06); }

.sp-btn {
  height: 32px; padding: 0 14px; border-radius: 7px; flex-shrink: 0;
  background: rgba(255,255,255,0.06); border: 1px solid rgba(255,255,255,0.12);
  color: rgba(255,255,255,0.8); font-size: 12px; font-weight: 600; font-family: inherit;
  cursor: pointer; display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  transition: background 130ms, border-color 130ms;
}
.sp-btn:hover:not(:disabled) { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.2); }
.sp-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.sp-btn--sm { height: 28px; padding: 0 10px; font-size: 11px; }
.sp-btn--ghost { background: transparent; color: rgba(255,255,255,0.5); }

.sp-look { display: flex; flex-direction: column; gap: 10px; padding: 10px; border: 1px solid rgba(255,255,255,0.08); border-radius: 9px; }
.sp-look__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.sp-look__preview { width: 120px; height: 64px; flex-shrink: 0; border-radius: 6px; }
.sp-field { display: flex; flex-direction: column; gap: 6px; }
.sp-label { font-size: 10px; font-weight: 600; color: rgba(255,255,255,0.45); }
.sp-swatches { display: flex; flex-wrap: wrap; gap: 6px; }
.sp-swatch {
  position: relative; width: 28px; height: 28px; padding: 0; border-radius: 6px; cursor: pointer;
  border: 1px solid rgba(255,255,255,0.2); transition: transform 100ms;
}
.sp-swatch.is-on { outline: 2px solid #fff; outline-offset: 2px; }
.sp-swatch:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.sp-swatch:active { transform: scale(0.94); }
.sp-swatch--custom { background: conic-gradient(#ef4444, #f59e0b, #22c55e, #38bdf8, #a855f7, #ef4444); overflow: hidden; }
.sp-swatch--custom input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
.sp-swatch--custom:focus-within { outline: 2px solid #fff; outline-offset: 2px; }
.sp-seg { display: flex; border: 1px solid rgba(255,255,255,0.12); border-radius: 7px; overflow: hidden; }
.sp-seg button {
  flex: 1; height: 30px; padding: 0 8px; border: 0; background: transparent; color: rgba(255,255,255,0.6);
  font: inherit; font-size: 11px; font-weight: 600; cursor: pointer; transition: background 130ms, color 130ms;
}
.sp-seg button + button { border-left: 1px solid rgba(255,255,255,0.12); }
.sp-seg button.is-on { background: rgba(255,255,255,0.92); color: #0e0f12; }
.sp-seg button:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
.sp-seg button:disabled { opacity: 0.35; cursor: not-allowed; }
.sp-picks { display: flex; flex-direction: column; max-height: 160px; overflow-y: auto; border: 1px solid rgba(255,255,255,0.08); border-radius: 7px; }
.sp-pick { display: flex; align-items: center; gap: 8px; padding: 6px 8px; font-size: 11px; color: rgba(255,255,255,0.8); cursor: pointer; }
.sp-pick + .sp-pick { border-top: 1px solid rgba(255,255,255,0.06); }
.sp-pick span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.sp-pick small { color: rgba(255,255,255,0.4); font-variant-numeric: tabular-nums; }
.sp-look__actions { display: flex; align-items: center; gap: 12px; }
.sp-btn--primary { background: #fff; color: #0e0f12; border-color: #fff; }
.sp-btn--primary:hover:not(:disabled) { background: #e9eef3; border-color: #e9eef3; }
@media (prefers-reduced-motion: reduce) { .sp-swatch, .sp-seg button { transition: none; } }

.sp-spin { width: 11px; height: 11px; border-radius: 50%; border: 2px solid currentColor; border-right-color: transparent; animation: sp-spin .8s linear infinite; }
@keyframes sp-spin { to { transform: rotate(360deg); } }
</style>
