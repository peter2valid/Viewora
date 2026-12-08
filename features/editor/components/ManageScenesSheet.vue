<template>
  <Teleport to="body">
    <Transition name="ms-fade">
      <div v-if="open" class="ms-overlay" role="dialog" aria-modal="true" aria-label="Manage scenes" @pointerdown.self="emit('close')">
        <div class="ms-panel" :class="{ 'ms-panel--dragging': dragging }" @pointerdown="onPanelPointerDown">
          <header class="ms-head">
            <div class="ms-head__text">
              <h2 class="ms-title">Manage scenes</h2>
              <p class="ms-sub">
                {{ items.length }} scenes · drag a card to move it<template v-if="sections.length > 1"> within its category</template> · <b>⋮</b> for more
              </p>
            </div>
            <button v-if="showAdd" type="button" class="ms-add" @click="emit('add')">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>
              Add scenes
            </button>
            <button type="button" class="ms-close" aria-label="Close" @click="emit('close')">
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
            </button>
          </header>

          <div ref="bodyEl" class="ms-body" @scroll.passive="menu = null">
            <section v-for="(sec, si) in sections" :key="sec.key" class="ms-sec">
              <div v-if="sections.length > 1" class="ms-sec__head">
                <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /></svg>
                <span class="ms-sec__name">{{ sec.group ?? 'No category' }}</span>
                <span class="ms-sec__count">{{ sec.items.length }}</span>
                <span class="ms-sec__moves">
                  <button type="button" class="ms-sec__move" :disabled="si === 0" :aria-label="`Move ${sec.group ?? 'No category'} up`" title="Move this category earlier" @click="moveSection(si, -1)">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
                  </button>
                  <button type="button" class="ms-sec__move" :disabled="si === sections.length - 1" :aria-label="`Move ${sec.group ?? 'No category'} down`" title="Move this category later" @click="moveSection(si, 1)">
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
                  </button>
                </span>
              </div>

              <div :ref="(el) => setGridEl(sec.key, el as HTMLElement | null)" class="ms-grid">
                <div
                  v-for="item in sec.items"
                  :key="item.id"
                  class="ms-card"
                  :class="{ 'ms-card--active': item.id === activeId }"
                  :data-ms-id="item.id"
                >
                  <button type="button" class="ms-card__thumb" :aria-label="`Open ${item.label}`" @click="openScene(item.id)">
                    <img v-if="item.imageUrl" :src="item.imageUrl" alt="" loading="lazy" draggable="false" />
                    <span v-else class="ms-card__noimg">{{ item.badge === 'loading' ? 'Uploading…' : 'No preview' }}</span>
                    <span class="ms-card__pos">{{ positionOf(item.id) }}</span>
                    <span v-if="item.id === activeId" class="ms-card__here">Editing</span>
                    <span v-else-if="item.tag" class="ms-card__tag">{{ item.tag }}</span>
                  </button>
                  <span class="ms-card__grip" aria-hidden="true">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="9" cy="6" r="1.6" /><circle cx="15" cy="6" r="1.6" /><circle cx="9" cy="12" r="1.6" /><circle cx="15" cy="12" r="1.6" /><circle cx="9" cy="18" r="1.6" /><circle cx="15" cy="18" r="1.6" /></svg>
                  </span>
                  <div class="ms-card__bar">
                    <input
                      v-if="renamingId === item.id"
                      :ref="(el) => { if (el) renameInputEl = el as HTMLInputElement }"
                      v-model="renameDraft"
                      class="ms-card__input"
                      type="text"
                      maxlength="64"
                      aria-label="Scene name"
                      @keydown.enter.prevent="commitRename"
                      @keydown.escape.stop.prevent="renamingId = null"
                      @blur="commitRename"
                    />
                    <span v-else class="ms-card__name" :title="item.label" @dblclick="startRename(item.id)">{{ item.label }}</span>
                    <button
                      type="button"
                      class="ms-card__more"
                      :class="{ 'ms-card__more--on': menu?.id === item.id }"
                      :aria-label="`More for ${item.label}`"
                      aria-haspopup="menu"
                      @click.stop="toggleMenu(item.id, $event)"
                    >
                      <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="5" r="2" /><circle cx="12" cy="12" r="2" /><circle cx="12" cy="19" r="2" /></svg>
                    </button>
                  </div>
                </div>
              </div>
            </section>
          </div>

          <!-- One menu for the whole sheet, placed by the ⋮ that opened it. -->
          <div
            v-if="menu && menuEdge"
            class="ms-menu"
            role="menu"
            :style="{ left: `${menu.x}px`, top: `${menu.y}px` }"
          >
            <button type="button" role="menuitem" class="ms-menu__item" @click="openScene(menu.id)">Open scene</button>
            <button type="button" role="menuitem" class="ms-menu__item" @click="startRename(menu.id)">Rename</button>
            <button type="button" role="menuitem" class="ms-menu__item" @click="editDetails(menu.id)">Name &amp; category…</button>
            <div class="ms-menu__sep" />
            <button type="button" role="menuitem" class="ms-menu__item" :disabled="menuEdge.first" @click="moveToEdge(menu.id, 'start')">
              Move to start<template v-if="menuEdge.group"> of {{ menuEdge.group }}</template>
            </button>
            <button type="button" role="menuitem" class="ms-menu__item" :disabled="menuEdge.last" @click="moveToEdge(menu.id, 'end')">
              Move to end<template v-if="menuEdge.group"> of {{ menuEdge.group }}</template>
            </button>
          </div>
        </div>
      </div>
    </Transition>
  </Teleport>
</template>

<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import Sortable from 'sortablejs'
import { dockSections, edgeState, orderWithEdge } from '../dockOrder'

type Item = {
  id: string
  label: string
  group?: string | null
  imageUrl?: string | null
  badge?: string | null
  tag?: string | null
}

const props = withDefaults(defineProps<{
  open: boolean
  items: Item[]
  activeId: string
  showAdd?: boolean
}>(), { showAdd: true })

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'add'): void
  (e: 'select', id: string): void
  (e: 'reorder', ids: string[]): void
  (e: 'rename', payload: { id: string; name: string }): void
  /** The editor's own name & category popover, for this scene. */
  (e: 'edit', id: string): void
}>()

const sections = computed(() => dockSections(props.items))
const flatIds = computed(() => sections.value.flatMap(s => s.items.map(i => i.id)))
const positions = computed(() => new Map(flatIds.value.map((id, i) => [id, i + 1])))
function positionOf(id: string) { return positions.value.get(id) ?? '' }

// ── Menu ────────────────────────────────────────────────────
const menu = ref<{ id: string; x: number; y: number } | null>(null)
const menuEdge = computed(() => (menu.value ? edgeState(props.items, menu.value.id) : null))
const MENU_W = 232
const MENU_H = 210

function toggleMenu(id: string, ev: MouseEvent) {
  if (menu.value?.id === id) { menu.value = null; return }
  const r = (ev.currentTarget as HTMLElement).getBoundingClientRect()
  const x = Math.max(8, Math.min(r.right - MENU_W, window.innerWidth - MENU_W - 8))
  // Below the button, or above it when there's no room underneath.
  const y = r.bottom + 6 + MENU_H > window.innerHeight ? Math.max(8, r.top - MENU_H - 6) : r.bottom + 6
  menu.value = { id, x, y }
}

function onPanelPointerDown(ev: PointerEvent) {
  const t = ev.target as HTMLElement
  if (menu.value && !t.closest('.ms-menu') && !t.closest('.ms-card__more')) menu.value = null
}

function openScene(id: string) {
  menu.value = null
  emit('select', id)
  emit('close')
}

function editDetails(id: string) {
  menu.value = null
  emit('close')
  emit('edit', id)
}

function moveToEdge(id: string, edge: 'start' | 'end') {
  menu.value = null
  const order = orderWithEdge(props.items, id, edge)
  if (order) emit('reorder', order)
}

function moveSection(index: number, dir: -1 | 1) {
  const secs = sections.value.slice()
  const to = index + dir
  if (to < 0 || to >= secs.length) return
  ;[secs[index], secs[to]] = [secs[to], secs[index]]
  emit('reorder', secs.flatMap(s => s.items.map(i => i.id)))
}

// ── Rename in place ─────────────────────────────────────────
const renamingId = ref<string | null>(null)
const renameDraft = ref('')
let renameInputEl: HTMLInputElement | null = null

function startRename(id: string) {
  menu.value = null
  renamingId.value = id
  renameDraft.value = props.items.find(i => i.id === id)?.label ?? ''
  nextTick(() => { renameInputEl?.focus(); renameInputEl?.select() })
}

function commitRename() {
  const id = renamingId.value
  if (!id) return
  renamingId.value = null
  const name = renameDraft.value.trim()
  const before = props.items.find(i => i.id === id)?.label ?? ''
  if (name && name !== before) emit('rename', { id, name })
}

// ── Dragging ────────────────────────────────────────────────
// One Sortable per section grid, the same rule as the dock: cards move within
// their category. Sortable's slide is undone on drop and the new order is
// handed to the parent, whose data then redraws the grid (so a refused or
// failed save can't leave the sheet showing an order the tour doesn't have).
const bodyEl = ref<HTMLElement | null>(null)
const gridEls = new Map<string, HTMLElement>()
let sortables: Sortable[] = []
const dragging = ref(false)

function setGridEl(key: string, el: HTMLElement | null) {
  if (el) gridEls.set(key, el)
  else gridEls.delete(key)
}

function destroySortables() {
  for (const s of sortables) s.destroy()
  sortables = []
}

function initSortables() {
  destroySortables()
  if (!props.open) return
  for (const el of gridEls.values()) {
    sortables.push(Sortable.create(el, {
      animation: 140,
      easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)',
      draggable: '.ms-card',
      filter: '.ms-card__more, .ms-card__input',
      preventOnFilter: false,
      forceFallback: true,
      fallbackOnBody: true,
      fallbackTolerance: 4,
      // Touch: hold briefly to pick a card up, so a swipe still scrolls the grid.
      delay: 180,
      delayOnTouchOnly: true,
      scroll: true,
      scrollSensitivity: 90,
      scrollSpeed: 14,
      bubbleScroll: true,
      ghostClass: 'ms-card--ghost',
      chosenClass: 'ms-card--chosen',
      fallbackClass: 'ms-card--lifted',
      onStart: () => { menu.value = null; dragging.value = true },
      onEnd: (evt) => {
        dragging.value = false
        if (evt.oldIndex === undefined || evt.newIndex === undefined || evt.oldIndex === evt.newIndex) return
        const ids = Array.from(bodyEl.value?.querySelectorAll('[data-ms-id]') ?? [])
          .map(n => n.getAttribute('data-ms-id'))
          .filter(Boolean) as string[]
        const from = evt.from
        from.removeChild(evt.item)
        from.insertBefore(evt.item, from.children[evt.oldIndex] ?? null)
        if (ids.length === props.items.length) emit('reorder', ids)
      },
    }))
  }
}

const sectionKeys = computed(() => sections.value.map(s => s.key).join('|'))
watch([() => props.open, sectionKeys], () => nextTick(initSortables))

watch(() => props.open, (open) => {
  menu.value = null
  renamingId.value = null
  if (!open) return
  // Open on "you are here".
  nextTick(() => {
    const el = bodyEl.value?.querySelector(`[data-ms-id="${CSS.escape(props.activeId)}"]`) as HTMLElement | null
    const body = bodyEl.value
    if (el && body) body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - body.clientHeight / 3
  })
})

function onKey(ev: KeyboardEvent) {
  if (!props.open || ev.key !== 'Escape') return
  if (menu.value) { menu.value = null; return }
  if (renamingId.value) return
  emit('close')
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKey)
  destroySortables()
})
</script>

<style scoped>
.ms-overlay {
  position: fixed;
  inset: 0;
  z-index: 450;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 24px;
  /* A plain scrim, not a blur: the 360 viewer behind keeps animating
     (beacons), and a full-screen blur re-ran on every one of its frames. */
  background: rgba(4, 6, 12, 0.72);
}
.ms-panel {
  position: relative;
  display: flex;
  flex-direction: column;
  width: min(1240px, 100%);
  max-height: 100%;
  border-radius: 20px;
  /* Solid enough on its own: a second blur here made every drag frame
     re-blur the whole panel. The backdrop behind is blurred once. */
  background: rgba(12, 14, 22, 0.96);
  border: 1px solid rgba(255, 255, 255, 0.10);
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.06);
  color: #fff;
  overflow: hidden;
}

.ms-head {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 18px 20px 14px;
  border-bottom: 1px solid rgba(255, 255, 255, 0.06);
}
.ms-head__text { flex: 1; min-width: 0; }
.ms-title { margin: 0; font-size: 18px; font-weight: 800; letter-spacing: -0.01em; }
.ms-sub { margin: 3px 0 0; font-size: 12px; color: rgba(255, 255, 255, 0.5); }
.ms-sub b { color: rgba(255, 255, 255, 0.75); }
.ms-add {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  height: 34px;
  padding: 0 14px;
  border-radius: 10px;
  border: none;
  background: #3b82f6;
  color: #fff;
  font-size: 12.5px;
  font-weight: 700;
  cursor: pointer;
  white-space: nowrap;
}
.ms-add:hover { background: #2563eb; }
.ms-close {
  width: 34px;
  height: 34px;
  display: grid;
  place-items: center;
  border-radius: 10px;
  border: 1px solid rgba(255, 255, 255, 0.10);
  background: rgba(255, 255, 255, 0.04);
  color: rgba(255, 255, 255, 0.7);
  cursor: pointer;
}
.ms-close:hover { background: rgba(255, 255, 255, 0.1); color: #fff; }

.ms-body {
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 16px 20px 22px;
  overscroll-behavior: contain;
}

.ms-sec + .ms-sec { margin-top: 18px; }
.ms-sec__head {
  display: flex;
  align-items: center;
  gap: 7px;
  margin-bottom: 9px;
  color: rgba(255, 255, 255, 0.6);
}
.ms-sec__name { font-size: 12px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; color: rgba(255, 255, 255, 0.85); }
.ms-sec__count {
  font-size: 10.5px;
  font-weight: 700;
  padding: 1px 7px;
  border-radius: 999px;
  background: rgba(255, 255, 255, 0.08);
}
.ms-sec__moves { display: inline-flex; gap: 4px; margin-left: 4px; }
.ms-sec__move {
  width: 24px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  border: 1px solid rgba(255, 255, 255, 0.08);
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
}
.ms-sec__move:hover:not(:disabled) { background: rgba(255, 255, 255, 0.08); color: #fff; }
.ms-sec__move:disabled { opacity: 0.25; cursor: default; }

.ms-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(168px, 1fr));
  gap: 12px;
}

.ms-card {
  position: relative;
  border-radius: 12px;
  overflow: hidden;
  background: rgba(255, 255, 255, 0.04);
  border: 1px solid rgba(255, 255, 255, 0.08);
  cursor: grab;
  user-select: none;
  /* Never transition transform: Sortable moves the dragged copy with it, and
     an eased transform makes the card trail behind the pointer. */
  transition: border-color 0.15s;
}
.ms-card:hover { border-color: rgba(255, 255, 255, 0.22); }
.ms-card--active { border-color: #f59e0b; box-shadow: 0 0 0 1px #f59e0b; }
.ms-card--ghost { opacity: 0.3; }
/* The copy under the pointer (on <body>): no easing, no hit-testing. */
.ms-card--lifted {
  transition: none !important;
  opacity: 0.96 !important;
  pointer-events: none;
  will-change: transform;
  cursor: grabbing;
  border-color: #3b82f6;
  box-shadow: 0 18px 40px rgba(0, 0, 0, 0.55);
}
.ms-card--lifted * { transition: none !important; }
.ms-card--lifted .ms-card__grip,
.ms-card--lifted .ms-card__more { visibility: hidden; }
/* While dragging, cards don't react to the pointer passing over them. */
.ms-panel--dragging .ms-card { cursor: grabbing; }
.ms-panel--dragging .ms-card:hover { border-color: rgba(255, 255, 255, 0.08); }
.ms-panel--dragging .ms-card__grip { opacity: 0 !important; }
.ms-card--chosen { border-color: #3b82f6; }

.ms-card__thumb {
  position: relative;
  display: block;
  width: 100%;
  aspect-ratio: 2 / 1;
  padding: 0;
  border: none;
  background: rgba(255, 255, 255, 0.03);
  cursor: inherit;
}
.ms-card__thumb img { width: 100%; height: 100%; object-fit: cover; display: block; pointer-events: none; }
.ms-card__noimg {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 11px;
  color: rgba(255, 255, 255, 0.4);
}
.ms-card__pos {
  position: absolute;
  top: 6px;
  left: 6px;
  min-width: 22px;
  height: 20px;
  padding: 0 6px;
  border-radius: 999px;
  background: rgba(0, 0, 0, 0.6);
  font-size: 10.5px;
  font-weight: 800;
  line-height: 20px;
  text-align: center;
  color: #fff;
}
.ms-card__here,
.ms-card__tag {
  position: absolute;
  top: 6px;
  right: 6px;
  height: 18px;
  padding: 0 7px;
  border-radius: 999px;
  font-size: 9.5px;
  font-weight: 800;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  line-height: 18px;
}
.ms-card__here { background: #f59e0b; color: #1a1205; }
.ms-card__tag { background: rgba(0, 0, 0, 0.6); color: rgba(255, 255, 255, 0.85); }
.ms-card__grip {
  position: absolute;
  top: 32px;
  left: 6px;
  width: 22px;
  height: 22px;
  display: grid;
  place-items: center;
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.55);
  color: rgba(255, 255, 255, 0.85);
  opacity: 0;
  transition: opacity 0.15s;
  pointer-events: none;
}
.ms-card:hover .ms-card__grip { opacity: 1; }
@media (hover: none) { .ms-card__grip { opacity: 0.8; } }

.ms-card__bar {
  display: flex;
  align-items: center;
  gap: 4px;
  height: 34px;
  padding: 0 4px 0 10px;
}
.ms-card__name {
  flex: 1;
  min-width: 0;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  font-size: 12.5px;
  font-weight: 600;
  color: rgba(255, 255, 255, 0.88);
}
.ms-card__input {
  flex: 1;
  min-width: 0;
  height: 26px;
  padding: 0 8px;
  border-radius: 7px;
  border: 1px solid rgba(59, 130, 246, 0.6);
  background: rgba(255, 255, 255, 0.06);
  color: #fff;
  font-size: 12.5px;
  outline: none;
  cursor: text;
  user-select: text;
}
.ms-card__more {
  flex: none;
  width: 28px;
  height: 28px;
  display: grid;
  place-items: center;
  border-radius: 8px;
  border: none;
  background: transparent;
  color: rgba(255, 255, 255, 0.6);
  cursor: pointer;
}
.ms-card__more:hover,
.ms-card__more--on { background: rgba(255, 255, 255, 0.1); color: #fff; }

.ms-menu {
  position: fixed;
  z-index: 2;
  width: 232px;
  padding: 5px;
  border-radius: 12px;
  background: rgba(18, 20, 30, 0.98);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 16px 40px rgba(0, 0, 0, 0.5);
}
.ms-menu__item {
  display: block;
  width: 100%;
  padding: 8px 10px;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: rgba(255, 255, 255, 0.88);
  font-size: 12.5px;
  font-weight: 600;
  text-align: left;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.ms-menu__item:hover:not(:disabled) { background: rgba(255, 255, 255, 0.08); }
.ms-menu__item:disabled { opacity: 0.35; cursor: default; }
.ms-menu__sep { height: 1px; margin: 4px 6px; background: rgba(255, 255, 255, 0.08); }

.ms-fade-enter-active, .ms-fade-leave-active { transition: opacity 0.2s ease; }
.ms-fade-enter-active .ms-panel, .ms-fade-leave-active .ms-panel { transition: transform 0.2s ease; }
.ms-fade-enter-from, .ms-fade-leave-to { opacity: 0; }
.ms-fade-enter-from .ms-panel, .ms-fade-leave-to .ms-panel { transform: translateY(10px) scale(0.985); }

@media (max-width: 640px) {
  .ms-overlay { padding: 0; align-items: stretch; }
  .ms-panel { border-radius: 0; max-height: none; }
  .ms-head { padding: 14px 14px 12px; flex-wrap: wrap; }
  .ms-body { padding: 12px 12px 20px; }
  .ms-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); gap: 8px; }
}
</style>
