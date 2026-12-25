<template>
  <div style="display: contents;">
    <Transition name="glass-dock">
      <div
        v-if="isMounted && visible && (items.length || showAdd)"
        ref="dockEl"
        class="glass-dock-container pointer-events-none"
        :class="[isCollapsed ? 'glass-dock-container--collapsed' : '', dense ? 'glass-dock-container--dense' : '']"
        :style="{
          bottom: `${bottomPx}px`,
          maxWidth: `calc(100vw - ${edgeInsetPx}px)`,
        }"
      >
        <!-- Navigation Controls: Prev, Collapse, Next. With a header (floor
             tabs) a floor may list a single scene, but the dock still needs
             its collapse button. -->
        <div
          v-if="showControls && (items.length > 1 || $slots.header)"
          class="glass-dock__controls pointer-events-auto"
        >
          <button
            class="glass-dock__ctrl-btn"
            aria-label="Previous scene"
            @click="navigateLeft"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="m15 18-6-6 6-6"/>
            </svg>
          </button>
          
          <button
            v-if="collapsible"
            class="glass-dock__ctrl-btn glass-dock__ctrl-btn--collapse"
            aria-label="Hide scenes"
            @click="isCollapsed = true"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="m6 9 6 6 6-6"/>
            </svg>
          </button>
          
          <button
            class="glass-dock__ctrl-btn"
            aria-label="Next scene"
            @click="navigateRight"
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
              <path d="m9 18 6-6-6-6"/>
            </svg>
          </button>

          <!-- Editor only: every scene in one grid, to reorder a long tour. -->
          <button
            v-if="manageable"
            class="glass-dock__ctrl-btn glass-dock__ctrl-btn--manage"
            aria-label="Manage scenes"
            title="See all scenes to reorder and rename them"
            @click="emit('manage')"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
              <rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>
            </svg>
            <span>Manage</span>
          </button>
        </div>

        <div
          class="glass-dock pointer-events-auto"
          :class="[glassClass, paddedClass, isSoloAdd ? 'glass-dock--solo' : '', $slots.header ? 'glass-dock--with-header' : '']"
          role="navigation"
          aria-label="Scene navigation"
        >
          <!-- Dense (phones): how many scenes there are, and a fold button. -->
          <div v-if="dense && items.length > 1" class="glass-dock__summary">
            <span class="glass-dock__summaryText">
              {{ sceneIndex >= 0 ? `${sceneIndex + 1} of ${sceneItems.length}` : `${sceneItems.length}` }} scenes<template v-if="canRight"> · swipe for more</template>
            </span>
            <button
              v-if="collapsible"
              type="button"
              class="glass-dock__summaryFold"
              aria-label="Hide scenes"
              @click="isCollapsed = true"
            >
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>
            </button>
          </div>
          <!-- Optional row above the thumbnails (the public viewer's floor tabs). -->
          <div v-if="$slots.header" class="glass-dock__header" :style="{ maxWidth: `min(${maxStripVw}vw, ${maxStripPx}px)` }">
            <slot name="header" />
          </div>
          <!-- Strip scrolls; the way back ("All rooms") and "Add scene" sit
               outside it, so they stay put. -->
          <div v-if="items.length" class="glass-dock__row">
            <button
              v-if="backItem"
              ref="backEl"
              type="button"
              class="glass-dock__item glass-dock__item--back"
              :class="{ 'glass-dock__item--backLow': sections.some(s => s.label !== null) }"
              :aria-label="backItem.ariaLabel || backItem.label"
              @click="emit('select', backItem.id)"
              @wheel="onStripWheel"
            >
              <span class="glass-dock__thumb">
                <span class="glass-dock__thumbFallback glass-dock__thumbBack" aria-hidden="true">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>
                </span>
              </span>
              <span class="glass-dock__label" :title="backItem.label">{{ backItem.label }}</span>
            </button>
          <div ref="stripEl" class="glass-dock__strip" :class="{ 'glass-dock__strip--fadeL': dense && canLeft, 'glass-dock__strip--fadeR': dense && canRight }" :style="{ maxWidth: stripMaxWidth }" @scroll.passive="updateEdges">
            <!-- One section per category when `branches` is on: the category
                 name is the branch, a line runs over its scenes, and a stem
                 drops to each card. The name sticks to the strip's left edge
                 while that category scrolls past. Otherwise one bare section. -->
            <div
              v-for="sec in sections"
              :key="sec.key"
              class="glass-dock__section"
              :class="{ 'glass-dock__section--branch': sec.label !== null, 'glass-dock__section--bare': sec.label === null && sections.length > 1 }"
            >
            <div v-if="sec.label !== null" class="glass-dock__branch">
              <component
                :is="combinable && sec.key !== '__none' ? 'button' : 'span'"
                class="glass-dock__branchLabel"
                :class="{
                  'glass-dock__branchLabel--drop': dropTarget?.kind === 'group' && dropTarget.key === sec.key,
                  'glass-dock__branchLabel--btn': combinable && sec.key !== '__none',
                }"
                :type="combinable && sec.key !== '__none' ? 'button' : undefined"
                :data-dock-group="sec.key"
                :title="combinable && sec.key !== '__none' ? `${sec.label} — click to rename` : sec.label"
                @click="combinable && sec.key !== '__none' && emit('rename-group', sec.key)"
              >
                <span class="glass-dock__branchName">{{ sec.label }}</span><span class="glass-dock__branchCount">{{ sec.items.length }}</span>
              </component>
            </div>
            <div class="glass-dock__sectionItems" data-dock-section>
            <button
              v-for="item in sec.items"
              :key="item.id"
              class="glass-dock__item"
              :data-dock-id="item.id"
              :class="[
                item.id === activeId ? 'glass-dock__item--active' : '',
                item.badge === 'warn' ? 'glass-dock__item--warn' : '',
                item.kind === 'group' ? 'glass-dock__item--group' : '',
                dropTarget?.kind === 'item' && dropTarget.key === item.id ? 'glass-dock__item--drop' : '',
              ]"
              :aria-current="item.id === activeId ? 'true' : 'false'"
              :aria-label="item.tooltip ? `${item.label} — ${item.tooltip}` : item.label"
              :title="item.tooltip || undefined"
              @click="emit('select', item.id)"
              @contextmenu.prevent="emit('context', item.id)"
            >
              <span class="glass-dock__thumb">
                <span class="glass-dock__thumbNav" aria-hidden="true">
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                    <path d="M3 11.5 21 3l-8.5 18-1.8-7.7z" />
                  </svg>
                </span>
                <NuxtImg
                  v-if="item.imageUrl && !failedThumbUrls.has(item.imageUrl)"
                  :src="item.imageUrl"
                  :alt="''"
                  class="glass-dock__thumbImg"
                  width="108"
                  height="58"
                  format="webp"
                  quality="80"
                  loading="lazy"
                  decoding="async"
                  draggable="false"
                  @load="onThumbLoad(item.imageUrl)"
                  @error="onThumbError(item.imageUrl)"
                />
                <span
                  v-if="item.imageUrl && !failedThumbUrls.has(item.imageUrl) && !loadedThumbUrls.has(item.imageUrl)"
                  class="glass-dock__thumbLoading"
                  aria-hidden="true"
                />
                <!-- A short tag on the photo (e.g. "Guided": a guided-visit-only scene). -->
                <span v-if="item.tag" class="glass-dock__tag" aria-hidden="true">
                  <svg width="7" height="7" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l11-7z"/></svg>
                  {{ item.tag }}
                </span>
                <span v-if="item.kind === 'group' && item.count" class="glass-dock__count" aria-hidden="true">
                  <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><rect x="3" y="7" width="14" height="14" rx="2"/><path d="M7 3h14v14"/></svg>
                  {{ item.count }}
                </span>
                <span
                  v-if="!item.imageUrl || failedThumbUrls.has(item.imageUrl)"
                  class="glass-dock__thumbFallback"
                  aria-hidden="true"
                >
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6">
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                </span>
              </span>

              <span class="glass-dock__label" :title="item.label">
                {{ item.label }}
              </span>

              <span
                v-if="dropTarget?.kind === 'item' && dropTarget.key === item.id"
                class="glass-dock__dropHint"
                aria-hidden="true"
              >{{ item.group ? `Add to ${item.group}` : 'New category' }}</span>

              <span
                v-if="item.badge"
                class="glass-dock__badge"
                :class="item.badge === 'failed' ? 'glass-dock__badge--failed' : item.badge === 'warn' ? 'glass-dock__badge--warn' : ''"
                aria-hidden="true"
              />
            </button>
            </div>
            </div>
          </div>
            <button
              v-if="showAdd"
              ref="addEl"
              class="glass-dock__item glass-dock__item--add"
              data-dock-item="true"
              :disabled="addDisabled"
              aria-label="Add scene"
              @click="emit('add')"
            >
              <span class="glass-dock__thumb glass-dock__thumb--dashed">
                <svg
                  v-if="!addDisabled"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.8"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="glass-dock__addIcon"
                  aria-hidden="true"
                >
                  <line x1="12" y1="5" x2="12" y2="19" />
                  <line x1="5" y1="12" x2="19" y2="12" />
                </svg>
                <span v-else class="glass-dock__spinner" aria-hidden="true" />
              </span>
              <span class="glass-dock__label">{{ addDisabled ? 'Adding…' : 'Add scene' }}</span>
            </button>
          </div>

          <button
            v-else-if="showAdd"
            class="glass-dock__soloAdd"
            :disabled="addDisabled"
            aria-label="Add scene"
            @click="emit('add')"
          >
            <span class="glass-dock__soloThumb">
              <svg
                v-if="!addDisabled"
                width="18"
                height="18"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.8"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="glass-dock__addIcon"
                aria-hidden="true"
              >
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
              <span v-else class="glass-dock__spinner" aria-hidden="true" />
            </span>
          </button>
        </div>
      </div>
    </Transition>

    <!-- Expand Button -->
    <Transition name="fade-smooth">
      <button
        v-if="isCollapsed && visible"
        class="glass-dock-expand-trigger dock-glass pointer-events-auto fixed left-1/2 -translate-x-1/2 z-30"
        :class="{ 'glass-dock-expand-trigger--label': !!collapsedLabel }"
        :style="{ bottom: `${bottomPx}px` }"
        :aria-label="collapsedLabel ? `Show scenes — ${collapsedLabel}` : 'Show scenes'"
        @click="isCollapsed = false"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round">
          <path d="m18 15-6-6-6 6"/>
        </svg>
        <span v-if="collapsedLabel" class="glass-dock-expand-trigger__text">{{ collapsedLabel }}</span>
      </button>
    </Transition>
  </div>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref, watch, onBeforeUnmount, nextTick } from 'vue'
import Sortable from 'sortablejs'

type DockItem = {
  id: string
  label: string
  imageUrl?: string | null
  ariaLabel?: string
  badge?: 'loading' | 'failed' | 'warn' | null
  tooltip?: string | null
  /** A short word on the photo's corner, e.g. "Guided". */
  tag?: string | null
  /** 'group' = a category folder (shows a shot count); 'back' = leave the folder. */
  kind?: 'group' | 'back'
  count?: number
  /** Category name; with `branches`, the dock groups cards under it. */
  group?: string | null
}

const props = withDefaults(defineProps<{
  items: DockItem[]
  activeId?: string
  showAdd?: boolean
  addDisabled?: boolean
  sortable?: boolean
  glassClass?: string
  bottomPx?: number
  edgeInsetPx?: number
  maxStripVw?: number
  maxStripPx?: number
  maxScale?: number
  sigmaPx?: number
  liftPx?: number
  collapsed?: boolean
  showControls?: boolean
  /** Smaller cards with two-line labels on phones (the public tour). */
  dense?: boolean
  /** Shown next to the chevron while collapsed (e.g. the current floor). */
  collapsedLabel?: string
  /** Group cards under their category name (the editor dock). */
  branches?: boolean
  /**
   * Drag a card onto the middle of another card (or onto a category name) to
   * put them in one category. Dropping near a card's left or right edge still
   * reorders, as before.
   */
  combinable?: boolean
  /** False: the strip always stays open (no hide button). */
  collapsible?: boolean
  /**
   * With `branches`: the name over cards that have no category. null = no
   * branch for them (the viewer's back card sits beside the open folder).
   */
  ungroupedLabel?: string | null
  /** Show a "Manage" control beside prev/next that emits `manage`. */
  manageable?: boolean
}>(), {
  activeId: '',
  showAdd: false,
  addDisabled: false,
  sortable: true,
  glassClass: 'dock-glass',
  bottomPx: 20,
  edgeInsetPx: 20,
  maxStripVw: 74,
  maxStripPx: 820,
  maxScale: 1.55,
  sigmaPx: 86,
  liftPx: 12,
  collapsed: undefined,
  showControls: true,
  dense: false,
  collapsedLabel: '',
  branches: false,
  combinable: false,
  collapsible: true,
  ungroupedLabel: 'No category',
})

const emit = defineEmits<{
  (e: 'select', id: string): void
  (e: 'add'): void
  (e: 'reorder', ids: string[]): void
  /** The "Manage" control (shown with `manageable`). */
  (e: 'manage'): void
  (e: 'context', id: string): void
  (e: 'update:collapsed', value: boolean): void
  /** Card `dragId` dropped onto card `targetId`, or onto category `group` (null = "No category"). */
  (e: 'combine', payload: { dragId: string; targetId?: string; group?: string | null }): void
  (e: 'rename-group', group: string): void
}>()

const visible = ref(false)
const isCollapsedLocal = ref(false)
const isMounted = ref(false)

const isCollapsed = computed({
  get() {
    if (!props.collapsible) return false
    return props.collapsed !== undefined ? props.collapsed : isCollapsedLocal.value
  },
  set(val) {
    if (props.collapsed !== undefined) {
      emit('update:collapsed', val)
    } else {
      isCollapsedLocal.value = val
    }
  }
})

onMounted(() => { 
  isMounted.value = true
  visible.value = true 
})

const dockEl = ref<HTMLElement | null>(null)
const stripEl = ref<HTMLElement | null>(null)
let sortableInstances: Sortable[] = []
const loadedThumbUrls = reactive(new Set<string>())
const failedThumbUrls = reactive(new Set<string>())

watch(() => props.items, (items) => {
  const live = new Set(items.map((i) => i.imageUrl).filter(Boolean) as string[])
  for (const url of loadedThumbUrls) { if (!live.has(url)) loadedThumbUrls.delete(url) }
  for (const url of failedThumbUrls) { if (!live.has(url)) failedThumbUrls.delete(url) }
})

// Keep the active card centred: when it changes (smooth), and when the cards
// themselves change — a floor / Showroom / Interiors tab, a folder opened or
// closed — straight away, so the new strip opens on "you are here" instead of
// wherever the previous one was scrolled. Not in this strip → start at the
// beginning. Keyed on the set of ids, so reordering cards doesn't jump.
const itemSetKey = computed(() => props.items.map(i => i.id).sort().join('|'))
function centreActive(id: string, behavior: ScrollBehavior) {
  nextTick(() => {
    const strip = stripEl.value
    if (!strip) return
    const activeBtn = id ? strip.querySelector(`[data-dock-id="${CSS.escape(id)}"]`) as HTMLElement | null : null
    if (!activeBtn) {
      if (behavior === 'auto') strip.scrollTo({ left: 0, behavior })
      return
    }
    // Manual scrollBy instead of scrollIntoView: scrollIntoView walks up the
    // scroll-ancestor chain, which includes the parent document when this
    // dock is rendered inside an embedded iframe, causing the host page to
    // scroll. scrollBy is confined to this element.
    const stripRect = strip.getBoundingClientRect()
    const btnRect = activeBtn.getBoundingClientRect()
    const offset = (btnRect.left + btnRect.width / 2) - (stripRect.left + stripRect.width / 2)
    strip.scrollBy({ left: offset, behavior })
  })
}
// One watcher, so a scene change that also swaps the cards scrolls once.
watch([() => props.activeId, itemSetKey], ([id, key], prev) => {
  centreActive(id, prev && prev[1] === key ? 'smooth' : 'auto')
}, { immediate: true })
// The strip appears again after being collapsed: open on the active card.
watch(stripEl, (el) => { if (el) centreActive(props.activeId, 'auto'); nextTick(updateEdges) })

// Dense: fade an edge while there are more cards that way, so a strip showing
// three cards tells the visitor there are more.
const canLeft = ref(false)
const canRight = ref(false)
function updateEdges() {
  const el = stripEl.value
  if (!el) { canLeft.value = canRight.value = false; return }
  canLeft.value = el.scrollLeft > 4
  canRight.value = el.scrollLeft + el.clientWidth < el.scrollWidth - 4
}
watch(itemSetKey, () => nextTick(updateEdges))

/** The way out of an open folder: fixed at the left, never scrolls away. */
const backItem = computed(() => props.items.find(i => i.kind === 'back') ?? null)
/** The cards inside the scrolling strip. */
const sceneItems = computed(() => props.items.filter(i => i.kind !== 'back'))

type DockSection = { key: string; label: string | null; items: DockItem[] }

// Categories in order of their first scene; each keeps its scenes in tour
// order. Scenes without a category get their own "No category" branch, but
// only when some other scene has one — otherwise the strip stays flat.
const sections = computed<DockSection[]>(() => {
  if (!props.branches || !sceneItems.value.some(i => i.group)) {
    return [{ key: '__all', label: null, items: sceneItems.value }]
  }
  const byKey = new Map<string, DockSection>()
  for (const item of sceneItems.value) {
    const key = item.group || '__none'
    let sec = byKey.get(key)
    if (!sec) {
      sec = { key, label: item.group || props.ungroupedLabel, items: [] }
      byKey.set(key, sec)
    }
    sec.items.push(item)
  }
  return [...byKey.values()]
})

/** Items in on-screen order, so prev/next walk the strip left to right. */
const orderedItems = computed(() => [...(backItem.value ? [backItem.value] : []), ...sections.value.flatMap(s => s.items)])

const activeIndex = computed(() => {
  if (!props.activeId) return -1
  return orderedItems.value.findIndex(item => item.id === props.activeId)
})

/** Position among the scenes alone, without the back card. */
const sceneIndex = computed(() => backItem.value && activeIndex.value >= 0 ? activeIndex.value - 1 : activeIndex.value)

function navigateLeft() {
  const items = orderedItems.value
  if (items.length <= 1) return
  const prevIndex = activeIndex.value > 0 ? activeIndex.value - 1 : items.length - 1
  const prevItem = items[prevIndex]
  if (prevItem) {
    emit('select', prevItem.id)
  }
}

function navigateRight() {
  const items = orderedItems.value
  if (items.length <= 1) return
  const nextIndex = activeIndex.value < items.length - 1 ? activeIndex.value + 1 : 0
  const nextItem = items[nextIndex]
  if (nextItem) {
    emit('select', nextItem.id)
  }
}

function onThumbLoad(url: string | null | undefined) {
  if (!url) return
  loadedThumbUrls.add(url)
  failedThumbUrls.delete(url)
}

function onThumbError(url: string | null | undefined) {
  if (!url) return
  failedThumbUrls.add(url)
}

// ── Touch-scroll the strip on mobile (PSV intercepts touch events, so we
//    manually handle horizontal swipes and stop their propagation) ──────────
let touchStartX = 0
let touchStartY = 0
let touchStartScrollLeft = 0
let touchScrolling = false

function onStripTouchStart(e: TouchEvent) {
  if (!stripEl.value) return
  touchStartX = e.touches[0].clientX
  touchStartY = e.touches[0].clientY
  touchStartScrollLeft = stripEl.value.scrollLeft
  touchScrolling = false
}

function onStripTouchMove(e: TouchEvent) {
  if (!stripEl.value) return
  const dx = touchStartX - e.touches[0].clientX
  const dy = touchStartY - e.touches[0].clientY
  const absDx = Math.abs(dx)
  const absDy = Math.abs(dy)
  // Wait until gesture is clear enough to classify
  if (!touchScrolling && absDx < 5 && absDy < 5) return
  // Vertical dominance — let the panorama handle it
  if (!touchScrolling && absDy > absDx) return
  touchScrolling = true
  e.stopPropagation()
  e.preventDefault()
  stripEl.value.scrollLeft = touchStartScrollLeft + dx
}

function onStripTouchEnd() {
  touchScrolling = false
}

function onStripWheel(e: WheelEvent) {
  if (!stripEl.value) return
  e.stopPropagation()
  e.preventDefault()
  // deltaX for horizontal trackpad swipe; fall back to deltaY for scroll wheel
  stripEl.value.scrollLeft += e.deltaX || e.deltaY
}

watch(stripEl, (el, oldEl) => {
  if (oldEl) {
    oldEl.removeEventListener('touchstart', onStripTouchStart)
    oldEl.removeEventListener('touchmove', onStripTouchMove)
    oldEl.removeEventListener('touchend', onStripTouchEnd)
    oldEl.removeEventListener('wheel', onStripWheel)
  }
  if (el) {
    el.addEventListener('touchstart', onStripTouchStart, { passive: true })
    el.addEventListener('touchmove', onStripTouchMove, { passive: false })
    el.addEventListener('touchend', onStripTouchEnd, { passive: true })
    el.addEventListener('wheel', onStripWheel, { passive: false })
  }
}, { immediate: true })

// One Sortable per section: cards reorder within their category (dragging
// one across would silently change its category). Rebuilt when the sections
// themselves change; Sortable follows cards added/removed inside a section.
function destroySortables() {
  for (const s of sortableInstances) s.destroy()
  sortableInstances = []
}

// ── Drop into a category (combinable) ────────────────────────────────────
// Reorder and combine never compete for the same spot on a card:
//  • Sortable only reorders when the pointer is in the outer quarter of a card
//    on either side (invertSwap), so the card slides out of the way there.
//  • Resting the pointer on the middle half of a card for COMBINE_DWELL_MS
//    (or anywhere on a card of another category, or on a category name) arms
//    "drop into": the card lights up and says what will happen.
// Releasing while armed puts the card back where it started and emits
// `combine`; otherwise it is an ordinary reorder.
const COMBINE_DWELL_MS = 280
type DropTarget = { kind: 'item' | 'group'; key: string }
const dropTarget = ref<DropTarget | null>(null)
let dragId: string | null = null
let dragGroupKey: string | null = null
let pending: { t: DropTarget; timer: ReturnType<typeof setTimeout> } | null = null

function groupKeyOf(id: string): string {
  const it = props.items.find(i => i.id === id)
  return it?.group || '__none'
}

function hitTarget(x: number, y: number): DropTarget | null {
  const strip = stripEl.value
  if (!strip || !dragId) return null
  const sr = strip.getBoundingClientRect()
  if (x < sr.left || x > sr.right || y < sr.top - 40 || y > sr.bottom) return null
  for (const el of strip.querySelectorAll<HTMLElement>('[data-dock-group]')) {
    const r = el.getBoundingClientRect()
    if (x >= r.left - 6 && x <= r.right + 6 && y >= r.top - 6 && y <= r.bottom + 6) {
      const key = el.dataset.dockGroup!
      return key === dragGroupKey ? null : { kind: 'group', key }
    }
  }
  for (const el of strip.querySelectorAll<HTMLElement>('[data-dock-id]')) {
    const id = el.dataset.dockId!
    if (id === dragId || el.classList.contains('sortable-fallback')) continue
    const r = el.getBoundingClientRect()
    if (x < r.left || x > r.right || y < r.top || y > r.bottom) continue
    const sameSection = groupKeyOf(id) === dragGroupKey
    // Same category: the whole card can't take it (they're already together)
    // unless the tour has no categories yet, where the middle starts one.
    if (sameSection && dragGroupKey !== '__none') return null
    if (sameSection) {
      const inner = r.width * 0.25
      if (x < r.left + inner || x > r.right - inner) return null
    }
    return { kind: 'item', key: id }
  }
  return null
}

// While a drop is armed the dragged card (on <body>) shrinks so the target and
// its "New category" / "Add to …" label show through.
watch(dropTarget, (t) => { if (typeof document !== 'undefined') document.body.classList.toggle('glass-dock-combining', !!t) })

function clearPending() {
  if (pending) clearTimeout(pending.timer)
  pending = null
}

function onDragPointer(e: Event) {
  const p = (e as TouchEvent).touches?.[0] ?? (e as PointerEvent)
  if (p?.clientX === undefined) return
  const t = hitTarget(p.clientX, p.clientY)
  const same = (a: DropTarget | null, b: DropTarget | null) => !!a && !!b && a.kind === b.kind && a.key === b.key
  if (!t) { clearPending(); dropTarget.value = null; return }
  if (same(t, dropTarget.value) || same(t, pending?.t ?? null)) return
  clearPending()
  dropTarget.value = null
  pending = { t, timer: setTimeout(() => { dropTarget.value = t; pending = null }, COMBINE_DWELL_MS) }
}

const POINTER_EVENTS = ['pointermove', 'mousemove', 'touchmove'] as const
function startCombineTracking(id: string) {
  dragId = id
  dragGroupKey = groupKeyOf(id)
  for (const ev of POINTER_EVENTS) document.addEventListener(ev, onDragPointer, { capture: true, passive: true })
}
function stopCombineTracking() {
  for (const ev of POINTER_EVENTS) document.removeEventListener(ev, onDragPointer, { capture: true } as any)
  clearPending()
  const t = dropTarget.value
  dropTarget.value = null
  const id = dragId
  dragId = null
  dragGroupKey = null
  return t && id ? { t, id } : null
}

function initSortables() {
  destroySortables()
  const strip = stripEl.value
  if (!strip || !props.sortable) return
  strip.querySelectorAll<HTMLElement>('[data-dock-section]').forEach((el) => {
    sortableInstances.push(Sortable.create(el, {
      animation: 150,
      draggable: '.glass-dock__item',
      ...(props.combinable
        ? {
            // Pointer-driven drag everywhere (not native HTML5 DnD), so the
            // pointer can be tracked for "drop into" on desktop and touch alike.
            forceFallback: true,
            fallbackOnBody: true,
            fallbackTolerance: 4,
            fallbackClass: 'glass-dock__item--ghost',
            ghostClass: 'glass-dock__item--placeholder',
            invertSwap: true,
            invertedSwapThreshold: 0.5,
            onStart: (evt: { item: HTMLElement }) => {
              const id = evt.item.getAttribute('data-dock-id')
              if (id) startCombineTracking(id)
            },
          }
        : {}),
      onEnd: (evt) => {
        const combined = props.combinable ? stopCombineTracking() : null
        if (combined) {
          // Undo any slide Sortable made on the way, then hand over to the parent.
          if (evt.oldIndex !== undefined && evt.newIndex !== undefined && evt.oldIndex !== evt.newIndex) {
            const from = evt.from
            from.removeChild(evt.item)
            from.insertBefore(evt.item, from.children[evt.oldIndex] ?? null)
          }
          const { t, id } = combined
          if (t.kind === 'item') emit('combine', { dragId: id, targetId: t.key })
          else emit('combine', { dragId: id, group: t.key === '__none' ? null : t.key })
          return
        }
        if (evt.oldIndex === undefined || evt.newIndex === undefined || evt.oldIndex === evt.newIndex) return

        // Read the new order from the DOM Sortable just rearranged...
        const currentDOMIds = Array.from(strip.querySelectorAll('[data-dock-id]'))
          .map(node => node.getAttribute('data-dock-id'))
          .filter(Boolean) as string[]

        // ...then put the card back and let the parent's data decide. Left moved,
        // the card showed in its new place even when the parent refused or failed
        // to save the order (e.g. scenes still uploading), so the dock and the
        // rest of the editor (hotspot room picker) disagreed about the order.
        const from = evt.from
        from.removeChild(evt.item)
        from.insertBefore(evt.item, from.children[evt.oldIndex] ?? null)

        if (currentDOMIds.length === props.items.length) {
          emit('reorder', currentDOMIds)
        }
      }
    }))
  })
}

const sectionKeys = computed(() => sections.value.map(s => s.key).join('|'))
watch([stripEl, sectionKeys], () => nextTick(initSortables))

onBeforeUnmount(() => {
  if (dragId) stopCombineTracking()
  destroySortables()
  if (stripEl.value) {
    stripEl.value.removeEventListener('touchstart', onStripTouchStart)
    stripEl.value.removeEventListener('touchmove', onStripTouchMove)
    stripEl.value.removeEventListener('touchend', onStripTouchEnd)
    stripEl.value.removeEventListener('wheel', onStripWheel)
  }
})

const paddedClass = computed(() => 'glass-dock--padded')
const isSoloAdd = computed(() => props.showAdd && props.items.length === 0)

// The strip is as wide as a whole number of cards, so the last visible card
// is never cut off. maxStripPx caps the strip; maxStripVw caps the strip plus
// the fixed "All rooms" and "Add scene" cards, so the dock stays on screen. Before the first
// measurement (and with no cards) the plain CSS cap is used.
const addEl = ref<HTMLElement | null>(null)
const backEl = ref<HTMLElement | null>(null)
const fittedStripPx = ref<number | null>(null)
const stripMaxWidth = computed(() => fittedStripPx.value != null
  ? `${fittedStripPx.value}px`
  : `min(${props.maxStripVw}vw, ${props.maxStripPx}px)`)

function fitStrip() {
  const strip = stripEl.value
  const card = strip?.querySelector<HTMLElement>('[data-dock-id]')
  if (!strip || !card) { fittedStripPx.value = null; return }
  const cardW = card.offsetWidth
  const gap = parseFloat(getComputedStyle(card.parentElement!).columnGap) || 0
  const row = strip.parentElement
  const rowGap = row ? parseFloat(getComputedStyle(row).columnGap) || 0 : 0
  const fixedW = [backEl.value, addEl.value].reduce((w, el) => w + (el ? el.offsetWidth + rowGap : 0), 0)
  const budget = Math.min(window.innerWidth * props.maxStripVw / 100 - fixedW, props.maxStripPx - (backEl.value ? backEl.value.offsetWidth + rowGap : 0))
  const n = Math.max(1, Math.floor((budget + gap) / (cardW + gap)))
  fittedStripPx.value = n * cardW + (n - 1) * gap
}

let fitRaf = 0
function scheduleFit() {
  cancelAnimationFrame(fitRaf)
  fitRaf = requestAnimationFrame(fitStrip)
}
watch([stripEl, addEl, backEl, () => props.items.length, () => props.showAdd, () => props.maxStripVw, () => props.maxStripPx], () => nextTick(scheduleFit))
onMounted(() => window.addEventListener('resize', scheduleFit, { passive: true }))
onMounted(() => { window.addEventListener('resize', updateEdges, { passive: true }); setTimeout(updateEdges, 400) })
onBeforeUnmount(() => window.removeEventListener('resize', updateEdges))
onBeforeUnmount(() => {
  window.removeEventListener('resize', scheduleFit)
  cancelAnimationFrame(fitRaf)
})
</script>

<style scoped>
.glass-dock-enter-active { transition: opacity 180ms ease, transform 180ms ease; }
.glass-dock-enter-from   { opacity: 0; transform: translate(-50%, 8px); }
.glass-dock-leave-active { transition: opacity 140ms ease, transform 140ms ease; }
.glass-dock-leave-to     { opacity: 0; transform: translate(-50%, 8px); }

.glass-dock-container {
  position: fixed;
  left: 50%;
  transform: translateX(-50%);
  z-index: 30;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  transition: transform 0.38s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.38s ease;
}

/* Open dock sits above the panorama's hotspot layer (.psv-markers, z-index 35
   in PsvViewer.vue), so a hotspot low on the screen slides under the dock
   instead of covering its cards. Below the VR layer (40). Collapsed, it's off
   screen and keeps 30. */
.glass-dock-container:not(.glass-dock-container--collapsed) {
  z-index: 38;
}

.glass-dock-container--collapsed {
  transform: translate(-50%, calc(100% + 60px)) !important;
  opacity: 0 !important;
  pointer-events: none !important;
  /* Gone once faded: no taps, no keyboard focus. The public viewer on phones
     folds it with only a short drop (it stays over the scene), and its
     pointer-events-auto parts kept catching touches while invisible, so
     swipes there scrolled the hidden strip instead of turning the view. */
  visibility: hidden;
  transition: transform 0.38s cubic-bezier(0.4, 0, 0.2, 1), opacity 0.38s ease, visibility 0s linear 0.38s;
}
.glass-dock-container--collapsed :deep(*) { pointer-events: none !important; }

.glass-dock__controls {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 12px;
  margin-bottom: 2px;
}

.glass-dock__ctrl-btn {
  height: 32px;
  width: 52px;
  border-radius: 999px;
  background: rgba(15, 18, 28, 0.65);
  backdrop-filter: blur(20px) saturate(120%);
  -webkit-backdrop-filter: blur(20px) saturate(120%);
  border: 1px solid rgba(255, 255, 255, 0.08);
  box-shadow: 0 4px 15px rgba(0, 0, 0, 0.25), inset 0 1px 0 rgba(255, 255, 255, 0.05);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255, 255, 255, 0.65);
  cursor: pointer;
  transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
  padding: 0;
}

.glass-dock__ctrl-btn--manage {
  width: auto;
  gap: 6px;
  padding: 0 13px;
  font-size: 11.5px;
  font-weight: 700;
}

.glass-dock__ctrl-btn:hover {
  background: rgba(255, 255, 255, 0.12);
  color: rgba(255, 255, 255, 0.95);
  border-color: rgba(255, 255, 255, 0.18);
  transform: translateY(-1px);
}

.glass-dock__ctrl-btn:active {
  transform: translateY(1px);
}

.glass-dock__ctrl-btn:disabled {
  opacity: 0.3;
  cursor: not-allowed;
  transform: none;
}

.glass-dock {
  display: inline-flex;
  align-items: center;
  gap: 10px;
  border-radius: 18px;
}

.dock-glass {
  background: rgba(10, 12, 20, 0.4);
  backdrop-filter: blur(20px) saturate(120%);
  -webkit-backdrop-filter: blur(20px) saturate(120%);
  border: 1px solid rgba(255, 255, 255, 0.12);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.08);
}

.glass-dock--padded {
  padding: 8px;
}

@media (min-width: 640px) {
  .glass-dock--padded {
    padding: 14px;
  }
}

.glass-dock--with-header {
  flex-direction: column;
  align-items: stretch;
  gap: 8px;
}

.glass-dock__header {
  min-width: 0;
}

.glass-dock--solo {
  padding: 10px;
  border-radius: 18px;
}

@media (min-width: 640px) {
  .glass-dock--solo {
    padding: 12px;
  }
}

.glass-dock__strip {
  display: flex;
  align-items: stretch;
  gap: 8px;
  overflow-x: auto;
  scrollbar-width: none;
  touch-action: pan-x;
  overscroll-behavior-x: contain;
  -webkit-overflow-scrolling: touch;
}

@media (min-width: 640px) {
  .glass-dock__strip {
    gap: 14px;
  }
}
.glass-dock__strip::-webkit-scrollbar { display: none; }

/* ── Sections (category branches) ── */
.glass-dock__section {
  --item-w: 100px;
  display: flex;
  flex-direction: column;
  flex-shrink: 0;
}
.glass-dock__sectionItems {
  position: relative;
  display: flex;
  align-items: stretch;
  gap: 8px;
  flex: 1;
}
.glass-dock__section--branch + .glass-dock__section--branch {
  margin-left: 10px;
}
@media (min-width: 640px) {
  .glass-dock__section { --item-w: 136px; }
  .glass-dock__sectionItems { gap: 14px; }
  .glass-dock__section--branch + .glass-dock__section--branch { margin-left: 16px; }
}
.glass-dock__section--bare {
  justify-content: flex-end;
}
.glass-dock__section--bare .glass-dock__sectionItems {
  flex: none;
}
.glass-dock__branch {
  display: flex;
  padding-bottom: 6px;
}
.glass-dock__branchLabel {
  position: sticky;
  left: 0;
  z-index: 3;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  max-width: min(320px, 60vw);
  padding: 3px 10px;
  border-radius: 999px;
  background: rgba(15, 18, 28, 0.85);
  border: 1px solid rgba(255, 255, 255, 0.16);
  color: #fff;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.25;
}
/* Drop from the (sticky) name to the branch line, wherever it's scrolled. */
.glass-dock__branchLabel::after {
  content: "";
  position: absolute;
  top: 100%;
  left: 14px;
  width: 1px;
  height: 8px;
  background: rgba(255, 255, 255, 0.28);
}
.glass-dock__branchName {
  min-width: 0;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.glass-dock__branchCount {
  flex-shrink: 0;
  font-size: 10px;
  font-weight: 700;
  color: rgba(255, 255, 255, 0.5);
  font-variant-numeric: tabular-nums;
}
/* The branch: a line from under the name to the last card's centre... */
.glass-dock__section--branch .glass-dock__sectionItems {
  padding-top: 10px;
}
.glass-dock__section--branch .glass-dock__sectionItems::before {
  content: "";
  position: absolute;
  top: 0;
  left: 14px;
  right: calc(var(--item-w) / 2);
  height: 1px;
  background: rgba(255, 255, 255, 0.28);
  pointer-events: none;
}
/* ...and a stem down to each card. */
.glass-dock__section--branch .glass-dock__item::before {
  content: "";
  position: absolute;
  top: -11px;
  left: 50%;
  width: 1px;
  height: 10px;
  background: rgba(255, 255, 255, 0.28);
  pointer-events: none;
}
.glass-dock__section--branch .glass-dock__item--active::before {
  background: rgba(255, 255, 255, 0.7);
}

.glass-dock__item {
  --thumb-w: 80px;
  --thumb-h: 44px;
  width: 100px;
  min-width: 100px;
  max-width: 100px;
  position: relative;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 8px;
  padding: 8px 8px 10px;
  border-radius: 14px;
  background: transparent;
  border: 1px solid rgba(255,255,255,0.06);
  color: rgba(255,255,255,0.82);
  cursor: pointer;
  flex-shrink: 0;
  transform-origin: 50% 100%;
  will-change: auto;
  transition: background 140ms ease, border-color 140ms ease, box-shadow 140ms ease, color 140ms ease;
}

@media (min-width: 640px) {
  .glass-dock__item {
    --thumb-w: 108px;
    --thumb-h: 58px;
    width: 136px;
    min-width: 136px;
    max-width: 136px;
    padding: 12px 14px 14px;
    border-radius: 18px;
    gap: 10px;
  }
}

.glass-dock__item--add { align-self: flex-end; flex-shrink: 0; }

/* Strip + the fixed "Add scene" card. The line marks where the scroll ends. */
.glass-dock__row {
  display: flex;
  align-items: stretch;
  gap: 8px;
  min-width: 0;
}
.glass-dock__row > .glass-dock__item--add {
  position: relative;
  margin-left: 1px;
}
.glass-dock__row > .glass-dock__item--add::before {
  content: '';
  position: absolute;
  left: -5px;
  top: 14%;
  bottom: 14%;
  width: 1px;
  background: rgba(255, 255, 255, 0.1);
}
@media (min-width: 640px) {
  .glass-dock__row { gap: 14px; }
  .glass-dock__row > .glass-dock__item--add::before { left: -8px; }
}

.glass-dock__item:hover {
  background: rgba(255,255,255,0.04);
  border-color: rgba(255,255,255,0.12);
  color: #ffffff;
}

.glass-dock__item--active {
  background: rgba(255,255,255,0.06);
  border-color: rgba(255,255,255,0.18);
  box-shadow: 0 10px 24px rgba(0,0,0,0.15), inset 0 1px 0 rgba(255,255,255,0.05);
  color: #ffffff;
}

.glass-dock--solo .glass-dock__item--add {
  width: 100%;
  max-width: none;
}

.glass-dock--solo .glass-dock__thumb {
  width: 100%;
  height: 58px;
}

.glass-dock__thumb {
  width: var(--thumb-w);
  height: var(--thumb-h);
  border-radius: 8px;
  overflow: hidden;
  position: relative;
  background: rgba(255,255,255,0.03);
  box-shadow: inset 0 1px 4px rgba(0,0,0,0.25);
  border: 1px solid rgba(255,255,255,0.04);
  transition: transform 140ms ease, border-color 140ms ease;
}

@media (min-width: 640px) {
  .glass-dock__thumb {
    border-radius: 12px;
  }
}

.glass-dock__thumbNav {
  position: absolute;
  top: 4px;
  right: 4px;
  width: 16px;
  height: 16px;
  border-radius: 6px;
  background: rgba(10,12,20,0.65);
  backdrop-filter: blur(4px);
  border: 1px solid rgba(255,255,255,0.10);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.7);
  opacity: 0;
  transform: scale(0.85);
  transition: opacity 140ms ease, transform 140ms ease;
  z-index: 2;
}

.glass-dock__item:hover .glass-dock__thumbNav,
.glass-dock__item--active .glass-dock__thumbNav {
  opacity: 1;
  transform: none;
}

.glass-dock__thumb--dashed {
  border: 1px dashed rgba(255,255,255,0.25);
  display: flex;
  align-items: center;
  justify-content: center;
}

.glass-dock__thumbImg {
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}

.glass-dock__thumbLoading {
  position: absolute;
  inset: 0;
  overflow: hidden;
}

.glass-dock__thumbLoading::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(90deg, rgba(255,255,255,0) 0%, rgba(255,255,255,0.08) 50%, rgba(255,255,255,0) 100%);
  transform: translateX(-100%);
  animation: thumb-shimmer 1.5s infinite;
}
/* Folded away, its photos never load, so the shimmer would run unseen for the whole visit. */
.glass-dock-container--collapsed .glass-dock__thumbLoading::after { animation: none; }

.glass-dock__thumbFallback {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.25);
}

/* Full scene name, wrapped onto as many lines as it needs. */
.glass-dock__label {
  font-size: 11px;
  font-weight: 500;
  line-height: 1.25;
  text-align: center;
  white-space: normal;
  overflow-wrap: anywhere;
  width: 100%;
  letter-spacing: -0.01em;
}

@media (min-width: 640px) {
  .glass-dock__label {
    font-size: 12px;
  }
}

.glass-dock__item--active .glass-dock__label {
  font-weight: 600;
}

.glass-dock__item--warn .glass-dock__thumb {
  box-shadow: 0 0 0 2px #f59e0b;
}

.glass-dock__badge {
  position: absolute;
  top: 6px;
  right: 6px;
  width: 6px;
  height: 6px;
  border-radius: 50%;
  background: #3b82f6;
  box-shadow: 0 0 8px #3b82f6;
  animation: pulse 2s infinite ease-in-out;
}

.glass-dock__badge--failed {
  background: #ef4444;
  box-shadow: 0 0 8px #ef4444;
}

.glass-dock__badge--warn {
  background: #f59e0b;
  box-shadow: 0 0 8px #f59e0b;
}

.glass-dock__addIcon { color: rgba(229,231,235,0.78); }
.glass-dock__spinner {
  width: 14px;
  height: 14px;
  border: 1.8px solid rgba(255,255,255,0.18);
  border-top-color: rgba(255,255,255,0.85);
  border-radius: 50%;
  animation: spin 700ms linear infinite;
}

.glass-dock__item--add:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.glass-dock__soloAdd {
  width: 86px;
  height: 64px;
  border-radius: 16px;
  border: 1px solid rgba(255,255,255,0.10);
  background: rgba(255,255,255,0.04);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 140ms ease, border-color 140ms ease;
}
.glass-dock__soloAdd:hover { background: rgba(255,255,255,0.06); border-color: rgba(255,255,255,0.14); }
.glass-dock__soloAdd:disabled { opacity: 0.55; cursor: not-allowed; transform: none; }
.glass-dock__soloThumb {
  width: 56px;
  height: 40px;
  border-radius: 14px;
  border: 1px dashed rgba(255,255,255,0.22);
  display: flex;
  align-items: center;
  justify-content: center;
}

@keyframes spin { to { transform: rotate(360deg); } }
@keyframes thumb-shimmer {
  100% { transform: translateX(100%); }
}
@keyframes pulse {
  0%, 100% { opacity: 0.45; }
  50% { opacity: 0.95; }
}

.glass-dock__item--dragging { opacity: 0.35; cursor: grabbing; }

/* ── Drop into a category (combinable) ── */
.glass-dock__item--placeholder { opacity: 0.3; }
.glass-dock__item--ghost {
  opacity: 0.92 !important;
  background: rgba(15, 18, 28, 0.85);
  border-color: rgba(255, 255, 255, 0.3);
  box-shadow: 0 16px 32px rgba(0, 0, 0, 0.45);
  cursor: grabbing;
}
.glass-dock__item--ghost { transition: scale 140ms ease, opacity 140ms ease; }
:global(body.glass-dock-combining .glass-dock__item--ghost) { scale: 0.55; opacity: 0.6 !important; }
@media (prefers-reduced-motion: reduce) { .glass-dock__item--ghost { transition: none; } }
.glass-dock__item--drop {
  background: rgba(59, 130, 246, 0.18);
  border-color: rgba(96, 165, 250, 0.9);
  box-shadow: 0 0 0 2px rgba(96, 165, 250, 0.55), 0 10px 24px rgba(0, 0, 0, 0.3);
}
.glass-dock__item--drop .glass-dock__thumb { transform: scale(0.92); }
.glass-dock__dropHint {
  position: absolute;
  left: 50%;
  top: 6px;
  transform: translateX(-50%);
  z-index: 4;
  max-width: calc(100% - 8px);
  padding: 2px 8px;
  border-radius: 999px;
  background: #2563eb;
  color: #fff;
  font-size: 10px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  pointer-events: none;
}
.glass-dock__branchLabel--btn { cursor: pointer; font: inherit; font-size: 11px; font-weight: 700; }
.glass-dock__branchLabel--btn:hover { border-color: rgba(255, 255, 255, 0.4); }
.glass-dock__branchLabel--btn:focus-visible { outline: 2px solid rgba(96, 165, 250, 0.9); outline-offset: 2px; }
.glass-dock__branchLabel--drop {
  background: #2563eb;
  border-color: rgba(147, 197, 253, 0.9);
  box-shadow: 0 0 0 3px rgba(96, 165, 250, 0.35);
}

@media (prefers-reduced-motion: reduce) {
  .glass-dock__item { transition: none; }
  .glass-dock__badge { animation: none; }
  .glass-dock__spinner { animation: none; }
}

.glass-dock-expand-trigger {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 52px;
  height: 32px;
  border-radius: 999px;
  color: rgba(255, 255, 255, 0.9);
  cursor: pointer;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.3);
  transition: background 140ms ease, transform 140ms ease, border-color 140ms ease;
}

.glass-dock-expand-trigger:hover {
  background: rgba(255, 255, 255, 0.08);
}

.glass-dock-expand-trigger--label {
  width: auto;
  max-width: calc(100vw - 32px);
  gap: 6px;
  padding: 0 14px 0 12px;
}

.glass-dock-expand-trigger__text {
  font-size: 12px;
  font-weight: 700;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.fade-smooth-enter-active,
.fade-smooth-leave-active {
  transition: opacity 0.2s, transform 0.2s;
}
.fade-smooth-enter-from,
.fade-smooth-leave-to {
  opacity: 0;
  transform: translate(-50%, 8px);
}

/* ── Category folders ── */
.glass-dock__item--group .glass-dock__thumb {
  /* Stacked-cards look: this card holds several shots. */
  box-shadow: 3px -3px 0 -1px rgba(255, 255, 255, 0.35), 6px -6px 0 -2px rgba(255, 255, 255, 0.18);
}
.glass-dock__tag {
  position: absolute; left: 4px; top: 4px; z-index: 3;
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 6px 2px 5px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.72); color: #fff;
  font-size: 9px; font-weight: 700; letter-spacing: 0.02em; line-height: 1.1;
  pointer-events: none;
}
.glass-dock__count {
  position: absolute; right: 4px; bottom: 4px; z-index: 3;
  display: inline-flex; align-items: center; gap: 3px;
  padding: 2px 6px; border-radius: 999px;
  background: rgba(0, 0, 0, 0.72); color: #fff;
  font-size: 10px; font-weight: 800; line-height: 1;
}
.glass-dock__thumbBack { background: rgba(255, 255, 255, 0.1); color: #fff; }
.glass-dock__item--back .glass-dock__label { font-weight: 800; }
/* Beside a named category: line up with the cards, not with the name. */
.glass-dock__item--backLow { align-self: flex-end; }

/* ── Magnet scenes (opt-in: glass-class "dock-magnet", the public viewer) ──
   The active scene lifts out of a recessed slot. */
.dock-magnet .glass-dock__item {
  transition: background 500ms ease, border-color 500ms ease, box-shadow 500ms ease, color 140ms ease;
}
.dock-magnet .glass-dock__item--active {
  background: rgba(0, 0, 0, 0.20);
  border-color: rgba(255, 255, 255, 0.08);
  box-shadow: inset 0 2px 8px rgba(0, 0, 0, 0.38), inset 0 -1px 0 rgba(255, 255, 255, 0.10);
}
.dock-magnet .glass-dock__thumb {
  transition: transform 420ms cubic-bezier(0.34, 1.56, 0.64, 1), box-shadow 300ms ease, border-color 140ms ease;
}
.dock-magnet .glass-dock__item--active .glass-dock__thumb {
  transform: translateY(-3px);
  border-color: rgba(255, 255, 255, 0.4);
  box-shadow: 0 10px 16px rgba(0, 0, 0, 0.45), 0 0 0 1px rgba(255, 255, 255, 0.35);
}
@media (prefers-reduced-motion: reduce) {
  .dock-magnet .glass-dock__item, .dock-magnet .glass-dock__thumb { transition: none; }
}

/* Legibility step (viewer dock only): slightly brighter text, hairline shadow. */
.dock-magnet .glass-dock__item { color: rgba(255,255,255,0.92); }
.dock-magnet .glass-dock__label { text-shadow: 0 1px 1px rgba(0,0,0,0.16); }

/* Unselected scene cards: a quiet raised tier, about a third of the dock's edge.
   The selected scene keeps its recessed look. */
.dock-magnet .glass-dock__item:not(.glass-dock__item--active) {
  background: rgba(255,255,255,0.04);
  border-color: rgba(255,255,255,0.07);
  box-shadow:
    0 1px 2px rgba(0,0,0,0.12),
    inset 0 1px 0 rgba(255,255,255,0.16),
    inset 0 -1px 2px rgba(0,0,0,0.08);
}
.dock-magnet .glass-dock__item:not(.glass-dock__item--active):hover {
  background: rgba(255,255,255,0.07);
  border-color: rgba(255,255,255,0.12);
  transform: translateY(-1px);
  box-shadow:
    0 3px 6px rgba(0,0,0,0.16),
    inset 0 1px 0 rgba(255,255,255,0.26),
    inset 0 -1px 2px rgba(0,0,0,0.08);
}
@media (prefers-reduced-motion: reduce) {
  .dock-magnet .glass-dock__item:not(.glass-dock__item--active):hover { transform: none; }
}

/* The strip scrolls sideways, which clips it vertically too, so a card's hover
   shadow and lift were cut off at its box. Room inside the clip box, cancelled
   by the negative margin so the layout does not move. */
.dock-magnet .glass-dock__strip { padding-block: 8px 14px; margin-block: -8px -14px; }

/* Dense (public tour on phones): smaller cards, labels cut to two lines. */
@media (max-width: 639px) {
  .glass-dock-container--dense .glass-dock--padded { padding: 6px; }
  .glass-dock-container--dense .glass-dock__strip,
  .glass-dock-container--dense .glass-dock__sectionItems { gap: 6px; }
  .glass-dock-container--dense .glass-dock__section { --item-w: 84px; }
  .glass-dock-container--dense .glass-dock__item {
    --thumb-w: 72px;
    --thumb-h: 40px;
    width: 84px; min-width: 84px; max-width: 84px;
    padding: 6px 6px 7px;
    gap: 5px;
    border-radius: 12px;
  }
  .glass-dock-container--dense .glass-dock__label {
    font-size: 10.5px;
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }
}

/* Dense summary row (phones only): "2 of 12 scenes · swipe for more" + fold. */
.glass-dock__summary { display: none; }
@media (max-width: 639px) {
  .glass-dock-container--dense .glass-dock--padded { flex-direction: column; align-items: stretch; gap: 4px; }
  .glass-dock-container--dense .glass-dock__summary {
    display: flex; align-items: center; justify-content: space-between; gap: 8px;
    min-height: 28px; padding: 0 0 0 6px;
  }
  .glass-dock__summaryText {
    font-size: 11px; font-weight: 600; color: rgba(255, 255, 255, 0.7);
    font-variant-numeric: tabular-nums; white-space: nowrap;
  }
  .glass-dock__summaryFold {
    width: 44px; height: 28px; margin: -4px -4px 0 0;
    display: grid; place-items: center;
    border: 0; border-radius: 10px; background: transparent;
    color: rgba(255, 255, 255, 0.8); cursor: pointer;
  }
  .glass-dock__summaryFold:active { background: rgba(255, 255, 255, 0.1); }
  .glass-dock__summaryFold:focus-visible { outline: 2px solid #fff; outline-offset: -2px; }
  .glass-dock-container--dense .glass-dock__strip--fadeR { -webkit-mask-image: linear-gradient(90deg, #000 82%, transparent); mask-image: linear-gradient(90deg, #000 82%, transparent); }
  .glass-dock-container--dense .glass-dock__strip--fadeL { -webkit-mask-image: linear-gradient(270deg, #000 82%, transparent); mask-image: linear-gradient(270deg, #000 82%, transparent); }
  .glass-dock-container--dense .glass-dock__strip--fadeL.glass-dock__strip--fadeR { -webkit-mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent); mask-image: linear-gradient(90deg, transparent, #000 18%, #000 82%, transparent); }
}
</style>
