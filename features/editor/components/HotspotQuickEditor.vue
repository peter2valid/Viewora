<template>
  <Transition name="qe">
    <div
      v-if="visible"
      class="qe-card"
      :style="posStyle"
      ref="cardEl"
    >
      <!-- Header -->
      <div class="qe-header">
        <div class="qe-header-left">
          <span class="qe-type-badge" :class="`qe-type-badge--${badgeKey}`">
            {{ TYPE_LABELS[badgeKey] }}
          </span>
          <span class="qe-header-hint">{{ TYPE_HINTS[badgeKey] }}</span>
        </div>
        <button class="qe-close" @click="$emit('cancel')" aria-label="Cancel">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <!-- Scrollable body -->
      <div class="qe-body qe-scrollbar">

        <!-- Type — switch any time; label, description and link carry over -->
        <div v-if="!draft.kind" class="qe-section">
          <span class="qe-section-label">Type</span>
          <HotspotTypeSwitch
            :type="draft.type"
            :can-move="otherScenes.length > 0"
            @change="emit('change-type', $event)"
          />
        </div>

        <!-- ══ NAV ══ -->
        <template v-if="userType === 'nav'">
          <!-- Destination room selector with thumbnails -->
          <div class="qe-section">
            <span class="qe-section-label">Destination Room</span>
            <div v-if="otherScenes.length === 0" class="qe-empty-box">
              Add another scene first to use navigation hotspots.
            </div>
            <template v-else>
              <RoomPicker
                :scenes="otherScenes"
                :hints="roomHints"
                :return-toggle="!isBadge"
                :model-value="draft.targetSceneId"
                @update:model-value="emit('update-draft', { targetSceneId: $event })"
              />
            </template>
          </div>

          <!-- Floor arrow (walk) or a "See interior" badge on an object, e.g. a car in a showroom -->
          <div class="qe-section">
            <span class="qe-section-label">Show as</span>
            <div class="qe-shortcuts">
              <button class="qe-shortcut" :class="{ 'qe-shortcut--on': !draft.linkStyle }" @click="setLinkStyle(undefined)">Floor arrow</button>
              <button v-if="showDoorStyle" class="qe-shortcut" :class="{ 'qe-shortcut--on': draft.linkStyle === 'door' }" @click="setLinkStyle('door')">Door</button>
              <button class="qe-shortcut" :class="{ 'qe-shortcut--on': draft.linkStyle === 'interior' }" @click="setLinkStyle('interior')">See interior badge</button>
              <button class="qe-shortcut" :class="{ 'qe-shortcut--on': draft.linkStyle === 'versions' }" @click="setLinkStyle('versions')">Two versions</button>
            </div>
            <p v-if="draft.linkStyle === 'versions'" class="qe-land-hint">For two photos of the same spot. Pick the other photo above. Visitors get a switch in both scenes, not an arrow.</p>
          </div>

          <div v-if="draft.linkStyle === 'versions'" class="qe-section">
            <span class="qe-section-label">Names on the switch</span>
            <input class="qe-input" aria-label="Name of this scene's version" :value="draft.versions?.[0] ?? ''" :maxlength="VERSION_NAME_MAX" placeholder="This scene, e.g. With people" @input="setVersionName(0, ($event.target as HTMLInputElement).value)" />
            <input class="qe-input" aria-label="Name of the other version" :value="draft.versions?.[1] ?? ''" :maxlength="VERSION_NAME_MAX" placeholder="Other scene, e.g. Without people" @input="setVersionName(1, ($event.target as HTMLInputElement).value)" />
            <div class="qe-shortcuts">
              <button v-for="ex in VERSION_EXAMPLES" :key="ex[0]" type="button" class="qe-shortcut" :class="{ 'qe-shortcut--on': draft.versions?.[0] === ex[0] && draft.versions?.[1] === ex[1] }" @click="emit('update-draft', { versions: [ex[0], ex[1]] })">{{ ex[0] }} / {{ ex[1] }}</button>
            </div>
            <p class="qe-land-hint">Line the two photos up in the full settings, so visitors keep facing the same way.</p>
          </div>

          <div v-if="draft.linkStyle === 'door'" class="qe-section">
            <span class="qe-section-label">Door</span>
            <button class="qe-shortcut" type="button" @click="emit('start-tracing')">{{ draft.corners?.length === 4 ? 'Trace the door again' : 'Trace the door' }}</button>
            <p class="qe-land-hint">Click the 4 corners of the door frame. Choose which way visitors face once through in the full settings.</p>
          </div>

          <div v-if="draft.linkStyle === 'interior'" class="qe-section">
            <span class="qe-section-label">Badge text</span>
            <input
              class="qe-input"
              :value="draft.label"
              placeholder="e.g. See interior · Land Cruiser 300"
              :maxlength="HOTSPOT_LABEL_MAX"
              @input="emit('update-draft', { label: ($event.target as HTMLInputElement).value })"
            />
          </div>

          <!-- Navigation style + colour — shown directly, no "Edit more" -->
          <div v-if="!isBadge" class="qe-section">
            <span class="qe-section-label">Colour</span>
            <div class="qe-nav-colors" role="radiogroup" aria-label="Hotspot colour">
              <button
                v-for="c in NAV_COLORS"
                :key="c.key"
                type="button"
                role="radio"
                class="qe-nav-color"
                :class="{ 'qe-nav-color--on': (draft.navColor || DEFAULT_NAV_COLOR) === c.key }"
                :aria-checked="(draft.navColor || DEFAULT_NAV_COLOR) === c.key"
                :aria-label="c.label"
                :title="c.label"
                @click="emit('update-draft', { navColor: c.key === DEFAULT_NAV_COLOR ? '' : c.key })"
              >
                <span class="qe-nav-color-dot" :style="{ background: c.fill }" />
              </button>
            </div>
          </div>
          <div v-if="!isBadge" class="qe-section">
            <span class="qe-section-label">Style</span>
            <div class="qe-nav-sets" role="tablist" aria-label="Kind of place">
              <button
                v-for="set in NAV_SETS"
                :key="set.key"
                type="button"
                role="tab"
                class="qe-nav-set"
                :class="{ 'qe-nav-set--on': navSet === set.key }"
                :aria-selected="navSet === set.key"
                @click="navSet = set.key"
              >{{ set.label }}</button>
            </div>
            <div class="qe-nav-icons" role="tabpanel">
              <button
                v-for="icon in currentNavSet.icons"
                :key="icon.key"
                class="qe-nav-icon-btn"
                :class="navPickerIcon(draft.icon) === icon.key ? 'qe-nav-icon-btn--active' : ''"
                :title="icon.label"
                @click="emit('update-draft', { icon: icon.key })"
              >
                <img :src="navIconPreview(icon.key, draft.navColor)" alt="" />
                <span class="qe-nav-icon-label">{{ icon.label }}</span>
              </button>
            </div>
          </div>

          <div v-if="!isBadge && isFloorChangeIcon(draft.icon)" class="qe-section">
            <label class="qe-section-label" for="qe-floor-label">Goes to floor</label>
            <input
              id="qe-floor-label"
              class="qe-input qe-input--floor"
              :value="draft.floorLabel || ''"
              maxlength="3"
              placeholder="G, 1, LG"
              autocapitalize="characters"
              @input="emit('update-draft', { floorLabel: ($event.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '') })"
            />
          </div>

          <!-- Size + Hover -->
          <div class="qe-section">
            <span class="qe-section-label">Size & Hover</span>
            <div class="qe-slider-row">
              <label class="qe-slider-label">Size</label>
              <span class="qe-slider-val">{{ Math.round(draft.scale * 100) }}%</span>
            </div>
            <input class="qe-range" type="range" :value="draft.scale" min="0.5" max="2.5" step="0.05"
              @input="emit('update-draft', { scale: Number(($event.target as HTMLInputElement).value) })" />
            <div class="qe-slider-row" style="margin-top: 8px">
              <label class="qe-slider-label">Hover zoom</label>
              <span class="qe-slider-val">{{ draft.hoverScale }}×</span>
            </div>
            <input class="qe-range" type="range" :value="draft.hoverScale" min="1" max="2.5" step="0.1"
              @input="emit('update-draft', { hoverScale: Number(($event.target as HTMLInputElement).value) })" />
          </div>
        </template>

        <!-- ══ MEDIA ══ -->
        <template v-else-if="userType === 'media'">
          <div class="qe-section">
            <span class="qe-section-label">Label</span>
            <input
              class="qe-input"
              :value="draft.label"
              placeholder="e.g. Walk-through video"
              :maxlength="HOTSPOT_LABEL_MAX"
              @input="emit('update-draft', { label: ($event.target as HTMLInputElement).value })"
            />
          </div>
          <div class="qe-section">
            <span class="qe-section-label">Video link</span>
            <input
              class="qe-input"
              :value="draft.url"
              type="url"
              placeholder="Paste a YouTube or .mp4 link"
              @input="onMediaUrlInput(($event.target as HTMLInputElement).value)"
            />
          </div>
        </template>

        <!-- ══ INFO / LINK ══ -->
        <template v-else>
          <!-- Label -->
          <div class="qe-section">
            <span class="qe-section-label">Label</span>
            <input
              class="qe-input"
              :value="draft.label"
              :placeholder="draft.kind === 'beacon' ? 'e.g. Beacon PL/23' : draft.kind === 'road' ? 'e.g. Tarmac road · 300 m' : 'e.g. Living Room'"
              :maxlength="HOTSPOT_LABEL_MAX"
              @input="emit('update-draft', { label: ($event.target as HTMLInputElement).value })"
            />
          </div>

          <!-- Description -->
          <div class="qe-section">
            <span class="qe-section-label">Description <span class="qe-optional">optional</span></span>
            <textarea
              class="qe-textarea"
              :value="draft.description"
              placeholder="Add a short description…"
              :maxlength="HOTSPOT_TEXT_MAX"
              rows="2"
              @input="emit('update-draft', { description: ($event.target as HTMLTextAreaElement).value })"
            />
          </div>

          <!-- Optional link URL -->
          <div v-if="!draft.kind" class="qe-section">
            <span class="qe-section-label">Link URL <span v-if="draft.type !== 'url'" class="qe-optional">optional</span></span>
            <input
              class="qe-input"
              :value="draft.url"
              placeholder="https://… or tel: or mailto:"
              @input="onInfoUrlInput(($event.target as HTMLInputElement).value)"
            />
            <div class="qe-shortcuts">
              <button v-for="sc in LINK_SHORTCUTS" :key="sc.label" class="qe-shortcut" @click="applyShortcut(sc.prefix)">{{ sc.label }}</button>
            </div>
          </div>

          <!-- Icon style — all icons in a scrollable grid -->
          <div v-if="!draft.kind" class="qe-section">
            <span class="qe-section-label">Hotspot Icon Style</span>
            <div class="qe-icon-scroll">
              <!-- Default: blue dot (no custom icon — matches AI-placed hotspot look) -->
              <span class="qe-icon-group-label">Default</span>
              <div class="qe-icon-row">
                <button
                  class="qe-icon-btn"
                  :class="!draft.icon ? 'qe-icon-btn--active' : ''"
                  title="Blue Dot (Default)"
                  @click="emit('update-draft', { icon: null })"
                >
                  <span class="qe-blue-dot-preview"></span>
                </button>
              </div>
              <template v-for="group in ICON_GROUPS.filter(g => g.key !== 'nav')" :key="group.key">
                <span class="qe-icon-group-label">{{ group.label }}</span>
                <div class="qe-icon-row">
                  <button
                    v-for="iconDef in PICKER_ICON_DEFS.filter(d => d.group === group.key)"
                    :key="iconDef.key"
                    class="qe-icon-btn"
                    :class="draft.icon === iconDef.key ? 'qe-icon-btn--active' : ''"
                    :title="iconDef.label"
                    @click="emit('update-draft', { icon: iconDef.key })"
                  >
                    <img :src="iconDef.url" :alt="iconDef.label" />
                  </button>
                </div>
              </template>
            </div>
          </div>

          <!-- Size + Hover -->
          <div v-if="!draft.kind" class="qe-section">
            <span class="qe-section-label">Size & Hover</span>
            <div class="qe-slider-row">
              <label class="qe-slider-label">Size</label>
              <span class="qe-slider-val">{{ Math.round(draft.scale * 100) }}%</span>
            </div>
            <input class="qe-range" type="range" :value="draft.scale" min="0.5" max="2.5" step="0.05"
              @input="emit('update-draft', { scale: Number(($event.target as HTMLInputElement).value) })" />
            <div class="qe-slider-row" style="margin-top: 8px">
              <label class="qe-slider-label">Hover zoom</label>
              <span class="qe-slider-val">{{ draft.hoverScale }}×</span>
            </div>
            <input class="qe-range" type="range" :value="draft.hoverScale" min="1" max="2.5" step="0.1"
              @input="emit('update-draft', { hoverScale: Number(($event.target as HTMLInputElement).value) })" />
          </div>

          <p v-if="draft.kind === 'road'" class="qe-land-hint">
            After saving you can add a Google Maps directions link.
          </p>
        </template>


      </div><!-- end scrollable body -->

      <!-- Footer actions -->
      <div class="qe-footer">
        <button class="qe-btn-cancel" @click="$emit('cancel')">Cancel</button>
        <button
          v-if="canPasteStyle"
          type="button"
          class="qe-btn-cancel qe-btn-paste"
          title="Give this hotspot the style you copied (Ctrl+Alt+V)"
          @click="$emit('paste-style')"
        >Paste style</button>
        <button class="qe-btn-done" :disabled="saving" @click="$emit('done')">
          <span v-if="saving" class="qe-spin" />
          <template v-else>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3">
              <polyline points="20 6 9 17 4 12"/>
            </svg>
            Save Hotspot
          </template>
        </button>
      </div>

    </div>
  </Transition>
</template>

<script setup lang="ts">
import { computed, ref, watch, onMounted, onBeforeUnmount } from 'vue'
import { ICON_GROUPS, NAV_SETS, PICKER_ICON_DEFS, isFloorChangeIcon, navIconPreview, navPickerIcon, navSetOf } from '~/shared/utils/hotspotIcons'
import { DEFAULT_NAV_COLOR, NAV_COLORS } from '~/shared/utils/navGlyphs'
import { doorPortalsOn } from '~/shared/utils/doorPortal'
import { HOTSPOT_LABEL_MAX, HOTSPOT_TEXT_MAX, defaultLabel, type EditDraft } from '~/features/editor/hotspotPayload'
import { VERSION_EXAMPLES, VERSION_NAME_MAX, type VersionNames } from '~/shared/utils/sceneVersions'
import RoomPicker from '~/features/editor/components/RoomPicker.vue'
import type { RoomLinkInfo } from '~/features/editor/navLinks'
import HotspotTypeSwitch from '~/features/editor/components/HotspotTypeSwitch.vue'
import type { UserHotspotType } from '~/features/editor/hotspotTypeSwitch'


const props = defineProps<{
  visible: boolean
  draft: EditDraft
  otherScenes: Array<{ id: string; label: string; imageUrl?: string | null }>
  /** Suggested destinations and which rooms link here (see features/editor/navLinks). */
  roomHints?: RoomLinkInfo | null
  screenX: number
  screenY: number
  saving?: boolean
  /** A copied style is waiting to be pasted. */
  canPasteStyle?: boolean
}>()

const emit = defineEmits<{
  (e: 'update-draft', patch: Partial<typeof props.draft>): void
  (e: 'change-type', to: UserHotspotType): void
  (e: 'done'): void
  (e: 'cancel'): void
  (e: 'start-tracing'): void
  (e: 'paste-style'): void
}>()

const cardEl = ref<HTMLElement | null>(null)
const showAdvanced = ref(false)

const CARD_W = 330

const TYPE_LABELS: Record<string, string> = {
  nav: 'Navigate', info: 'Info', media: 'Media', link: 'Link', beacon: 'Beacon', road: 'Road',
}
const TYPE_HINTS: Record<string, string> = {
  nav: 'Navigate to another scene',
  info: 'Show info + optional link',
  media: 'Play a video in the tour',
  link: 'Open a website, call or WhatsApp',
  beacon: 'Survey beacon / boundary marker',
  road: 'Where buyers enter from',
}
const LINK_SHORTCUTS = [
  { label: 'WhatsApp', prefix: 'https://wa.me/' },
  { label: 'Call', prefix: 'tel:' },
  { label: 'Email', prefix: 'mailto:' },
]

/** Switching style also swaps the default label, but never one the owner typed. */
function setLinkStyle(style: 'interior' | 'door' | 'versions' | undefined) {
  const label = props.draft.label.trim()
  const isDefault = !label || label === 'Go to next room' || label === 'See interior' || label === 'Two versions'
  emit('update-draft', {
    linkStyle: style,
    ...((style === 'versions') !== (props.draft.linkStyle === 'versions') ? { view: undefined } : {}),
    ...(style === 'versions' && !props.draft.versions ? { versions: [...VERSION_EXAMPLES[0]!] as VersionNames } : {}),
    ...(isDefault ? { label: defaultLabel({ type: 'scene_link', linkStyle: style }) } : {}),
  })
}

function setVersionName(i: 0 | 1, name: string) {
  const next: VersionNames = [props.draft.versions?.[0] ?? '', props.draft.versions?.[1] ?? '']
  next[i] = name
  emit('update-draft', { versions: next })
}

/** Drawn as a pill on the photo: no arrow back, floor colour or style to set. */
const isBadge = computed(() => props.draft.linkStyle === 'interior' || props.draft.linkStyle === 'versions')

/** Door portals are behind ?doors=1 until signed off; a door already set stays editable. */
const showDoorStyle = computed(() => doorPortalsOn() || props.draft.linkStyle === 'door')

const userType = computed(() => {
  if (props.draft.type === 'scene_link') return 'nav'
  if (props.draft.type === 'video' || props.draft.type === 'youtube') return 'media'
  return 'info'
})

/** Style tab: opens on the set holding the hotspot's style. */
const navSet = ref(navSetOf(props.draft.icon))
const currentNavSet = computed(() => NAV_SETS.find(s => s.key === navSet.value) ?? NAV_SETS[0]!)
watch(() => props.visible, (open) => { if (open) navSet.value = navSetOf(props.draft.icon) })


// Header badge: land markers are `info` hotspots underneath but read as their own type.
const badgeKey = computed(() =>
  props.draft.kind === 'beacon' || props.draft.kind === 'road' ? props.draft.kind
  : props.draft.type === 'url' ? 'link'
  : userType.value)

// Real card height (it grows with the icon grid and shrinks with browser zoom).
const cardH = ref(480)
let cardRO: ResizeObserver | null = null
watch(cardEl, (el) => {
  cardRO?.disconnect()
  if (!el || typeof ResizeObserver === 'undefined') return
  cardRO = new ResizeObserver(() => { cardH.value = el.offsetHeight || cardH.value })
  cardRO.observe(el)
}, { flush: 'post' })
onBeforeUnmount(() => cardRO?.disconnect())

// Place the card beside the hotspot, never over it: try below/above (centred),
// then right, then left; keep whichever candidate stays on screen and clear of the point.
const posStyle = computed(() => {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800
  const margin = 12
  const topClear = 60
  const gap = 36 // clearance around the hotspot
  const H = Math.min(cardH.value, vh - topClear - margin * 2)
  const x = props.screenX
  const y = props.screenY
  const clampL = (l: number) => Math.max(margin, Math.min(l, vw - CARD_W - margin))
  const clampT = (t: number) => Math.max(topClear + margin, Math.min(t, vh - H - margin))
  const covers = (l: number, t: number) =>
    x > l - gap && x < l + CARD_W + gap && y > t - gap && y < t + H + gap

  const candidates: Array<[number, number]> = [
    [clampL(x - CARD_W / 2), y + gap],
    [clampL(x - CARD_W / 2), y - H - gap],
    [x + gap, clampT(y - H / 2)],
    [x - CARD_W - gap, clampT(y - H / 2)],
  ]
  let pick: [number, number] | null = null
  for (const [l, t] of candidates) {
    if (l < margin || l + CARD_W > vw - margin || t < topClear + margin || t + H > vh - margin) continue
    if (!covers(l, t)) { pick = [l, t]; break }
  }
  if (!pick) {
    // Nothing fits cleanly (tiny viewport): take the side with the most room.
    const right = vw - x > x
    pick = [clampL(right ? x + gap : x - CARD_W - gap), clampT(y - H / 2)]
  }
  return { position: 'fixed' as const, left: `${pick[0]}px`, top: `${pick[1]}px`, width: `${CARD_W}px` }
})

function onInfoUrlInput(val: string) {
  emit('update-draft', { url: val, type: val.trim() ? 'url' : 'info' })
}

function onMediaUrlInput(val: string) {
  emit('update-draft', { url: val, type: /youtu(\.be|be\.com)/i.test(val) ? 'youtube' : 'video' })
}

function applyShortcut(prefix: string) {
  if (!props.draft.url.startsWith(prefix)) {
    emit('update-draft', { url: prefix })
  }
}

function onKeydown(e: KeyboardEvent) {
  if (props.canPasteStyle && (e.ctrlKey || e.metaKey) && e.altKey && e.code === 'KeyV') { e.preventDefault(); emit('paste-style'); return }
  if (e.key === 'Escape') emit('cancel')
  if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) emit('done')
}

onMounted(() => window.addEventListener('keydown', onKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', onKeydown))
</script>

<style scoped>
.qe-card {
  z-index: 150;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 28%, rgba(0,0,0,0.16) 100%),
    rgba(10, 12, 20, 0.40);
  backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  -webkit-backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  border: 1px solid rgba(255, 255, 255, 0.14);
  border-radius: 22px;
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.12),
    0 28px 70px rgba(0, 0, 0, 0.42);
  display: flex;
  flex-direction: column;
  max-height: 80vh;
  overflow: hidden;
}

/* ── Header ── */
.qe-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  padding: 14px 14px 10px;
  border-bottom: 1px solid rgba(255,255,255,0.08);
  flex-shrink: 0;
  gap: 8px;
}
.qe-header-left {
  display: flex;
  flex-direction: column;
  gap: 3px;
}
.qe-type-badge {
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  padding: 3px 9px;
  border-radius: 7px;
  display: inline-block;
  width: fit-content;
}
.qe-type-badge--nav  { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.7); }
.qe-type-badge--info,
.qe-type-badge--media,
.qe-type-badge--link { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.7); }
.qe-type-badge--beacon { background: rgba(239,68,68,0.15); color: #f87171; }
.qe-type-badge--road { background: rgba(250,204,21,0.15); color: #facc15; }
.qe-land-hint { margin: 2px 2px 0; font-size: 11px; color: rgba(255,255,255,0.45); }

.qe-header-hint {
  font-size: 10px;
  color: rgba(255,255,255,0.25);
  font-weight: 500;
}

.qe-close {
  width: 24px;
  height: 24px;
  border-radius: 7px;
  background: transparent;
  border: none;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.3);
  transition: color 120ms, background 120ms;
  flex-shrink: 0;
  margin-top: 1px;
}
.qe-close:hover { color: rgba(255,255,255,0.8); background: rgba(255,255,255,0.08); }

/* ── Scrollable body ── */
.qe-body {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}
.qe-scrollbar::-webkit-scrollbar { width: 3px; }
.qe-scrollbar::-webkit-scrollbar-track { background: transparent; }
.qe-scrollbar::-webkit-scrollbar-thumb { background: rgba(255,255,255,0.08); border-radius: 10px; }

/* ── Sections ── */
.qe-section {
  padding: 12px 14px;
  display: flex;
  flex-direction: column;
  gap: 7px;
  border-bottom: 1px solid rgba(255,255,255,0.07);
}
.qe-section:last-child { border-bottom: none; }
.qe-section-label {
  font-size: 9px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.09em;
  color: rgba(255,255,255,0.3);
  display: flex;
  align-items: center;
  gap: 5px;
}
.qe-optional { font-weight: 500; text-transform: none; letter-spacing: 0; color: rgba(255,255,255,0.18); }

/* ── Inputs ── */
.qe-input {
  width: 100%;
  height: 36px;
  padding: 0 11px;
  border-radius: 10px;
  background: rgba(255,255,255,0.08);
  border: 1px solid rgba(255,255,255,0.12);
  color: #fff;
  font-size: 12px;
  font-weight: 600;
  outline: none;
  transition: border-color 150ms, background 150ms;
  box-sizing: border-box;
  font-family: inherit;
}
.qe-input:focus { border-color: rgba(59,130,246,0.55); background: rgba(255,255,255,0.11); }

.qe-textarea {
  width: 100%;
  padding: 9px 11px;
  border-radius: 10px;
  background: rgba(255,255,255,0.08);
  border: 1px solid rgba(255,255,255,0.12);
  color: #fff;
  font-size: 12px;
  font-weight: 500;
  outline: none;
  resize: none;
  font-family: inherit;
  line-height: 1.5;
  box-sizing: border-box;
  transition: border-color 150ms;
}
.qe-textarea:focus { border-color: rgba(59,130,246,0.5); }

/* ── Image field ── */
.qe-image-field { display: flex; flex-direction: column; gap: 6px; }
.qe-image-preview {
  width: 100%;
  height: 70px;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  background-color: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.10);
}

/* ── Empty state ── */
.qe-empty-box {
  font-size: 11px;
  color: rgba(255,255,255,0.3);
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255,255,255,0.05);
  border: 1px dashed rgba(255,255,255,0.12);
  line-height: 1.5;
}

/* ── Navigation icons (Move type) ── */
.qe-nav-icons {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(76px, 1fr));
  gap: 6px;
}
.qe-nav-icon-btn:focus-visible, .qe-nav-color:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.qe-nav-colors { display: flex; flex-wrap: wrap; gap: 6px; }
.qe-nav-sets { display: flex; gap: 4px; overflow-x: auto; margin-bottom: 8px; scrollbar-width: none; }
.qe-nav-sets::-webkit-scrollbar { display: none; }
.qe-nav-set {
  flex: none; min-height: 28px; padding: 0 9px; border-radius: 999px; cursor: pointer;
  background: transparent; border: 1px solid rgba(255,255,255,0.12);
  color: rgba(255,255,255,0.6); font-size: 10.5px; font-weight: 600;
}
.qe-nav-set:hover { color: #fff; }
.qe-nav-set--on { color: #fff; border-color: #60a5fa; background: rgba(96,165,250,0.14); }
.qe-nav-set:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.qe-input--floor { width: 80px; text-transform: uppercase; font-variant-numeric: tabular-nums; }
.qe-nav-color {
  width: 36px; height: 36px; border-radius: 50%;
  display: grid; place-items: center;
  background: rgba(255,255,255,0.06);
  border: 1.5px solid transparent;
  cursor: pointer;
  transition: border-color 130ms, background 130ms;
}
.qe-nav-color:hover { background: rgba(255,255,255,0.12); }
.qe-nav-color:active { transform: scale(0.94); }
.qe-nav-color--on { border-color: #60a5fa; }
.qe-nav-color-dot { width: 20px; height: 20px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.35), 0 0 0 1px rgba(0,0,0,0.35); }
@media (prefers-reduced-motion: reduce) { .qe-nav-icon-btn, .qe-nav-color { transition: none; } .qe-nav-icon-btn:hover { transform: none; } }
.qe-nav-icon-btn {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 5px;
  padding: 10px 6px;
  border-radius: 12px;
  background: rgba(255,255,255,0.06);
  border: 1.5px solid transparent;
  cursor: pointer;
  transition: background 130ms, border-color 130ms, transform 100ms;
}
.qe-nav-icon-btn:hover { background: rgba(255,255,255,0.12); transform: scale(1.04); }
.qe-nav-icon-btn--active {
  background: rgba(59,130,246,0.12);
  border-color: rgba(59,130,246,0.5);
  box-shadow: 0 0 0 3px rgba(59,130,246,0.1);
}
.qe-nav-icon-btn img { width: 36px; height: 36px; object-fit: contain; }
.qe-nav-icon-label {
  font-size: 9px;
  font-weight: 700;
  color: rgba(255,255,255,0.4);
  text-align: center;
  text-transform: uppercase;
  letter-spacing: 0.05em;
}
.qe-nav-icon-btn--active .qe-nav-icon-label { color: #60a5fa; }

/* ── Icon grid (Info / Link types) ── */
.qe-icon-scroll {
  display: flex;
  flex-direction: column;
  gap: 5px;
}
.qe-icon-group-label {
  font-size: 8px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(255,255,255,0.2);
  margin-top: 3px;
}
.qe-icon-row {
  display: flex;
  gap: 5px;
  flex-wrap: wrap;
}
.qe-icon-btn {
  width: 38px;
  height: 38px;
  border-radius: 10px;
  background: rgba(255,255,255,0.06);
  border: 1.5px solid transparent;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  transition: background 120ms, border-color 120ms, transform 100ms;
}
.qe-icon-btn:hover { background: rgba(255,255,255,0.12); transform: scale(1.07); }
.qe-icon-btn--active {
  background: rgba(59,130,246,0.12);
  border-color: rgba(59,130,246,0.55);
  box-shadow: 0 0 0 3px rgba(59,130,246,0.1);
}
.qe-icon-btn img { width: 100%; height: 100%; object-fit: contain; }
.qe-blue-dot-preview {
  display: block;
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #2563eb;
  box-shadow: 0 0 0 3px rgba(59,130,246,0.3);
  margin: auto;
}

/* ── Sliders ── */
.qe-slider-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.qe-slider-label {
  font-size: 10px;
  font-weight: 600;
  color: rgba(255,255,255,0.4);
}
.qe-slider-val {
  font-size: 11px;
  font-weight: 700;
  color: #60a5fa;
}
.qe-range {
  width: 100%;
  height: 4px;
  appearance: none;
  background: rgba(255,255,255,0.1);
  border-radius: 3px;
  cursor: pointer;
  margin-top: 2px;
}
.qe-range::-webkit-slider-thumb {
  appearance: none;
  width: 15px;
  height: 15px;
  background: #2563eb;
  border-radius: 50%;
  border: 2.5px solid #fff;
  box-shadow: 0 2px 8px rgba(0,0,0,0.4);
}

/* ── Link shortcuts ── */
.qe-shortcuts { display: flex; gap: 5px; flex-wrap: wrap; }
.qe-shortcut {
  padding: 4px 9px;
  border-radius: 8px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.5);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
.qe-shortcut:hover { background: rgba(255,255,255,0.09); color: rgba(255,255,255,0.85); }
.qe-shortcut--on, .qe-shortcut--on:hover { background: rgba(255,255,255,0.14); border-color: rgba(255,255,255,0.35); color: #fff; }

/* ── YouTube badge ── */
.qe-youtube-tag {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 9px;
  font-weight: 800;
  color: #f87171;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(239,68,68,0.12);
  text-transform: none;
  letter-spacing: 0;
}

/* ── Advanced / Spatial ── */
.qe-adv-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 0;
  color: inherit;
}
.qe-spatial-box {
  padding: 12px;
  border-radius: 12px;
  background: rgba(59,130,246,0.07);
  border: 1px solid rgba(59,130,246,0.18);
  display: flex;
  flex-direction: column;
  gap: 7px;
  margin-top: 4px;
}
.qe-spatial-title { font-size: 10px; font-weight: 800; color: rgba(59,130,246,0.9); text-transform: uppercase; letter-spacing: 0.06em; }
.qe-spatial-hint  { font-size: 10px; color: rgba(255,255,255,0.4); line-height: 1.5; }
.qe-spatial-row { display: flex; gap: 6px; }
.qe-btn-trace {
  flex: 1;
  height: 32px;
  border-radius: 9px;
  background: #3b82f6;
  border: none;
  color: #fff;
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: background 130ms;
}
.qe-btn-trace:hover { background: #2563eb; }
.qe-btn-clear-trace {
  width: 32px;
  height: 32px;
  border-radius: 9px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  color: #f87171;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
}
.qe-btn-clear-trace:hover { background: rgba(239,68,68,0.12); }
.qe-spatial-status { font-size: 9px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: rgba(255,255,255,0.25); }
.qe-spatial-status--ok { color: #34d399; }

/* ── Footer actions ── */
.qe-footer {
  display: flex;
  gap: 7px;
  padding: 11px 14px;
  border-top: 1px solid rgba(255,255,255,0.07);
  flex-shrink: 0;
}
.qe-btn-cancel {
  height: 36px;
  padding: 0 14px;
  border-radius: 10px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.5);
  font-size: 11px;
  font-weight: 700;
  cursor: pointer;
  transition: background 130ms, color 130ms;
  font-family: inherit;
}
.qe-btn-cancel:hover { background: rgba(255,255,255,0.09); color: rgba(255,255,255,0.8); }
.qe-btn-paste { color: #bfdbfe; border-color: rgba(96,165,250,0.4); padding: 0 11px; }
.qe-btn-cancel:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }

.qe-btn-done {
  flex: 1;
  height: 36px;
  border-radius: 10px;
  background: #1d4ed8;
  border: none;
  color: #fff;
  font-size: 11px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 6px;
  transition: background 130ms, transform 100ms;
  box-shadow: 0 6px 20px rgba(79,70,229,0.3);
  font-family: inherit;
}
.qe-btn-done:hover { background: #4338ca; }
.qe-btn-done:active { transform: scale(0.97); }
.qe-btn-done:disabled { opacity: 0.5; cursor: not-allowed; }

.qe-spin {
  width: 13px;
  height: 13px;
  border: 2px solid rgba(255,255,255,0.3);
  border-top-color: #fff;
  border-radius: 50%;
  animation: qe-spin 0.6s linear infinite;
  display: inline-block;
}
@keyframes qe-spin { to { transform: rotate(360deg); } }

/* ── Transition ── */
.qe-enter-active { animation: qe-in 220ms cubic-bezier(0.34, 1.56, 0.64, 1) forwards; }
.qe-leave-active { animation: qe-out 140ms ease-in forwards; }
@keyframes qe-in {
  from { opacity: 0; transform: scale(0.87) translateY(8px); }
  to   { opacity: 1; transform: scale(1)    translateY(0); }
}
@keyframes qe-out {
  from { opacity: 1; transform: scale(1); }
  to   { opacity: 0; transform: scale(0.93); }
}

/* ── Advanced section transition ── */
.adv-enter-active { transition: all 200ms ease; }
.adv-leave-active { transition: all 140ms ease; }
.adv-enter-from   { opacity: 0; transform: translateY(-5px); }
.adv-leave-to     { opacity: 0; }
</style>
