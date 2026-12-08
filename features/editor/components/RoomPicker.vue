<template>
  <div class="qe-room-picker">
    <!-- Likely destinations, one tap each: rooms that already link here, the
         rooms either side in the tour, the same category. -->
    <div v-if="suggested.length" class="qe-room-suggest" role="group" aria-label="Suggested rooms">
      <span class="qe-room-suggest__label">Suggested</span>
      <div class="qe-room-suggest__row">
        <button
          v-for="s in suggested" :key="s.id"
          type="button"
          class="qe-room-chip"
          :class="{ 'qe-room-chip--on': s.id === modelValue }"
          :title="`${s.label} · ${s.reasonLabel}`"
          @click="emit('update:modelValue', s.id)"
        >
          <span class="qe-room-chip__thumb">
            <img v-if="s.imageUrl" :src="s.imageUrl" alt="" draggable="false" loading="lazy" />
          </span>
          <span class="qe-room-chip__text">
            <span class="qe-room-chip__name">{{ s.label }}</span>
            <span class="qe-room-chip__why" :class="{ 'qe-room-chip__why--back': s.reason === 'links-here' }">{{ s.reasonLabel }}</span>
          </span>
        </button>
      </div>
    </div>
    <!-- One big photo at a time; arrows step through the scenes in dock order. -->
    <div
      class="qe-room-carousel"
      tabindex="0"
      aria-label="Destination room"
      @keydown.left.prevent="stepRoom(-1)"
      @keydown.right.prevent="stepRoom(1)"
    >
      <div class="qe-room-stage">
        <button class="qe-room-arrow" title="Previous room" aria-label="Previous room" @click="stepRoom(-1)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 18l-6-6 6-6"/></svg>
        </button>
        <!-- The chosen room in 360°: drag to look around, scroll to zoom. -->
        <RoomSphere
          v-if="selected?.imageUrl && !previewOpen"
          class="qe-room-photo qe-room-photo--sphere"
          :image-url="selected.imageUrl"
          title="Drag to look around"
        >
          <button class="qe-room-expand" title="Bigger view" aria-label="Open a bigger view of this room" @click="previewOpen = true">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M15 3h6v6M9 21H3v-6M21 3l-7 7M3 21l7-7"/></svg>
          </button>
          <span class="qe-room-drag-hint" aria-hidden="true">Drag to look around</span>
        </RoomSphere>
        <div v-else class="qe-room-photo">
          <span v-if="!selected" class="qe-room-photo-hint">Use the arrows to pick a room</span>
          <span v-else-if="!selected.imageUrl" class="qe-room-thumb-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 9l9-7 9 7v11a2 2 0 01-2 2H5a2 2 0 01-2-2z"/><polyline points="9 22 9 12 15 12 15 22"/></svg>
          </span>
        </div>
        <button class="qe-room-arrow" title="Next room" aria-label="Next room" @click="stepRoom(1)">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><path d="M9 18l6-6-6-6"/></svg>
        </button>
      </div>
      <div class="qe-room-caption">
        <span class="qe-room-name" :title="selected?.label">{{ selected?.label || 'No room selected' }}</span>
        <span v-if="selectedIndex >= 0" class="qe-room-count">{{ selectedIndex + 1 }} / {{ scenes.length }}</span>
      </div>
      <!-- The way back: already there, or added on save (switchable). -->
      <p v-if="selected && hints?.linkedFromHere.has(selected.id)" class="qe-room-note qe-room-note--warn">
        This room already has an arrow to {{ selected.label }}.
      </p>
      <p v-if="selected && returnToggle && hints?.linksHere.has(selected.id)" class="qe-room-note qe-room-note--ok">
        ✓ {{ selected.label }} already has an arrow back here
      </p>
      <label v-else-if="selected && returnToggle" class="qe-room-back">
        <input v-model="returnArrowsOn" type="checkbox" />
        <span>Add an arrow back in {{ selected.label }}</span>
      </label>
    </div>
    <!-- Every room as a photo grid: tap one to attach the arrow to it. -->
    <button
      v-if="scenes.length > 1"
      type="button"
      class="qe-room-all-toggle"
      :aria-expanded="showAll"
      @click="toggleAll"
    >
      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
        <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
      </svg>
      {{ showAll ? 'Hide rooms' : `See all ${scenes.length} rooms` }}
      <svg class="qe-room-all-chev" :class="{ 'qe-room-all-chev--up': showAll }" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
    </button>
    <div v-if="showAll" class="qe-room-all">
      <p class="qe-room-all__hint">Tap a room to send this arrow there</p>
      <input
        v-if="scenes.length > 8"
        ref="searchEl"
        v-model="query"
        class="qe-room-all__search"
        type="search"
        placeholder="Find a room…"
        aria-label="Find a room"
      />
      <div class="qe-room-all__scroll">
        <p v-if="!gridSections.length" class="qe-room-all__none">No room matches “{{ query }}”.</p>
        <section v-for="sec in gridSections" :key="sec.key" class="qe-room-all__sec">
          <span v-if="sec.label" class="qe-room-all__group">{{ sec.label }}</span>
          <div class="qe-room-all__grid">
            <button
              v-for="r in sec.items" :key="r.id"
              type="button"
              class="qe-room-tile"
              :class="{ 'qe-room-tile--on': r.id === modelValue }"
              :aria-pressed="r.id === modelValue"
              :title="r.label"
              @click="pickFromGrid(r.id)"
            >
              <span class="qe-room-tile__img">
                <img v-if="r.imageUrl" :src="r.imageUrl" alt="" loading="lazy" draggable="false" />
                <span v-if="badgeOf(r.id)" class="qe-room-tile__badge" :class="`qe-room-tile__badge--${badgeOf(r.id)!.kind}`">{{ badgeOf(r.id)!.text }}</span>
                <span v-if="r.id === modelValue" class="qe-room-tile__check" aria-hidden="true">✓</span>
              </span>
              <span class="qe-room-tile__name">{{ r.label }}</span>
            </button>
          </div>
        </section>
      </div>
    </div>

    <RoomPreviewOverlay
      v-if="previewOpen"
      :scenes="scenes"
      :start-index="selectedIndex"
      @close="previewOpen = false"
      @choose="onPreviewChoose"
      @change="onPreviewChange"
      @revert="onPreviewRevert"
    />
  </div>
</template>

<script setup lang="ts">
/**
 * Destination room chooser for navigation hotspots (add card and side panel):
 * the chosen room in 360° (drag to look around), arrows to step through the
 * rooms in dock order, and a bigger preview.
 */
import { computed, nextTick, ref, watch } from 'vue'
import RoomPreviewOverlay from '~/features/editor/components/RoomPreviewOverlay.vue'
import RoomSphere from '~/features/editor/components/RoomSphere.vue'
import { SUGGEST_LABEL, returnArrowsOn, type RoomLinkInfo } from '~/features/editor/navLinks'

const props = defineProps<{
  scenes: Array<{ id: string; label: string; imageUrl?: string | null; group?: string | null }>
  modelValue?: string | null
  /** Suggestions and link state for the room being linked from. */
  hints?: RoomLinkInfo | null
  /** Show the "add an arrow back" switch (floor arrows, not interior badges). */
  returnToggle?: boolean
}>()

const emit = defineEmits<{
  (e: 'update:modelValue', id: string): void
}>()

const selected = computed(() => props.scenes.find(s => s.id === props.modelValue))

const suggested = computed(() => {
  const byId = new Map(props.scenes.map(s => [s.id, s]))
  return (props.hints?.suggestions ?? [])
    .map(x => ({ ...x, ...byId.get(x.id)!, reasonLabel: SUGGEST_LABEL[x.reason] }))
    .filter(x => byId.has(x.id))
})

// ── All rooms grid ──────────────────────────────────────────
const showAll = ref(false)
const query = ref('')
const searchEl = ref<HTMLInputElement | null>(null)

function toggleAll() {
  showAll.value = !showAll.value
  if (showAll.value) nextTick(() => searchEl.value?.focus())
  else query.value = ''
}

function pickFromGrid(id: string) {
  emit('update:modelValue', id)
  showAll.value = false
  query.value = ''
}

/** Rooms matching the search, under their category (dock order), like the dock. */
const gridSections = computed(() => {
  const q = query.value.trim().toLowerCase()
  const list = q
    ? props.scenes.filter(s => s.label.toLowerCase().includes(q) || (s.group ?? '').toLowerCase().includes(q))
    : props.scenes
  const grouped = list.some(s => s.group)
  const secs = new Map<string, { key: string; label: string | null; items: typeof list }>()
  for (const s of list) {
    const key = grouped ? (s.group || '__none') : '__all'
    let sec = secs.get(key)
    if (!sec) secs.set(key, sec = { key, label: grouped ? (s.group || 'No category') : null, items: [] })
    sec.items.push(s)
  }
  return [...secs.values()]
})

const nextId = computed(() => props.hints?.suggestions.find(s => s.reason === 'next')?.id ?? null)
function badgeOf(id: string): { kind: 'back' | 'linked' | 'next'; text: string } | null {
  if (props.hints?.linkedFromHere.has(id)) return { kind: 'linked', text: 'Linked' }
  if (props.hints?.linksHere.has(id)) return { kind: 'back', text: 'Links here' }
  if (id === nextId.value) return { kind: 'next', text: 'Next' }
  return null
}

const previewOpen = ref(false)
// Room linked when the big preview opened, restored if the preview is cancelled.
let linkedBeforePreview: string | null | undefined
watch(previewOpen, (open) => { if (open) linkedBeforePreview = props.modelValue })
function onPreviewChange(id: string) {
  if (id !== props.modelValue) emit('update:modelValue', id)
}
function onPreviewRevert() {
  if (linkedBeforePreview && linkedBeforePreview !== props.modelValue) emit('update:modelValue', linkedBeforePreview)
  previewOpen.value = false
}

function onPreviewChoose(id: string) {
  emit('update:modelValue', id)
  previewOpen.value = false
}

const selectedIndex = computed(() => props.scenes.findIndex(s => s.id === props.modelValue))

/** Previous/next room in dock order, wrapping at the ends. With none picked, right starts at the first and left at the last. */
function stepRoom(dir: 1 | -1) {
  const n = props.scenes.length
  if (!n) return
  const i = selectedIndex.value
  const next = i < 0 ? (dir > 0 ? 0 : n - 1) : (i + dir + n) % n
  emit('update:modelValue', props.scenes[next].id)
}
</script>

<style scoped>
/* ── Room picker ── */
.qe-room-carousel {
  display: flex;
  flex-direction: column;
  gap: 8px;
  outline: none;
  border-radius: 12px;
}
.qe-room-carousel:focus-visible { box-shadow: 0 0 0 2px rgba(96,165,250,0.6); }
.qe-room-stage {
  position: relative;
}
.qe-room-photo {
  width: 100%;
  aspect-ratio: 2 / 1;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  background-color: rgba(255,255,255,0.06);
  border: 1px solid rgba(255,255,255,0.12);
  display: flex;
  align-items: center;
  justify-content: center;
  overflow: hidden;
}
.qe-room-photo {
  position: relative;
  transition: border-color 130ms;
}
.qe-room-photo--sphere { display: block; }
.qe-room-photo--sphere:hover { border-color: rgba(255,255,255,0.3); }
.qe-room-drag-hint {
  position: absolute;
  left: 50%;
  bottom: 6px;
  transform: translateX(-50%);
  padding: 2px 8px;
  border-radius: 999px;
  background: rgba(12, 14, 22, 0.55);
  color: rgba(255,255,255,0.85);
  font-size: 10px;
  font-weight: 600;
  white-space: nowrap;
  pointer-events: none;
}
.qe-room-expand {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 22px;
  height: 22px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 6px;
  background: rgba(12, 14, 22, 0.6);
  color: #fff;
  border: none;
  cursor: zoom-in;
  z-index: 1;
}
.qe-room-expand:hover { background: rgba(12, 14, 22, 0.85); }
.qe-room-photo-hint {
  font-size: 11px;
  font-weight: 600;
  color: rgba(255,255,255,0.45);
  text-align: center;
  padding: 0 12px;
}
.qe-room-thumb-icon { color: rgba(255,255,255,0.2); }
.qe-room-arrow {
  position: absolute;
  top: 50%;
  transform: translateY(-50%);
  z-index: 1;
  width: 30px;
  height: 30px;
  display: flex;
  align-items: center;
  justify-content: center;
  border-radius: 999px;
  background: rgba(12, 14, 22, 0.55);
  backdrop-filter: blur(8px);
  -webkit-backdrop-filter: blur(8px);
  border: 1px solid rgba(255,255,255,0.22);
  color: #fff;
  cursor: pointer;
  transition: background 130ms, border-color 130ms;
}
.qe-room-arrow:first-child { left: 8px; }
.qe-room-arrow:last-child { right: 8px; }
.qe-room-arrow:hover { background: rgba(12, 14, 22, 0.78); border-color: rgba(255,255,255,0.4); }
.qe-room-caption {
  display: flex;
  align-items: baseline;
  gap: 8px;
  padding: 0 2px;
}
.qe-room-name {
  flex: 1;
  font-size: 12px;
  font-weight: 700;
  color: rgba(255,255,255,0.85);
  line-height: 1.35;
  /* Full scene names wrap (long camera file names have no spaces to break at). */
  overflow-wrap: anywhere;
}
.qe-room-count {
  flex-shrink: 0;
  font-size: 11px;
  font-weight: 600;
  color: rgba(255,255,255,0.45);
  font-variant-numeric: tabular-nums;
}

/* ── Suggested rooms ── */
.qe-room-picker { display: flex; flex-direction: column; gap: 8px; }
.qe-room-suggest { display: flex; flex-direction: column; gap: 5px; }
.qe-room-suggest__label {
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255,255,255,0.4);
}
.qe-room-suggest__row { display: grid; grid-template-columns: 1fr 1fr; gap: 5px; }
.qe-room-chip {
  display: flex;
  align-items: center;
  gap: 7px;
  min-width: 0;
  padding: 4px 6px 4px 4px;
  border-radius: 9px;
  border: 1px solid rgba(255,255,255,0.10);
  background: rgba(255,255,255,0.04);
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: background 130ms, border-color 130ms;
}
.qe-room-chip:hover { background: rgba(255,255,255,0.09); border-color: rgba(255,255,255,0.22); }
.qe-room-chip--on { border-color: rgba(96,165,250,0.8); background: rgba(59,130,246,0.16); }
.qe-room-chip__thumb {
  flex: none;
  width: 40px;
  height: 22px;
  border-radius: 5px;
  overflow: hidden;
  background: rgba(255,255,255,0.08);
}
.qe-room-chip__thumb img { width: 100%; height: 100%; object-fit: cover; display: block; }
.qe-room-chip__text { display: flex; flex-direction: column; min-width: 0; }
.qe-room-chip__name {
  font-size: 11px;
  font-weight: 700;
  line-height: 1.2;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.qe-room-chip__why { font-size: 9.5px; font-weight: 600; color: rgba(255,255,255,0.45); }
.qe-room-chip__why--back { color: #4ade80; }

/* ── All rooms grid ── */
.qe-room-all-toggle {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  height: 30px;
  border-radius: 9px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.05);
  color: rgba(255,255,255,0.85);
  font-size: 11.5px;
  font-weight: 700;
  cursor: pointer;
  transition: background 130ms, border-color 130ms;
}
.qe-room-all-toggle:hover { background: rgba(255,255,255,0.1); border-color: rgba(255,255,255,0.24); }
.qe-room-all-chev { transition: transform 160ms; }
.qe-room-all-chev--up { transform: rotate(180deg); }
.qe-room-all {
  display: flex;
  flex-direction: column;
  gap: 7px;
  padding: 9px;
  border-radius: 12px;
  background: rgba(0,0,0,0.22);
  border: 1px solid rgba(255,255,255,0.07);
}
.qe-room-all__hint { margin: 0; font-size: 11px; font-weight: 600; color: rgba(255,255,255,0.6); }
.qe-room-all__search {
  height: 30px;
  padding: 0 10px;
  border-radius: 8px;
  border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.05);
  color: #fff;
  font-size: 12px;
  outline: none;
}
.qe-room-all__search:focus { border-color: rgba(96,165,250,0.6); }
.qe-room-all__scroll {
  max-height: 340px;
  overflow-y: auto;
  overscroll-behavior: contain;
  margin-right: -4px;
  padding-right: 4px;
}
.qe-room-all__none { margin: 8px 0; font-size: 11px; color: rgba(255,255,255,0.5); text-align: center; }
.qe-room-all__sec + .qe-room-all__sec { margin-top: 9px; }
.qe-room-all__group {
  display: block;
  margin-bottom: 5px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  color: rgba(255,255,255,0.45);
}
.qe-room-all__grid { display: grid; grid-template-columns: 1fr 1fr; gap: 7px; }
.qe-room-tile {
  display: flex;
  flex-direction: column;
  min-width: 0;
  padding: 0;
  border-radius: 9px;
  overflow: hidden;
  border: 1px solid rgba(255,255,255,0.09);
  background: rgba(255,255,255,0.04);
  color: #fff;
  text-align: left;
  cursor: pointer;
  transition: border-color 130ms, transform 130ms, background 130ms;
}
.qe-room-tile:hover { border-color: rgba(255,255,255,0.3); background: rgba(255,255,255,0.08); transform: translateY(-1px); }
.qe-room-tile--on { border-color: #3b82f6; box-shadow: 0 0 0 1px #3b82f6; }
.qe-room-tile__img {
  position: relative;
  display: block;
  aspect-ratio: 2 / 1;
  background: rgba(255,255,255,0.06);
}
.qe-room-tile__img img { width: 100%; height: 100%; object-fit: cover; display: block; }
.qe-room-tile__badge {
  position: absolute;
  left: 5px;
  bottom: 5px;
  padding: 1px 7px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 700;
  background: rgba(10,12,20,0.72);
  backdrop-filter: blur(6px);
  -webkit-backdrop-filter: blur(6px);
}
.qe-room-tile__badge--back { color: #4ade80; }
.qe-room-tile__badge--linked { color: #fbbf24; }
.qe-room-tile__badge--next { color: #93c5fd; }
.qe-room-tile__check {
  position: absolute;
  top: 5px;
  right: 5px;
  width: 18px;
  height: 18px;
  display: grid;
  place-items: center;
  border-radius: 999px;
  background: #3b82f6;
  font-size: 10px;
  font-weight: 800;
}
.qe-room-tile__name {
  padding: 5px 7px 6px;
  font-size: 11px;
  font-weight: 600;
  line-height: 1.25;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  color: rgba(255,255,255,0.88);
}

/* ── Arrow back ── */
.qe-room-note { margin: 0; padding: 0 2px; font-size: 11px; line-height: 1.35; }
.qe-room-note--ok { color: #4ade80; }
.qe-room-note--warn { color: #fbbf24; }
.qe-room-back {
  display: flex;
  align-items: center;
  gap: 7px;
  padding: 0 2px;
  font-size: 11px;
  font-weight: 600;
  color: rgba(255,255,255,0.75);
  cursor: pointer;
}
.qe-room-back input { accent-color: #3b82f6; width: 14px; height: 14px; margin: 0; cursor: pointer; }
</style>
