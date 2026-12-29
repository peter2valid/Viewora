<script setup lang="ts">
import { orderedHighlights, isHighlight as isHighlightShape } from '~/shared/spotlight/fromHotspot'
import { ref, computed, watch } from 'vue'
import { doorPortalsOn } from '~/shared/utils/doorPortal'
import type { EditorHotspot } from '../mappers'
import { HOTSPOT_ICONS_BY_KEY, ICON_GROUPS, PICKER_ICON_DEFS, TYPE_DEFAULT_ICON, NAV_SETS, isFloorChangeIcon, navIconPreview, navPickerIcon, navSetOf } from '~/shared/utils/hotspotIcons'
import { DEFAULT_NAV_COLOR, NAV_COLORS } from '~/shared/utils/navGlyphs'
import { HOTSPOT_LABEL_MAX, HOTSPOT_TEXT_MAX, defaultLabel, type EditDraft } from '~/features/editor/hotspotPayload'
import { VERSION_EXAMPLES, VERSION_NAME_MAX, type VersionNames } from '~/shared/utils/sceneVersions'
import { PLOT_STATUS_META, directionsUrl } from '~/shared/utils/viewerAdapters/landMarkers'
import type { PlotStatus } from '~/domain/hotspot'
import RoomPicker from '~/features/editor/components/RoomPicker.vue'
import type { RoomLinkInfo } from '~/features/editor/navLinks'
import HotspotTypeSwitch from '~/features/editor/components/HotspotTypeSwitch.vue'
import ScreenFields from '~/features/editor/components/ScreenFields.vue'
import type { UserHotspotType } from '~/features/editor/hotspotTypeSwitch'
import { sameFamily, type HotspotStyle } from '~/features/editor/hotspotStyle'
import { CARD_STYLES, LOOK_ICON, cardAccent, cardIconKey, isCardStyle, type CardStyle } from '~/shared/utils/viewerAdapters/cardStyles'
const isHex = (v: string | null | undefined): v is string => !!v && /^#[0-9a-f]{6}$/i.test(v)
import { youtubeId } from '~/shared/utils/viewerAdapters/mediaLightbox'
import { useApiFetch } from '~/composables/useApiFetch'

const props = defineProps<{
  visible: boolean
  hotspots: EditorHotspot[]
  selectedId: string | null
  draft: EditDraft
  otherScenes: Array<{ id: string; label: string; imageUrl?: string | null }>
  /** Suggested destinations and which rooms link here (see features/editor/navLinks). */
  roomHints?: RoomLinkInfo | null
  saving: boolean
  deleting: boolean
  /** A style copied from another hotspot (Copy style), or none. */
  copiedStyle?: HotspotStyle | null
  /** How many hotspots in this scene the copied style fits. */
  sceneStyleCount?: number
  pastingToTour?: boolean
  /** For uploading a picture to this tour. */
  spaceId?: string
}>()

const emit = defineEmits<{
  (e: 'close'): void
  (e: 'select', id: string | null): void
  (e: 'update-draft', patch: Partial<typeof props.draft>): void
  (e: 'change-type', to: UserHotspotType): void
  (e: 'save'): void
  (e: 'delete'): void
  (e: 'start-tracing'): void
  (e: 'reorder-highlights', ids: string[]): void
  (e: 'toggle-highlight-hidden', id: string, hidden: boolean): void
  (e: 'delete-highlight', id: string): void
  /** keep: start from the current points (drag / add), else draw again. */
  (e: 'redraw-plot', keep?: boolean): void
  /** Highlight: save where the camera is now as where it lands. */
  (e: 'use-view'): void
  /** Door portal: choose, in the room it opens, which way visitors face on arrival. */
  (e: 'pick-arrival'): void
  (e: 'split-plot', grid: { rows: number; cols: number }): void
  (e: 'copy-style'): void
  (e: 'paste-style'): void
  (e: 'paste-style-scene'): void
  (e: 'paste-style-tour'): void
}>()

/** "Whole tour" asks for a second click within 4 s before it changes every scene. */
const confirmTour = ref(false)
let confirmTimer: ReturnType<typeof setTimeout> | null = null
function onTourPaste() {
  if (!confirmTour.value) {
    confirmTour.value = true
    if (confirmTimer) clearTimeout(confirmTimer)
    confirmTimer = setTimeout(() => { confirmTour.value = false }, 4000)
    return
  }
  confirmTour.value = false
  if (confirmTimer) clearTimeout(confirmTimer)
  emit('paste-style-tour')
}

/** Paste only makes sense for a hotspot of the copied kind, or for its sizes and label. */
const pasteFits = computed(() => !!props.copiedStyle && sameFamily(props.copiedStyle, props.draft))
const pasteTitle = computed(() => !props.copiedStyle
  ? "Copy a hotspot's style first"
  : pasteFits.value
    ? 'Give this hotspot the copied look (Ctrl+Alt+V)'
    : 'Different kind of hotspot: only the size and label style are pasted (Ctrl+Alt+V)')

// Grid split (4-corner plots only): one block → rows × cols plots.
const gridRows = ref(2)
const gridCols = ref(5)
const gridTotal = computed(() => Math.max(0, Math.floor(gridRows.value || 0)) * Math.max(0, Math.floor(gridCols.value || 0)))
const canSplit = computed(() => props.draft.kind === 'plot' && props.draft.points?.length === 4 && !props.selectedId?.startsWith('temp_'))
function splitPlot() {
  if (!canSplit.value || gridTotal.value < 2) return
  emit('split-plot', { rows: gridRows.value, cols: gridCols.value })
}

const LAND_LABELS: Record<string, { label: string; color: string }> = {
  plot:   { label: 'Plot',   color: 'tp-badge--plot' },
  beacon: { label: 'Beacon', color: 'tp-badge--beacon' },
  road:   { label: 'Road',   color: 'tp-badge--road' },
  zone:   { label: 'Estate', color: 'tp-badge--zone' },
  object: { label: 'Highlight', color: 'tp-badge--zone' },
  area:   { label: 'Highlight area', color: 'tp-badge--zone' },
  screen: { label: 'Screen', color: 'tp-badge--media' },
}

const PLOT_STATUSES = (Object.keys(PLOT_STATUS_META) as PlotStatus[]).map(key => ({ key, ...PLOT_STATUS_META[key] }))

function typeMeta(h: { type: string; kind?: string }) {
  return (h.kind && LAND_LABELS[h.kind]) || USER_TYPES[h.type] || { label: h.type, color: '' }
}

const isLand = computed(() => Boolean(props.draft.kind))
const isHighlight = computed(() => props.draft.kind === 'object' || props.draft.kind === 'area')
// The scene's highlights, in order; the rest of the hotspots below them.
const highlights = computed(() => orderedHighlights(props.hotspots))
const others = computed(() => props.hotspots.filter(h => !isHighlightShape(h)))
const dragId = ref<string | null>(null)
const overIndex = ref(-1)
function onHlDragStart(e: DragEvent, id: string) {
  dragId.value = id
  e.dataTransfer?.setData('text/plain', id)
  if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move'
}
function reorderTo(from: number, to: number) {
  const ids = highlights.value.map(h => h.id)
  if (from < 0 || to < 0 || from === to || to >= ids.length) return
  const [id] = ids.splice(from, 1)
  ids.splice(to, 0, id!)
  emit('reorder-highlights', ids)
}
function onHlDrop(to: number) {
  const from = highlights.value.findIndex(h => h.id === dragId.value)
  dragId.value = null
  overIndex.value = -1
  reorderTo(from, to)
}
function move(i: number, d: number) { reorderTo(i, i + d) }
function setFact(i: number, key: 'label' | 'value', v: string) {
  const facts = [...(props.draft.facts ?? [])]
  facts[i] = { ...facts[i]!, [key]: v }
  updateDraft({ facts })
}
function addFact() { updateDraft({ facts: [...(props.draft.facts ?? []), { label: '', value: '' }] }) }
function removeFact(i: number) { updateDraft({ facts: (props.draft.facts ?? []).filter((_, j) => j !== i) }) }

// Accepts a pasted Google Maps link, or "lat, lng" (e.g. copied from Google
// Maps by long-pressing the entrance) and turns the latter into a directions link.
const directionsInput = ref('')
const directionsError = ref('')
watch(() => props.selectedId, () => { directionsInput.value = props.draft.url || ''; directionsError.value = '' }, { immediate: true })
function applyDirections() {
  const raw = directionsInput.value.trim()
  directionsError.value = ''
  if (!raw) { updateDraft({ url: '' }); return }
  const m = raw.match(/^(-?\d{1,2}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (m) {
    const lat = Number(m[1]), lng = Number(m[2])
    if (Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      const url = directionsUrl(lat, lng)
      directionsInput.value = url
      updateDraft({ url })
      return
    }
  }
  if (/^https?:\/\//i.test(raw)) { updateDraft({ url: raw }); return }
  directionsError.value = 'Paste a Google Maps link, or coordinates like -1.2921, 36.8219'
}

// User-facing type info
const USER_TYPES: Record<string, { label: string; color: string }> = {
  scene_link: { label: 'Move',  color: 'tp-badge--move' },
  info:       { label: 'Info',  color: 'tp-badge--info' },
  video:      { label: 'Media', color: 'tp-badge--media' },
  youtube:    { label: 'Media', color: 'tp-badge--media' },
  url:        { label: 'Link',  color: 'tp-badge--link' },
}

const showAdvanced = ref(false)

// Reset advanced when switching hotspots
watch(() => props.selectedId, () => { showAdvanced.value = false })

const effectiveIcon = computed(() =>
  props.draft.type === 'scene_link'
    ? navPickerIcon(props.draft.icon)
    : isCardStyle(props.draft.cardStyle)
      ? cardIconKey(props.draft.cardStyle, props.draft.icon) // what the card really shows
      : props.draft.icon || TYPE_DEFAULT_ICON[props.draft.type] || 'info-3d-light'
)

/** Navigation icons are picked in the Style tabs; the icon grid is for the other types. */
// Card looks use the Marzipano icons only (an older icon would replace the look's own).
const iconGroups = computed(() => ICON_GROUPS.filter(g => g.key !== 'nav' && (!isCardStyle(props.draft.cardStyle) || g.key === 'marzipano')))
/** Picking a card look also picks its Marzipano icon, unless one is already chosen. */
function chooseLook(key: CardStyle | '') {
  if (!key) { updateDraft({ cardStyle: '' }); return }
  const icon = props.draft.icon?.startsWith('mz-') ? props.draft.icon : (LOOK_ICON[key] ?? '')
  updateDraft({ cardStyle: key, icon })
}

/** Style tab: opens on the set holding the hotspot's style. */
const navSet = ref(navSetOf(props.draft.icon))
watch(() => props.selectedId, () => { navSet.value = navSetOf(props.draft.icon) })
// ── Picture upload (same presigned-PUT flow as the logo) ──
const { apiFetch } = useApiFetch()
const imageFileInput = ref<HTMLInputElement | null>(null)
const imageUploading = ref(false)
const imageError = ref('')
const IMAGE_MAX_BYTES = 10 * 1024 * 1024
async function onImageFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  imageError.value = ''
  if (!file || !props.spaceId) return
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) { imageError.value = 'Use a JPG, PNG or WebP picture.'; return }
  if (file.size > IMAGE_MAX_BYTES) { imageError.value = 'That picture is over 10 MB. Use a smaller one.'; return }
  imageUploading.value = true
  try {
    const { uploadUrl, publicUrl } = (await apiFetch(`/spaces/${props.spaceId}/hotspot-image-url`, {
      method: 'POST',
      body: { contentType: file.type, fileName: file.name },
    })) as { uploadUrl: string; publicUrl: string }
    const put = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })
    if (!put.ok) throw new Error('upload')
    updateDraft({ imageUrl: publicUrl })
  } catch {
    imageError.value = 'The picture could not be uploaded. Check your connection and try again.'
  } finally {
    imageUploading.value = false
  }
}
const videoOk = computed(() => !!youtubeId(props.draft.videoUrl?.trim()))

/** A small drawing of each look for its picker button (static SVG, in the card colour). */
function lookPic(key: string): string {
  const a = cardAccent(props.draft.cardColor).fill
  const svg = (body: string) => `<svg viewBox="0 0 48 32" width="48" height="32">${body}</svg>`
  switch (key) {
    case 'reveal': return svg(`<rect x="12" y="2" width="24" height="28" rx="2" fill="#fff"/><rect x="12" y="2" width="24" height="9" rx="2" fill="${a}"/><rect x="15" y="13" width="18" height="10" fill="#9aa3ad"/><rect x="17" y="25" width="14" height="2" fill="#555"/>`)
    case 'bubble': return svg(`<circle cx="24" cy="13" r="11" fill="#fff"/><path d="M20 22 24 29 28 22Z" fill="#fff"/><rect x="17" y="12" width="14" height="2.4" rx="1" fill="#333"/>`)
    case 'note': return svg(`<rect x="8" y="1" width="32" height="15" fill="#333"/><rect x="11" y="5" width="22" height="2" fill="#ddd"/><rect x="11" y="9" width="16" height="2" fill="#ddd"/><circle cx="24" cy="25" r="6" fill="none" stroke="#fff" stroke-width="2"/><circle cx="24" cy="25" r="3.2" fill="#fff"/>`)
    case 'flip': return svg(`<circle cx="24" cy="16" r="13" fill="#fff"/><path d="M11 16a13 13 0 0 1 26 0Z" fill="${a}"/><rect x="17" y="19" width="14" height="2" fill="#333"/>`)
    case 'tip': return svg(`<circle cx="9" cy="16" r="7" fill="${a}"/><rect x="8.2" y="13" width="1.8" height="7" fill="#fff"/><circle cx="9" cy="11" r="1.2" fill="#fff"/><rect x="20" y="5" width="26" height="22" rx="2" fill="#fff"/><rect x="20" y="5" width="26" height="7" rx="2" fill="${a}"/><rect x="23" y="15" width="20" height="9" fill="#9aa3ad"/>`)
    default: return svg(`<path d="M24 30s-9-10-9-16a9 9 0 0 1 18 0c0 6-9 16-9 16Z" fill="#e53935" stroke="#fff" stroke-width="1.5"/><circle cx="24" cy="10.5" r="1.4" fill="#fff"/><rect x="23" y="13" width="2" height="6" fill="#fff"/>`)
  }
}

/** What the chosen card look does, and what it uses. */
const cardHint = computed(() => {
  const cs = CARD_STYLES.find(c => c.key === props.draft?.cardStyle)
  if (!cs) return ''
  const usesImage = cs.key === 'reveal' || cs.key === 'tip' || cs.key === 'flip'
  return usesImage && !props.draft?.imageUrl ? `${cs.hint} Add a cover image below for the picture.` : cs.hint
})
const currentNavSet = computed(() => NAV_SETS.find(s => s.key === navSet.value) ?? NAV_SETS[0]!)

const isMediaType = computed(() => props.draft.type === 'video' || props.draft.type === 'youtube')
const isYouTube = computed(() => props.draft.type === 'youtube')

function onUrlInput(val: string) {
  const isYT = /youtu(\.be|be\.com)/.test(val)
  emit('update-draft', { url: val, type: isYT ? 'youtube' : (isMediaType.value ? 'video' : props.draft.type) })
}

function updateDraft(patch: Partial<typeof props.draft>) {
  emit('update-draft', patch)
}

/** Switching style also swaps the default label, but never one the owner typed. */
function setLinkStyle(style: 'interior' | 'door' | 'versions' | undefined) {
  const label = props.draft.label.trim()
  const isDefault = !label || label === 'Go to next room' || label === 'See interior' || label === 'Two versions'
  updateDraft({
    linkStyle: style,
    // A view means something else per style (door: arrival; day / night: lining up).
    ...((style === 'versions') !== (props.draft.linkStyle === 'versions') ? { view: undefined } : {}),
    ...(style === 'versions' && !props.draft.versions ? { versions: [...VERSION_EXAMPLES[0]!] as VersionNames } : {}),
    ...(isDefault ? { label: defaultLabel({ type: 'scene_link', linkStyle: style }) } : {}),
  })
}

function setVersionName(i: 0 | 1, name: string) {
  const next: VersionNames = [props.draft.versions?.[0] ?? '', props.draft.versions?.[1] ?? '']
  next[i] = name
  updateDraft({ versions: next })
}

/** Drawn as a pill on the photo: no arrow back, floor style or doorway to set. */
const isBadge = computed(() => props.draft.linkStyle === 'interior' || props.draft.linkStyle === 'versions')

/** Door portals are behind ?doors=1 until signed off; a door already set stays editable. */
const showDoorStyle = computed(() => doorPortalsOn() || props.draft.linkStyle === 'door')
</script>

<template>
  <Transition name="panel-slide">
    <aside
      v-if="visible"
      class="hs-panel editor-glass fixed z-40 flex flex-col pointer-events-auto shadow-2xl overflow-hidden
             inset-x-4 bottom-24 max-h-[75vh] rounded-[2rem]
             sm:inset-auto sm:right-5 sm:top-1/2 sm:-translate-y-1/2 sm:w-[300px] sm:max-h-[88vh] sm:rounded-3xl"
    >

      <!-- ── Header ── -->
      <div class="hs-header">
        <div>
          <h2 class="hs-title">{{ selectedId ? 'Edit Hotspot' : 'Hotspots' }}</h2>
          <p class="hs-subtitle">{{ selectedId ? 'Changes preview live' : `${hotspots.length} on this scene` }}</p>
        </div>
        <button class="hs-close" @click="$emit('close')" aria-label="Close panel">
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
            <path d="M18 6L6 18M6 6l12 12"/>
          </svg>
        </button>
      </div>

      <!-- ══════════════════════════════════
           LIST VIEW (no hotspot selected)
      ══════════════════════════════════ -->
      <div v-if="!selectedId" class="hs-list custom-scrollbar">
        <div v-if="hotspots.length === 0" class="hs-empty">
          <div class="hs-empty-icon">
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5">
              <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z"/><circle cx="12" cy="10" r="3"/>
            </svg>
          </div>
          <p class="hs-empty-title">No hotspots yet</p>
          <p class="hs-empty-hint">Click the hotspot tool, pick a type, then click on the scene to place one.</p>
        </div>

        <!-- Highlights: their order is the order a guided visit shows them -->
        <section v-if="highlights.length" class="hs-hl" aria-labelledby="hs-hl-title">
          <div class="hs-hl__head">
            <span id="hs-hl-title" class="hs-section-title">Highlights</span>
            <span class="hs-hl__hint">{{ highlights.length > 1 ? 'Drag to set the order' : '' }}</span>
          </div>
          <ol class="hs-hl__list">
            <li
              v-for="(hs, i) in highlights"
              :key="hs.id"
              class="hs-hl__row"
              :class="{ 'is-hidden': hs.hidden, 'is-drag': dragId === hs.id, 'is-over': overIndex === i && dragId && dragId !== hs.id }"
              :draggable="highlights.length > 1"
              @dragstart="onHlDragStart($event, hs.id)"
              @dragover.prevent="overIndex = i"
              @drop.prevent="onHlDrop(i)"
              @dragend="dragId = null; overIndex = -1"
            >
              <span v-if="highlights.length > 1" class="hs-hl__grip" aria-hidden="true">
                <svg width="10" height="14" viewBox="0 0 10 14" fill="currentColor"><circle cx="2" cy="2" r="1.4"/><circle cx="8" cy="2" r="1.4"/><circle cx="2" cy="7" r="1.4"/><circle cx="8" cy="7" r="1.4"/><circle cx="2" cy="12" r="1.4"/><circle cx="8" cy="12" r="1.4"/></svg>
              </span>
              <span class="hs-hl__num">{{ i + 1 }}</span>
              <button type="button" class="hs-hl__name" @click="$emit('select', hs.id)">
                <span>{{ hs.label || 'Unnamed highlight' }}</span>
                <small>{{ hs.hidden ? 'Hidden from visitors' : hs.display === 'focus' ? 'Focus' : hs.kind === 'area' ? 'Area' : 'Object' }}</small>
              </button>
              <button v-if="highlights.length > 1" type="button" class="hs-hl__btn hs-hl__move" :disabled="i === 0" :aria-label="`Move ${hs.label || 'highlight'} up`" @click="move(i, -1)">↑</button>
              <button v-if="highlights.length > 1" type="button" class="hs-hl__btn hs-hl__move" :disabled="i === highlights.length - 1" :aria-label="`Move ${hs.label || 'highlight'} down`" @click="move(i, 1)">↓</button>
              <button type="button" class="hs-hl__btn" :aria-pressed="!!hs.hidden" :aria-label="hs.hidden ? `Show ${hs.label || 'highlight'} to visitors` : `Hide ${hs.label || 'highlight'} from visitors`" :title="hs.hidden ? 'Show to visitors' : 'Hide from visitors'" @click="$emit('toggle-highlight-hidden', hs.id, !hs.hidden)">
                <svg v-if="!hs.hidden" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>
                <svg v-else width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 3l18 18M10.6 5.1A10.8 10.8 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4.2M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a10 10 0 0 0 5.4-1.6"/></svg>
              </button>
              <button type="button" class="hs-hl__btn hs-hl__del" :aria-label="`Delete ${hs.label || 'highlight'}`" title="Delete (Ctrl+Z brings it back)" @click="$emit('delete-highlight', hs.id)">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/></svg>
              </button>
            </li>
          </ol>
          <span v-if="others.length" class="hs-section-title hs-hl__others">Other hotspots</span>
        </section>

        <button
          v-for="hs in others"
          :key="hs.id"
          class="hs-item"
          @click="$emit('select', hs.id)"
        >
          <div class="hs-item-icon">
            <svg v-if="hs.kind === 'screen'" class="w-full h-full" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
              <path d="M3.5 6.5 L20.5 4.5 L20.5 17.5 L3.5 15.5 Z"/>
              <path d="M10 8.6v5l4.2-2.5z" fill="currentColor" stroke="none"/>
            </svg>
            <img
              v-else
              :src="hs.type === 'scene_link' ? navIconPreview(hs.icon, hs.navColor) : isCardStyle(hs.cardStyle) ? HOTSPOT_ICONS_BY_KEY[cardIconKey(hs.cardStyle, hs.icon) || 'mz-ring'] : HOTSPOT_ICONS_BY_KEY[hs.icon || TYPE_DEFAULT_ICON[hs.type] || 'info-3d-light']"
              class="w-full h-full object-contain"
              draggable="false"
              alt=""
            />
          </div>
          <div class="hs-item-body">
            <p class="hs-item-label">{{ hs.label || 'Unnamed hotspot' }}</p>
            <p class="hs-item-type">
              {{ typeMeta(hs).label }}
              <template v-if="hs.kind === 'plot'"> · <span :style="{ color: PLOT_STATUS_META[hs.plotStatus || 'available'].color }">{{ PLOT_STATUS_META[hs.plotStatus || 'available'].label }}</span></template>
            </p>
          </div>
          <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="hs-item-arrow">
            <path d="M9 18l6-6-6-6"/>
          </svg>
        </button>
      </div>

      <!-- ══════════════════════════════════
           EDIT VIEW (hotspot selected)
      ══════════════════════════════════ -->
      <template v-else>
        <!-- Back -->
        <button class="hs-back" @click="$emit('select', null)">
          <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" class="hs-back-arrow">
            <path d="M15 18l-6-6 6-6"/>
          </svg>
          All hotspots
        </button>

        <!-- Scrollable body -->
        <div class="hs-edit-scroll custom-scrollbar">

          <!-- ── TYPE — any non-land hotspot can switch, keeping what was typed ── -->
          <div class="hs-section">
            <span class="hs-section-title">Type</span>
            <span v-if="isLand" class="hs-type-badge" :class="typeMeta(draft).color">
              {{ typeMeta(draft).label }}
            </span>
            <HotspotTypeSwitch
              v-else
              :type="draft.type"
              :can-move="otherScenes.length > 0"
              @change="emit('change-type', $event)"
            />
          </div>

          <div class="hs-divider" />

          <!-- ── CONTENT ── -->
          <div class="hs-section hs-section--gap">
            <span class="hs-section-title">Content</span>

            <!-- Label (all types) -->
            <div class="hs-field">
              <label class="hs-field-label">Label</label>
              <input
                class="hs-input"
                :value="draft.label"
                :placeholder="draft.kind === 'screen' ? 'e.g. Show flat walk-through' : draft.kind === 'plot' ? 'e.g. Plot 4' : draft.kind === 'beacon' ? 'e.g. Beacon PL/23' : draft.kind === 'road' ? 'e.g. Old Namanga Road' : draft.kind === 'zone' ? 'e.g. Phase 2' : isHighlight ? 'e.g. Corner sofa' : 'e.g. Living Room'"
                :maxlength="HOTSPOT_LABEL_MAX"
                @input="updateDraft({ label: ($event.target as HTMLInputElement).value })"
              />
            </div>

            <p v-if="draft.kind === 'screen'" class="hs-field-help hs-screen-name-help">Shown full screen and read out by screen readers.</p>

            <!-- Screen: what it shows, how it plays, its corners -->
            <ScreenFields
              v-if="draft.kind === 'screen'"
              :key="selectedId ?? ''"
              :draft="draft"
              :space-id="spaceId"
              @update-draft="updateDraft"
              @redraw="$emit('redraw-plot', $event)"
            />

            <!-- Plot: status / size / price / boundary -->
            <template v-if="draft.kind === 'plot'">
              <div class="hs-field">
                <label class="hs-field-label">Status</label>
                <div class="hs-status-row">
                  <button
                    v-for="st in PLOT_STATUSES"
                    :key="st.key"
                    class="hs-status-btn"
                    :class="{ 'hs-status-btn--on': (draft.plotStatus || 'available') === st.key }"
                    :style="{ '--st-color': st.color }"
                    @click="updateDraft({ plotStatus: st.key })"
                  >{{ st.label }}</button>
                </div>
              </div>
              <div class="hs-field-row">
                <div class="hs-field">
                  <label class="hs-field-label">Size</label>
                  <input class="hs-input" :value="draft.plotSize" maxlength="40" placeholder="50×100 ft"
                    @input="updateDraft({ plotSize: ($event.target as HTMLInputElement).value })" />
                </div>
                <div class="hs-field">
                  <label class="hs-field-label">Price</label>
                  <input class="hs-input" :value="draft.plotPrice" maxlength="40" placeholder="KES 1.2M"
                    @input="updateDraft({ plotPrice: ($event.target as HTMLInputElement).value })" />
                </div>
              </div>
              <div class="hs-field">
                <label class="hs-field-label">Boundary</label>
                <div class="hs-boundary">
                  <span>{{ draft.points?.length || 0 }} corners</span>
                  <button class="hs-btn-trace hs-btn-trace--quiet" @click="$emit('redraw-plot', true)">Edit points</button>
                  <button class="hs-btn-trace" @click="$emit('redraw-plot')">Redraw boundary</button>
                </div>
              </div>

              <!-- Grid split: a 4-corner block becomes many plots in one go -->
              <div v-if="draft.points?.length === 4" class="hs-field hs-grid-box">
                <label class="hs-field-label">Split block into plots</label>
                <div class="hs-grid-row">
                  <label class="hs-grid-num">
                    <input class="hs-input" type="number" min="1" max="30" v-model.number="gridRows" />
                    <span>rows</span>
                  </label>
                  <span class="hs-grid-x">×</span>
                  <label class="hs-grid-num">
                    <input class="hs-input" type="number" min="1" max="30" v-model.number="gridCols" />
                    <span>across</span>
                  </label>
                </div>
                <button class="hs-btn-trace hs-btn-grid" :disabled="!canSplit || gridTotal < 2 || gridTotal > 200" @click="splitPlot">
                  Create {{ gridTotal }} plots
                </button>
                <p class="hs-field-help">
                  {{ canSplit ? 'Plots follow the ground perspective and copy this plot’s status, size and price. Rows run from your 1st corner to your 4th.' : 'Saving… try again in a moment.' }}
                </p>
              </div>
            </template>

            <!-- Estate outline -->
            <div v-if="draft.kind === 'zone'" class="hs-field">
              <label class="hs-field-label">Outline</label>
              <div class="hs-boundary">
                <span>{{ draft.points?.length || 0 }} corners</span>
                <button class="hs-btn-trace hs-btn-trace--quiet" @click="$emit('redraw-plot', true)">Edit points</button>
                  <button class="hs-btn-trace" @click="$emit('redraw-plot')">Redraw outline</button>
              </div>
            </div>

            <!-- Road arrow -->
            <div v-if="draft.kind === 'road' && (draft.points?.length || 0) >= 2" class="hs-field">
              <div class="hs-slider-header">
                <label class="hs-field-label">Arrow width</label>
                <span class="hs-slider-val">{{ Math.round((draft.arrowWidth ?? 1) * 100) }}%</span>
              </div>
              <input
                class="hs-range"
                type="range"
                :value="draft.arrowWidth ?? 1"
                min="0.3" max="3" step="0.05"
                @input="updateDraft({ arrowWidth: Number(($event.target as HTMLInputElement).value) })"
              />
              <div class="hs-boundary" style="margin-top: 8px">
                <span>{{ draft.points?.length }} points</span>
                <button class="hs-btn-trace hs-btn-trace--quiet" @click="$emit('redraw-plot', true)">Edit points</button>
                  <button class="hs-btn-trace" @click="$emit('redraw-plot')">Redraw arrow</button>
              </div>
            </div>

            <!-- Road: directions -->
            <div v-if="draft.kind === 'road'" class="hs-field">
              <label class="hs-field-label">Directions <span class="hs-optional">optional</span></label>
              <input
                class="hs-input"
                v-model="directionsInput"
                placeholder="Google Maps link or -1.2921, 36.8219"
                @blur="applyDirections"
                @keydown.enter="applyDirections"
              />
              <p v-if="directionsError" class="hs-field-error">{{ directionsError }}</p>
              <p v-else class="hs-field-help">Buyers get a "Get directions" button that opens Google Maps.</p>
            </div>

            <!-- Highlight: an outlined object or area that opens like a spotlight -->
            <template v-if="isHighlight">
              <div class="hs-field">
                <label class="hs-field-label">What it is</label>
                <div class="hs-seg" role="radiogroup" aria-label="What the highlight is">
                  <button type="button" role="radio" :aria-checked="draft.kind === 'object'" :class="{ on: draft.kind === 'object' }" @click="updateDraft({ kind: 'object' })">An object</button>
                  <button type="button" role="radio" :aria-checked="draft.kind === 'area'" :class="{ on: draft.kind === 'area' }" @click="updateDraft({ kind: 'area' })">An area</button>
                </div>
              </div>
              <div class="hs-field">
                <label class="hs-field-label">Small heading <span class="hs-optional">optional</span></label>
                <input class="hs-input" :value="draft.tag" maxlength="30" :placeholder="draft.kind === 'area' ? 'e.g. Parking' : 'e.g. Seating'" @input="updateDraft({ tag: ($event.target as HTMLInputElement).value })" />
                <p class="hs-field-help">Shown in capitals above the name when it opens. Empty: "{{ draft.kind === 'area' ? 'Area' : 'Highlight' }}". Visitors tap the name on the tag.</p>
              </div>
              <div class="hs-field">
                <label class="hs-field-label">Outline</label>
                <div class="hs-boundary">
                  <span>{{ draft.points?.length || 0 }} points</span>
                  <button class="hs-btn-trace hs-btn-trace--quiet" @click="$emit('redraw-plot', true)">Edit points</button>
                  <button class="hs-btn-trace" @click="$emit('redraw-plot')">Redraw outline</button>
                </div>
              </div>
            </template>

            <!-- Info: description -->
            <div v-if="draft.type === 'info' && draft.kind !== 'screen'" class="hs-field">
              <label class="hs-field-label">{{ draft.kind === 'plot' ? 'Notes for buyers' : 'Description' }}</label>
              <textarea
                class="hs-input hs-input--textarea"
                :value="draft.description"
                :placeholder="draft.kind === 'plot' ? 'e.g. Corner plot, ready title, water & power on site' : isHighlight ? 'One sentence a line. Visitors read (or hear) them in turn.' : 'Add a description…'"
                :maxlength="HOTSPOT_TEXT_MAX"
                rows="4"
                @input="updateDraft({ description: ($event.target as HTMLTextAreaElement).value })"
              />
            </div>

            <template v-if="isHighlight">
              <div class="hs-field">
                <label class="hs-field-label">Key facts <span class="hs-optional">optional</span></label>
                <div v-for="(f, i) in draft.facts ?? []" :key="i" class="hs-fact">
                  <input class="hs-input" :value="f.label" maxlength="40" placeholder="e.g. Seats" :aria-label="`Fact ${i + 1} name`" @input="setFact(i, 'label', ($event.target as HTMLInputElement).value)" />
                  <input class="hs-input" :value="f.value" maxlength="60" placeholder="e.g. 6 people" :aria-label="`Fact ${i + 1} value`" @input="setFact(i, 'value', ($event.target as HTMLInputElement).value)" />
                  <button type="button" class="hs-fact__x" :aria-label="`Remove fact ${i + 1}`" @click="removeFact(i)">×</button>
                </div>
                <button v-if="(draft.facts?.length ?? 0) < 8" type="button" class="hs-btn-trace" @click="addFact">Add a fact</button>
              </div>
              <div class="hs-field">
                <label class="hs-field-label">When it opens</label>
                <div class="hs-seg" role="radiogroup" aria-label="When it opens">
                  <button type="button" role="radio" :aria-checked="draft.display !== 'focus'" :class="{ on: draft.display !== 'focus' }" @click="updateDraft({ display: 'tag' })">Outline it</button>
                  <button type="button" role="radio" :aria-checked="draft.display === 'focus'" :class="{ on: draft.display === 'focus' }" @click="updateDraft({ display: 'focus' })">Focus: dim the rest</button>
                </div>
              </div>
              <label class="hs-check">
                <input type="checkbox" :checked="draft.ask !== false" @change="updateDraft({ ask: ($event.target as HTMLInputElement).checked })" />
                <span>"Ask about this" button (opens WhatsApp with its name)</span>
              </label>
              <div class="hs-field">
                <label class="hs-field-label">Where the camera lands</label>
                <div class="hs-boundary">
                  <span>{{ draft.view ? 'Your saved view' : 'Centred on the outline' }}</span>
                  <button class="hs-btn-trace" @click="$emit('use-view')">Use the current view</button>
                  <button v-if="draft.view" class="hs-btn-trace" @click="updateDraft({ view: undefined })">Reset</button>
                </div>
              </div>
            </template>

            <!-- Info: the look (standard pin, or an animated card) -->
            <div v-if="draft.type === 'info' && !isLand" class="hs-field">
              <label class="hs-field-label" id="hs-card-look">Look</label>
              <div class="hs-card-looks" role="radiogroup" aria-labelledby="hs-card-look">
                <button
                  type="button" role="radio" class="hs-card-look"
                  :class="{ 'hs-card-look--on': !draft.cardStyle }" :aria-checked="!draft.cardStyle"
                  @click="chooseLook('')"
                ><span class="hs-card-look__pic" aria-hidden="true" v-html="lookPic('')" /><span>Standard</span></button>
                <button
                  v-for="cs in CARD_STYLES" :key="cs.key"
                  type="button" role="radio" class="hs-card-look"
                  :class="{ 'hs-card-look--on': draft.cardStyle === cs.key }" :aria-checked="draft.cardStyle === cs.key"
                  :title="cs.hint"
                  @click="chooseLook(cs.key)"
                ><span class="hs-card-look__pic" aria-hidden="true" v-html="lookPic(cs.key)" /><span>{{ cs.label }}</span></button>
              </div>
              <p v-if="cardHint" class="hs-hint">{{ cardHint }}</p>
              <div v-if="draft.cardStyle" class="hs-card-colors" role="radiogroup" aria-label="Card colour">
                <button
                  v-for="c in NAV_COLORS" :key="c.key"
                  type="button" role="radio" class="hs-card-color"
                  :class="{ 'hs-card-color--on': (draft.cardColor || 'blue') === c.key }"
                  :aria-checked="(draft.cardColor || 'blue') === c.key"
                  :aria-label="c.label" :title="c.label" :style="{ background: c.fill }"
                  @click="updateDraft({ cardColor: c.key })"
                />
                <label class="hs-card-color hs-card-color--custom" :class="{ 'hs-card-color--on': isHex(draft.cardColor) }" title="Any colour" :style="isHex(draft.cardColor) ? { background: draft.cardColor } : undefined">
                  <input type="color" class="hs-color-input" aria-label="Any card colour" :value="isHex(draft.cardColor) ? draft.cardColor : '#1e88e5'" @input="updateDraft({ cardColor: ($event.target as HTMLInputElement).value })" />
                  <span v-if="!isHex(draft.cardColor)" aria-hidden="true">+</span>
                </label>
              </div>
              <div v-if="draft.cardStyle && draft.cardStyle !== 'note'" class="hs-card-icon-colors">
                <span class="hs-field-label">Icon colour</span>
                <div class="hs-card-colors" role="radiogroup" aria-label="Icon colour">
                  <button type="button" role="radio" class="hs-card-color" :class="{ 'hs-card-color--on': !draft.cardIconColor }" :aria-checked="!draft.cardIconColor" aria-label="White" title="White" style="background:#ffffff" @click="updateDraft({ cardIconColor: '' })" />
                  <button type="button" role="radio" class="hs-card-color" :class="{ 'hs-card-color--on': draft.cardIconColor === 'dark' }" :aria-checked="draft.cardIconColor === 'dark'" aria-label="Dark" title="Dark" style="background:#1d2127" @click="updateDraft({ cardIconColor: 'dark' })" />
                  <label class="hs-card-color hs-card-color--custom" :class="{ 'hs-card-color--on': isHex(draft.cardIconColor) }" title="Any colour" :style="isHex(draft.cardIconColor) ? { background: draft.cardIconColor } : undefined">
                    <input type="color" class="hs-color-input" aria-label="Any icon colour" :value="isHex(draft.cardIconColor) ? draft.cardIconColor : '#ffffff'" @input="updateDraft({ cardIconColor: ($event.target as HTMLInputElement).value })" />
                    <span v-if="!isHex(draft.cardIconColor)" aria-hidden="true">+</span>
                  </label>
                </div>
              </div>
            </div>

            <!-- Info: a picture (uploaded or a link), and an optional YouTube video.
                 Both open full screen when a visitor taps them on the card. -->
            <div v-if="draft.type === 'info' && !isLand" class="hs-field">
              <label class="hs-field-label">Picture <span class="hs-optional">optional</span></label>
              <div v-if="draft.imageUrl" class="hs-image-preview" :style="`background-image: url('${draft.imageUrl}')`" />
              <input ref="imageFileInput" type="file" accept="image/jpeg,image/png,image/webp" class="hs-file-hidden" @change="onImageFile" />
              <div class="hs-image-row">
                <button type="button" class="hs-upload-btn" :disabled="imageUploading || !spaceId" @click="imageFileInput?.click()">
                  {{ imageUploading ? 'Uploading…' : draft.imageUrl ? 'Replace picture' : 'Upload picture' }}
                </button>
                <button v-if="draft.imageUrl" type="button" class="hs-link-btn" @click="updateDraft({ imageUrl: '' })">Remove</button>
              </div>
              <p v-if="imageError" class="hs-hint hs-hint--err" role="alert">{{ imageError }}</p>
              <input
                class="hs-input"
                :value="draft.imageUrl"
                placeholder="or paste a link: https://…image.jpg"
                aria-label="Picture link"
                @input="updateDraft({ imageUrl: ($event.target as HTMLInputElement).value })"
              />
            </div>
            <div v-if="draft.type === 'info' && !isLand" class="hs-field">
              <label class="hs-field-label" for="hs-video-url">YouTube video <span class="hs-optional">optional</span></label>
              <input
                id="hs-video-url"
                class="hs-input"
                :value="draft.videoUrl"
                placeholder="https://youtu.be/…"
                @input="updateDraft({ videoUrl: ($event.target as HTMLInputElement).value })"
              />
              <p v-if="draft.videoUrl && !videoOk" class="hs-hint hs-hint--err">That isn't a YouTube link. Paste the link from YouTube's Share button.</p>
              <p v-else-if="draft.videoUrl" class="hs-hint">The card shows the video's still with a play button; it plays full screen when tapped.</p>
            </div>

            <!-- Scene link: destination -->
            <div v-if="draft.type === 'scene_link'" class="hs-field">
              <label class="hs-field-label">Destination</label>
              <div v-if="otherScenes.length === 0" class="hs-hint-box">
                Add another scene to enable navigation hotspots.
              </div>
              <RoomPicker
                v-else
                :scenes="otherScenes"
                :hints="roomHints"
                :return-toggle="!isBadge"
                :model-value="draft.targetSceneId"
                @update:model-value="updateDraft({ targetSceneId: $event })"
              />
            </div>

            <!-- Scene link: floor chevron (walk) or a badge on an object (see inside a car) -->
            <div v-if="draft.type === 'scene_link'" class="hs-field">
              <label class="hs-field-label">Show as</label>
              <div class="hs-status-row hs-status-row--2">
                <button
                  class="hs-status-btn"
                  :class="{ 'hs-status-btn--on': !draft.linkStyle }"
                  style="--st-color: #ffffff"
                  @click="setLinkStyle(undefined)"
                >Floor arrow</button>
                <button
                  v-if="showDoorStyle"
                  class="hs-status-btn"
                  :class="{ 'hs-status-btn--on': draft.linkStyle === 'door' }"
                  style="--st-color: #ffffff"
                  @click="setLinkStyle('door')"
                >Door</button>
                <button
                  class="hs-status-btn"
                  :class="{ 'hs-status-btn--on': draft.linkStyle === 'interior' }"
                  style="--st-color: #ffffff"
                  @click="setLinkStyle('interior')"
                >See interior badge</button>
                <button
                  class="hs-status-btn"
                  :class="{ 'hs-status-btn--on': draft.linkStyle === 'versions' }"
                  style="--st-color: #ffffff"
                  @click="setLinkStyle('versions')"
                >Two versions</button>
              </div>
              <p v-if="draft.linkStyle === 'interior'" class="hs-hint">
                Place it on the car. Visitors get a "Back to showroom" button while inside.
              </p>
              <p v-else-if="draft.linkStyle === 'versions'" class="hs-hint">
                For two photos of the same spot, like day and night, or with and without people. Add it in one scene and pick the other as the destination. Visitors get a switch in both, not an arrow.
              </p>
              <p v-else-if="draft.linkStyle === 'door'" class="hs-hint">
                Visitors see the real door with a faint edge and the room name. It lights up when they point at it, and tapping it walks them through. Trace the door's 4 corners below.
              </p>
            </div>

            <!-- Two versions: their names, then the turn between the two photos -->
            <template v-if="draft.type === 'scene_link' && draft.linkStyle === 'versions'">
              <div class="hs-field">
                <label class="hs-field-label" for="hs-version-0">Name of this scene's version</label>
                <input id="hs-version-0" class="hs-input" :value="draft.versions?.[0] ?? ''" :maxlength="VERSION_NAME_MAX" placeholder="e.g. With people" @input="setVersionName(0, ($event.target as HTMLInputElement).value)" />
              </div>
              <div class="hs-field">
                <label class="hs-field-label" for="hs-version-1">Name of the other version</label>
                <input id="hs-version-1" class="hs-input" :value="draft.versions?.[1] ?? ''" :maxlength="VERSION_NAME_MAX" placeholder="e.g. Without people" @input="setVersionName(1, ($event.target as HTMLInputElement).value)" />
              </div>
              <div class="hs-field">
                <label class="hs-field-label">Examples</label>
                <div class="hs-status-row hs-status-row--2">
                  <button
                    v-for="ex in VERSION_EXAMPLES"
                    :key="ex[0]"
                    type="button"
                    class="hs-status-btn hs-status-btn--example"
                    :class="{ 'hs-status-btn--on': draft.versions?.[0] === ex[0] && draft.versions?.[1] === ex[1] }"
                    style="--st-color: #ffffff"
                    @click="updateDraft({ versions: [ex[0], ex[1]] })"
                  >{{ ex[0] }} / {{ ex[1] }}</button>
                </div>
                <p class="hs-hint">These names are what visitors see on the switch.</p>
              </div>
              <div class="hs-field">
                <label class="hs-field-label">Line up the photos</label>
                <div class="hs-spatial-actions">
                  <button type="button" class="hs-btn-trace" :disabled="!draft.targetSceneId" @click="$emit('pick-arrival')">
                    {{ draft.view ? 'Line up again' : 'Line up in the other scene' }}
                  </button>
                </div>
                <p class="hs-hint">Drag this badge onto something seen in both photos, like a sign. Then centre the same thing in the other scene. Visitors keep facing the same way when they switch.</p>
              </div>
            </template>

            <!-- Door portal: which way visitors face once through -->
            <div v-if="draft.type === 'scene_link' && draft.linkStyle === 'door'" class="hs-field">
              <label class="hs-field-label">Arrive facing</label>
              <div class="hs-spatial-actions">
                <button type="button" class="hs-btn-trace" :disabled="!draft.targetSceneId || draft.corners?.length !== 4" @click="$emit('pick-arrival')">
                  {{ draft.view ? 'Choose again' : 'Choose in the next room' }}
                </button>
                <button
                  v-if="draft.view"
                  type="button"
                  class="hs-btn-clear-trace"
                  aria-label="Remove the arrival view"
                  @click="updateDraft({ view: undefined })"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <p class="hs-hint">
                {{ draft.view
                  ? 'Set. Visitors arrive facing the view you chose.'
                  : draft.corners?.length === 4
                    ? 'Not set: visitors face the way they were walking. Choose it to be sure.'
                    : 'Trace the door first, then choose which way visitors face once through.' }}
              </p>
            </div>

            <!-- Media: URL -->
            <div v-if="isMediaType" class="hs-field">
              <label class="hs-field-label">
                Video URL
                <span v-if="isYouTube" class="hs-yt-tag">YouTube</span>
              </label>
              <input
                class="hs-input"
                :value="draft.url"
                placeholder="Paste YouTube or video URL…"
                @input="onUrlInput(($event.target as HTMLInputElement).value)"
              />
            </div>

            <!-- Link: URL + shortcuts -->
            <div v-if="draft.type === 'url'" class="hs-field">
              <label class="hs-field-label">Link URL</label>
              <input
                class="hs-input"
                :value="draft.url"
                type="url"
                placeholder="https://…"
                @input="updateDraft({ url: ($event.target as HTMLInputElement).value })"
              />
              <div class="hs-shortcuts">
                <button class="hs-shortcut" @click="updateDraft({ url: 'https://wa.me/' })">WhatsApp</button>
                <button class="hs-shortcut" @click="updateDraft({ url: 'tel:' })">Call</button>
                <button class="hs-shortcut" @click="updateDraft({ url: 'mailto:' })">Email</button>
              </div>
            </div>
          </div>

          <template v-if="!isLand">
          <div class="hs-divider" />

          <!-- ── APPEARANCE ── -->
          <div class="hs-section hs-section--gap">
            <span class="hs-section-title">Appearance</span>

            <!-- Navigation colour -->
            <div v-if="draft.type === 'scene_link'" class="hs-field">
              <label class="hs-field-label" id="hs-nav-colour">Colour</label>
              <div class="hs-nav-colors" role="radiogroup" aria-labelledby="hs-nav-colour">
                <button
                  v-for="c in NAV_COLORS"
                  :key="c.key"
                  type="button"
                  role="radio"
                  class="hs-nav-color"
                  :class="{ 'hs-nav-color--on': (draft.navColor || DEFAULT_NAV_COLOR) === c.key }"
                  :aria-checked="(draft.navColor || DEFAULT_NAV_COLOR) === c.key"
                  :title="c.label"
                  @click="updateDraft({ navColor: c.key === DEFAULT_NAV_COLOR ? '' : c.key })"
                >
                  <span class="hs-nav-color-dot" :style="{ background: c.fill }" />
                  <span class="hs-nav-color-name">{{ c.label }}</span>
                </button>
              </div>
            </div>

            <!-- Navigation style: one tab per kind of place -->
            <div v-if="draft.type === 'scene_link'" class="hs-field">
              <label class="hs-field-label">Style</label>
              <div class="hs-nav-sets" role="tablist" aria-label="Kind of place">
                <button
                  v-for="set in NAV_SETS"
                  :key="set.key"
                  type="button"
                  role="tab"
                  class="hs-nav-set"
                  :class="{ 'hs-nav-set--on': navSet === set.key }"
                  :aria-selected="navSet === set.key"
                  @click="navSet = set.key"
                >{{ set.label }}</button>
              </div>
              <div class="hs-nav-styles" role="tabpanel">
                <button
                  v-for="icon in currentNavSet.icons"
                  :key="icon.key"
                  type="button"
                  class="hs-nav-style"
                  :class="{ 'hs-nav-style--on': effectiveIcon === icon.key }"
                  :aria-pressed="effectiveIcon === icon.key"
                  @click="updateDraft({ icon: icon.key })"
                >
                  <img :src="navIconPreview(icon.key, draft.navColor)" alt="" draggable="false" />
                  <span>{{ icon.label }}</span>
                </button>
              </div>
            </div>

            <!-- Floor badge: lifts, stairs, escalators -->
            <div v-if="draft.type === 'scene_link' && isFloorChangeIcon(draft.icon)" class="hs-field">
              <label class="hs-field-label" for="hs-floor-label">Goes to floor</label>
              <input
                id="hs-floor-label"
                class="hs-input hs-input--floor"
                :value="draft.floorLabel || ''"
                maxlength="3"
                placeholder="e.g. G, 1, LG"
                autocapitalize="characters"
                @input="updateDraft({ floorLabel: ($event.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '') })"
              />
              <p class="hs-hint">Shown as a badge on the sign, like the number on a lift button. Leave empty for none.</p>
            </div>

            <!-- Traced doorway -->
            <div v-if="draft.type === 'scene_link' && !isBadge" class="hs-field">
              <label class="hs-field-label">Doorway</label>
              <div class="hs-spatial-actions">
                <button type="button" class="hs-btn-trace" @click="$emit('start-tracing')">
                  {{ draft.corners?.length === 4 ? 'Trace again' : 'Trace the doorway' }}
                </button>
                <button
                  v-if="draft.corners?.length === 4"
                  type="button"
                  class="hs-btn-clear-trace"
                  aria-label="Remove the doorway outline"
                  @click="updateDraft({ corners: undefined })"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                    <path d="M18 6L6 18M6 6l12 12"/>
                  </svg>
                </button>
              </div>
              <p class="hs-hint">
                {{ draft.corners?.length === 4
                  ? 'Visitors see this doorway outlined, with the room name above it. Tapping it walks through.'
                  : 'Click the 4 corners of the door frame. Visitors then see it outlined, with the room name above it.' }}
              </p>
            </div>

            <!-- Icon grid -->
            <div v-if="draft.type !== 'scene_link'" class="hs-field">
              <label class="hs-field-label">Icon</label>
              <p v-if="isCardStyle(draft.cardStyle)" class="hs-hint">{{ draft.cardStyle === 'note' ? 'The ring note draws its own ring; the icon shows in the hotspot list.' : 'Card looks use the Marzipano icons.' }}</p>
              <div class="hs-icon-groups">
                <div v-for="group in iconGroups" :key="group.key" class="hs-icon-group">
                  <span class="hs-icon-group-label">{{ group.label }}</span>
                  <div class="hs-icon-grid">
                    <button
                      v-for="iconDef in PICKER_ICON_DEFS.filter(d => d.group === group.key)"
                      :key="iconDef.key"
                      :title="iconDef.label"
                      class="hs-icon-btn"
                      :class="effectiveIcon === iconDef.key ? 'hs-icon-btn--active' : ''"
                      @click="updateDraft({ icon: iconDef.key })"
                    >
                      <img :src="iconDef.group === 'nav' ? navIconPreview(iconDef.key, draft.navColor) : iconDef.url" class="w-full h-full object-contain" draggable="false" :alt="iconDef.label" />
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <!-- Label style -->
            <div class="hs-field">
              <label class="hs-field-label">Label Style</label>
              <p v-if="isCardStyle(draft.cardStyle)" class="hs-hint">On a card look only Bold is used: the card sets the text colour so it stays readable.</p>
              <div class="hs-label-style-row">
                <!-- Color swatches -->
                <div class="hs-label-colors">
                  <button
                    class="hs-label-color-btn"
                    :class="(!draft.labelColor || draft.labelColor === '#ffffff') ? 'hs-label-color-btn--active' : ''"
                    title="White text"
                    @click="updateDraft({ labelColor: '#ffffff' })"
                  >
                    <span class="hs-label-color-swatch" style="background:#ffffff;border-color:rgba(255,255,255,0.3)" />
                    <span class="hs-label-color-name">White</span>
                  </button>
                  <button
                    class="hs-label-color-btn"
                    :class="draft.labelColor === '#000000' ? 'hs-label-color-btn--active' : ''"
                    title="Black text"
                    @click="updateDraft({ labelColor: '#000000' })"
                  >
                    <span class="hs-label-color-swatch" style="background:#000000;border-color:rgba(255,255,255,0.15)" />
                    <span class="hs-label-color-name">Black</span>
                  </button>
                </div>
                <!-- Bold toggle -->
                <button
                  class="hs-label-bold-btn"
                  :class="draft.labelBold ? 'hs-label-bold-btn--active' : ''"
                  title="Toggle bold"
                  @click="updateDraft({ labelBold: !draft.labelBold })"
                >
                  <strong>B</strong>
                </button>
              </div>
            </div>

            <!-- Size slider -->
            <div class="hs-field">
              <div class="hs-slider-header">
                <label class="hs-field-label">Size</label>
                <span class="hs-slider-val">{{ Math.round(draft.scale * 100) }}%</span>
              </div>
              <input
                class="hs-range"
                type="range"
                :value="draft.scale"
                min="0.5" max="2.5" step="0.05"
                @input="updateDraft({ scale: Number(($event.target as HTMLInputElement).value) })"
              />
            </div>

            <!-- Hover scale slider (card looks open on a click, so it doesn't apply) -->
            <div v-if="!isCardStyle(draft.cardStyle)" class="hs-field">
              <div class="hs-slider-header">
                <label class="hs-field-label">Hover zoom</label>
                <span class="hs-slider-val">{{ draft.hoverScale }}×</span>
              </div>
              <input
                class="hs-range"
                type="range"
                :value="draft.hoverScale"
                min="1" max="2.5" step="0.1"
                @input="updateDraft({ hoverScale: Number(($event.target as HTMLInputElement).value) })"
              />
            </div>
          </div>

          <!-- ── ADVANCED (collapsed) ── -->
          <div class="hs-divider" />
          <div class="hs-section">
            <button class="hs-advanced-toggle" @click="showAdvanced = !showAdvanced">
              <span class="hs-section-title">Advanced</span>
              <svg
                width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"
                :style="{ transform: showAdvanced ? 'rotate(180deg)' : 'rotate(0deg)', transition: 'transform 200ms' }"
              >
                <path d="M6 9l6 6 6-6"/>
              </svg>
            </button>
          </div>

          <Transition name="adv">
            <div v-if="showAdvanced" class="hs-section hs-section--gap">
              <!-- 3D Spatial Mapping (video only) -->
              <template v-if="isMediaType">
                <div class="hs-spatial-box">
                  <p class="hs-spatial-title">3D Surface Mapping</p>
                  <p class="hs-spatial-hint">Pin the video to a wall, screen, or floor by tracing its 4 corners.</p>
                  <div class="hs-spatial-actions">
                    <button class="hs-btn-trace" @click="$emit('start-tracing')">
                      {{ draft.corners?.length === 4 ? 'Re-trace surface' : 'Trace surface' }}
                    </button>
                    <button
                      v-if="draft.corners?.length === 4"
                      class="hs-btn-clear-trace"
                      @click="updateDraft({ corners: undefined })"
                      aria-label="Remove surface mapping"
                    >
                      <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
                        <path d="M18 6L6 18M6 6l12 12"/>
                      </svg>
                    </button>
                  </div>
                  <span class="hs-spatial-status" :class="draft.corners?.length === 4 ? 'hs-spatial-status--mapped' : ''">
                    {{ draft.corners?.length === 4 ? 'Mapped to 3D surface' : 'Floating (no surface)' }}
                  </span>
                </div>
              </template>
              <p v-else class="hs-advanced-empty">
                Advanced options like 3D mapping are only available for Media hotspots.
              </p>
            </div>
          </Transition>

          </template>

          <!-- Bottom padding -->
          <div class="h-4" />
        </div>

        <!-- ── Copy and paste the look (Canva-style) ── -->
        <div class="hs-style-bar" role="group" aria-label="Hotspot style">
          <button type="button" class="hs-style-btn" title="Copy this hotspot's look (Ctrl+Alt+C)" @click="$emit('copy-style')">
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v1"/></svg>
            Copy style
          </button>
          <button
            type="button"
            class="hs-style-btn"
            :disabled="!copiedStyle"
            :title="pasteTitle"
            @click="$emit('paste-style')"
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 4h6v3H9z"/><path d="M15 5h3a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h3"/></svg>
            Paste style
          </button>
          <button
            v-if="copiedStyle && (sceneStyleCount ?? 0) > 1"
            type="button"
            class="hs-style-btn hs-style-btn--all"
            title="Give every hotspot of this kind in this scene the copied look"
            @click="$emit('paste-style-scene')"
          >To all {{ sceneStyleCount }} here</button>
          <!-- Every scene: a second click confirms (it can change hundreds of hotspots). -->
          <button
            v-if="copiedStyle"
            type="button"
            class="hs-style-btn hs-style-btn--all"
            :class="{ 'hs-style-btn--confirm': confirmTour }"
            :disabled="pastingToTour"
            title="Give every hotspot of this kind, in every scene, the copied look"
            @click="onTourPaste"
          >{{ pastingToTour ? 'Pasting…' : confirmTour ? 'Click again: whole tour' : 'Whole tour' }}</button>
        </div>

        <!-- ── Footer ── -->
        <div class="hs-footer">
          <button
            class="hs-btn-save"
            :disabled="saving"
            @click="$emit('save')"
          >
            <span v-if="saving" class="hs-save-spin" />
            <span v-else>Apply Changes</span>
          </button>
          <button
            class="hs-btn-delete"
            :disabled="deleting"
            @click="$emit('delete')"
            aria-label="Delete hotspot"
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5">
              <path d="M3 6h18M8 6V4a1 1 0 0 1 1-1h6a1 1 0 0 1 1 1v2M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/>
            </svg>
          </button>
        </div>
      </template>

    </aside>
  </Transition>
</template>

<style scoped>
/* ── Land fields ── */
.hs-field-row { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.hs-status-row { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.hs-status-row--2 { grid-template-columns: repeat(2, 1fr); }
.hs-status-btn.hs-status-btn--example { height: auto; min-height: 32px; padding: 6px 8px; line-height: 1.25; }
.hs-status-row--3 { grid-template-columns: repeat(3, 1fr); }
.hs-status-btn {
  height: 32px; border-radius: 9px;
  border: 1px solid rgba(255,255,255,0.1);
  background: rgba(255,255,255,0.04);
  color: rgba(255,255,255,0.6);
  font-size: 11.5px; font-weight: 700;
  transition: background 140ms, color 140ms, border-color 140ms;
}
.hs-status-btn:hover { background: rgba(255,255,255,0.08); }
.hs-status-btn--on {
  background: color-mix(in srgb, var(--st-color) 22%, transparent);
  border-color: var(--st-color);
  color: #fff;
}
.hs-boundary {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  font-size: 12px; color: rgba(255,255,255,0.6);
}
.hs-field-help { margin-top: 5px; font-size: 10.5px; color: rgba(255,255,255,0.4); }
.hs-field-error { margin-top: 5px; font-size: 10.5px; color: #f87171; }
.hs-screen-name-help { margin-top: -8px; }
.tp-badge--plot   { background: rgba(34,197,94,0.15);  color: #4ade80; }
.tp-badge--beacon { background: rgba(239,68,68,0.15);  color: #f87171; }
.hs-grid-box { padding: 10px; border-radius: 12px; background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.07); }
.hs-grid-row { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
.hs-grid-num { flex: 1; display: flex; flex-direction: column; gap: 3px; font-size: 10px; color: rgba(255,255,255,0.45); }
.hs-grid-x { color: rgba(255,255,255,0.4); font-weight: 700; }
.hs-btn-grid { width: 100%; }
.hs-btn-grid:disabled { opacity: 0.45; cursor: not-allowed; }
.tp-badge--zone   { background: rgba(255,255,255,0.14); color: #f8fafc; }
.tp-badge--road   { background: rgba(250,204,21,0.15); color: #facc15; }

/* ── Shell ── */
.hs-panel {
  display: flex;
  flex-direction: column;
  background:
    linear-gradient(180deg, rgba(255,255,255,0.08) 0%, rgba(255,255,255,0.03) 26%, rgba(0,0,0,0.14) 100%),
    rgba(10, 12, 20, 0.42);
  backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  -webkit-backdrop-filter: blur(30px) saturate(1.1) brightness(1.02);
  border: 1px solid rgba(255,255,255,0.14);
  box-shadow:
    inset 0 1px 0 rgba(255,255,255,0.12),
    0 28px 72px rgba(0, 0, 0, 0.42);
}

/* ── Header ── */
.hs-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 18px 18px 14px;
  flex-shrink: 0;
  border-bottom: 1px solid rgba(255,255,255,0.06);
}
.hs-title {
  font-size: 13px;
  font-weight: 800;
  color: rgba(255,255,255,0.92);
  letter-spacing: -0.01em;
}
.hs-subtitle {
  font-size: 10px;
  font-weight: 600;
  color: rgba(255,255,255,0.3);
  text-transform: uppercase;
  letter-spacing: 0.06em;
  margin-top: 2px;
}
.hs-close {
  width: 30px;
  height: 30px;
  border-radius: 8px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: rgba(255,255,255,0.3);
  display: flex;
  align-items: center;
  justify-content: center;
  transition: color 140ms, background 140ms;
  flex-shrink: 0;
}
.hs-close:hover { color: rgba(255,255,255,0.85); background: rgba(255,255,255,0.10); }

/* ── List ── */
.hs-list {
  flex: 1;
  overflow-y: auto;
  padding: 10px;
}
.hs-empty {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  padding: 40px 16px;
  text-align: center;
  gap: 10px;
}
.hs-empty-icon {
  width: 44px;
  height: 44px;
  border-radius: 14px;
  border: 1.5px dashed rgba(255,255,255,0.15);
  display: flex;
  align-items: center;
  justify-content: center;
  color: rgba(255,255,255,0.25);
}
.hs-empty-title { font-size: 12px; font-weight: 700; color: rgba(255,255,255,0.5); }
.hs-empty-hint  { font-size: 11px; color: rgba(255,255,255,0.25); line-height: 1.5; }

.hs-item {
  width: 100%;
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 10px;
  border-radius: 14px;
  background: transparent;
  border: none;
  cursor: pointer;
  text-align: left;
  transition: background 130ms;
}
.hs-item:hover { background: rgba(255,255,255,0.08); }
.hs-item-icon {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(255,255,255,0.09);
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 6px;
  flex-shrink: 0;
}
.hs-item-body { flex: 1; min-width: 0; }
.hs-item-label {
  font-size: 12px;
  font-weight: 700;
  color: rgba(255,255,255,0.85);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.hs-item-type {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(255,255,255,0.3);
  margin-top: 2px;
}
.hs-item-arrow { color: rgba(255,255,255,0.2); flex-shrink: 0; }

/* ── Back button ── */
.hs-back {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 10px 18px 6px;
  background: transparent;
  border: none;
  cursor: pointer;
  color: rgba(255,255,255,0.35);
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  transition: color 130ms;
  flex-shrink: 0;
}
.hs-back:hover { color: rgba(255,255,255,0.7); }
.hs-back-arrow { transition: transform 130ms; }
.hs-back:hover .hs-back-arrow { transform: translateX(-2px); }

/* ── Edit scroll ── */
.hs-edit-scroll {
  flex: 1;
  overflow-y: auto;
  min-height: 0;
}

/* ── Sections ── */
.hs-section {
  padding: 14px 18px;
}
.hs-section--gap {
  display: flex;
  flex-direction: column;
  gap: 14px;
}
.hs-section-title {
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.08em;
  color: rgba(255,255,255,0.3);
}
.hs-divider { height: 1px; background: rgba(255,255,255,0.08); margin: 0; }

/* Type badge */
.hs-type-badge {
  display: inline-block;
  margin-top: 6px;
  font-size: 11px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  padding: 4px 10px;
  border-radius: 8px;
}
.tp-badge--move  { background: rgba(59,130,246,0.15); color: #60a5fa; }
.tp-badge--info  { background: rgba(59,130,246,0.15); color: #60a5fa; }
.tp-badge--media { background: rgba(239,68,68,0.15);  color: #f87171; }
.tp-badge--link  { background: rgba(16,185,129,0.15); color: #34d399; }

/* ── Fields ── */
.hs-field { display: flex; flex-direction: column; gap: 6px; }
.hs-field-label {
  font-size: 10px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgba(255,255,255,0.35);
  display: flex;
  align-items: center;
  gap: 6px;
}
.hs-yt-tag {
  font-size: 9px;
  font-weight: 700;
  padding: 2px 6px;
  border-radius: 5px;
  background: rgba(239,68,68,0.15);
  color: #f87171;
  text-transform: none;
}

.hs-input {
  width: 100%;
  height: 40px;
  padding: 0 12px;
  border-radius: 12px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.09);
  color: #fff;
  font-size: 13px;
  font-weight: 600;
  outline: none;
  box-sizing: border-box;
  transition: border-color 150ms, background 150ms;
  font-family: inherit;
}
.hs-input:focus {
  border-color: rgba(59,130,246,0.5);
  background: rgba(255,255,255,0.08);
}
.hs-input--textarea {
  height: auto;
  padding: 10px 12px;
  resize: none;
  line-height: 1.55;
}
.hs-input--select { appearance: none; cursor: pointer; }

.hs-hint {
  margin-top: 6px;
  font-size: 11px;
  color: rgba(255,255,255,0.4);
  line-height: 1.5;
}

.hs-hint-box {
  padding: 10px 12px;
  border-radius: 10px;
  background: rgba(255,255,255,0.03);
  border: 1px dashed rgba(255,255,255,0.1);
  font-size: 11px;
  color: rgba(255,255,255,0.3);
  line-height: 1.5;
}

.hs-optional {
  font-weight: 400;
  text-transform: none;
  letter-spacing: 0;
  color: rgba(255,255,255,0.2);
  font-size: 9px;
}

.hs-image-preview {
  width: 100%;
  height: 80px;
  border-radius: 10px;
  background-size: cover;
  background-position: center;
  background-color: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.07);
}

.hs-shortcuts {
  display: flex;
  gap: 6px;
  flex-wrap: wrap;
}
.hs-shortcut {
  padding: 4px 10px;
  border-radius: 8px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.45);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms, color 120ms;
}
.hs-shortcut:hover { background: rgba(255,255,255,0.09); color: rgba(255,255,255,0.8); }

/* ── Icon grid ── */
.hs-icon-groups { display: flex; flex-direction: column; gap: 10px; }
.hs-icon-group-label {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.07em;
  color: rgba(255,255,255,0.2);
  margin-bottom: 4px;
}
.hs-icon-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 5px;
}
.hs-icon-btn {
  aspect-ratio: 1;
  border-radius: 10px;
  background: rgba(255,255,255,0.03);
  border: 1px solid transparent;
  padding: 6px;
  cursor: pointer;
  transition: background 130ms, border-color 130ms, transform 100ms;
}
.hs-icon-btn:hover { background: rgba(255,255,255,0.08); transform: scale(1.06); }
.hs-icon-btn--active {
  background: rgba(255,255,255,0.10);
  border-color: rgba(59,130,246,0.5);
  box-shadow: 0 0 0 2px rgba(59,130,246,0.15);
}

/* ── Label style ── */
.hs-label-style-row {
  display: flex;
  align-items: center;
  gap: 8px;
}
.hs-nav-sets { display: flex; flex-wrap: wrap; gap: 4px; margin-bottom: 8px; }
.hs-nav-set {
  min-height: 30px; padding: 0 10px; border-radius: 999px; cursor: pointer;
  background: transparent; border: 1px solid rgba(255,255,255,0.12);
  color: rgba(255,255,255,0.6); font-size: 11px; font-weight: 600;
  transition: background 130ms, color 130ms, border-color 130ms;
}
.hs-nav-set:hover { color: #fff; background: rgba(255,255,255,0.06); }
.hs-nav-set--on { color: #fff; border-color: #60a5fa; background: rgba(96,165,250,0.14); }
.hs-nav-set:focus-visible, .hs-nav-style:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.hs-nav-styles { display: grid; grid-template-columns: repeat(auto-fill, minmax(74px, 1fr)); gap: 6px; }
.hs-nav-style {
  display: flex; flex-direction: column; align-items: center; gap: 4px;
  min-height: 72px; padding: 8px 4px; border-radius: 10px; cursor: pointer;
  background: rgba(255,255,255,0.04); border: 1.5px solid transparent;
  color: rgba(255,255,255,0.65); font-size: 10.5px; font-weight: 600; line-height: 1.2; text-align: center;
  transition: background 130ms, border-color 130ms;
}
.hs-nav-style img { width: 38px; height: 38px; }
.hs-nav-style:hover { background: rgba(255,255,255,0.09); }
.hs-nav-style:active { transform: scale(0.97); }
.hs-nav-style--on { border-color: #60a5fa; background: rgba(96,165,250,0.12); color: #fff; }
.hs-input--floor { width: 88px; text-transform: uppercase; font-variant-numeric: tabular-nums; letter-spacing: 0.04em; }
@media (prefers-reduced-motion: reduce) { .hs-nav-set, .hs-nav-style { transition: none; } .hs-nav-style:active { transform: none; } }
.hs-nav-colors { display: flex; flex-wrap: wrap; gap: 6px; }
.hs-nav-color {
  display: inline-flex; align-items: center; gap: 6px;
  min-height: 32px; padding: 4px 10px 4px 6px; border-radius: 999px;
  background: rgba(255,255,255,0.04); border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.6); font-size: 11px; font-weight: 600; cursor: pointer;
  transition: background 130ms, border-color 130ms, color 130ms;
}
.hs-nav-color:hover { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.85); }
.hs-nav-color:active { transform: scale(0.97); }
.hs-nav-color:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.hs-nav-color--on { border-color: #60a5fa; color: #fff; background: rgba(96,165,250,0.12); }
.hs-nav-color-dot { width: 16px; height: 16px; border-radius: 50%; box-shadow: inset 0 0 0 1.5px rgba(255,255,255,0.35), 0 0 0 1px rgba(0,0,0,0.35); }
@media (prefers-reduced-motion: reduce) { .hs-nav-color { transition: none; } }
.hs-label-colors {
  display: flex;
  gap: 6px;
  flex: 1;
}
.hs-label-color-btn {
  flex: 1;
  display: flex;
  align-items: center;
  gap: 6px;
  padding: 7px 10px;
  border-radius: 10px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.5);
  font-size: 10px;
  font-weight: 700;
  cursor: pointer;
  transition: background 120ms, border-color 120ms, color 120ms;
}
.hs-label-color-btn:hover { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.8); }
.hs-label-color-btn--active {
  background: rgba(59,130,246,0.12);
  border-color: rgba(59,130,246,0.45);
  color: #93c5fd;
}
.hs-label-color-swatch {
  width: 12px;
  height: 12px;
  border-radius: 3px;
  border: 1px solid;
  flex-shrink: 0;
}
.hs-label-color-name { font-size: 10px; }
.hs-label-bold-btn {
  width: 36px;
  height: 36px;
  border-radius: 10px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(255,255,255,0.5);
  font-size: 14px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  transition: background 120ms, border-color 120ms, color 120ms;
}
.hs-label-bold-btn:hover { background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.8); }
.hs-label-bold-btn--active {
  background: rgba(59,130,246,0.12);
  border-color: rgba(59,130,246,0.45);
  color: #93c5fd;
}

/* ── Sliders ── */
.hs-slider-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
}
.hs-slider-val {
  font-size: 11px;
  font-weight: 700;
  color: #60a5fa;
}
.hs-range {
  width: 100%;
  height: 5px;
  appearance: none;
  background: rgba(255,255,255,0.1);
  border-radius: 3px;
  cursor: pointer;
}
.hs-range::-webkit-slider-thumb {
  appearance: none;
  width: 16px;
  height: 16px;
  background: #2563eb;
  border-radius: 50%;
  border: 2.5px solid #fff;
  box-shadow: 0 2px 8px rgba(0,0,0,0.4);
}

/* ── Advanced ── */
.hs-advanced-toggle {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  background: transparent;
  border: none;
  cursor: pointer;
  padding: 0;
}
.hs-advanced-empty {
  font-size: 11px;
  color: rgba(255,255,255,0.25);
  line-height: 1.5;
}

/* Spatial mapping */
.hs-spatial-box {
  padding: 14px;
  border-radius: 14px;
  background: rgba(59,130,246,0.07);
  border: 1px solid rgba(59,130,246,0.18);
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.hs-spatial-title { font-size: 11px; font-weight: 800; color: rgba(59,130,246,0.9); text-transform: uppercase; letter-spacing: 0.06em; }
.hs-spatial-hint  { font-size: 11px; color: rgba(255,255,255,0.45); line-height: 1.5; }
.hs-spatial-actions { display: flex; gap: 8px; }
.hs-btn-trace {
  flex: 1;
  height: 34px;
  border-radius: 10px;
  background: #3b82f6;
  border: none;
  color: #fff;
  font-size: 10px;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  cursor: pointer;
  transition: background 140ms;
}
.hs-btn-trace:hover { background: #2563eb; }
.hs-btn-clear-trace {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: rgba(255,255,255,0.05);
  border: 1px solid rgba(255,255,255,0.1);
  color: #f87171;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  transition: background 140ms;
}
.hs-btn-clear-trace:hover { background: rgba(239,68,68,0.12); }
.hs-spatial-status {
  font-size: 9px;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: rgba(255,255,255,0.3);
}
.hs-spatial-status--mapped { color: #34d399; }

/* ── Copy / paste style ── */
.hs-style-bar {
  display: flex; flex-wrap: wrap; gap: 6px;
  padding: 10px 16px 0; border-top: 1px solid rgba(255,255,255,0.07); flex-shrink: 0;
}
.hs-style-btn {
  display: inline-flex; align-items: center; gap: 6px;
  min-height: 34px; padding: 0 11px; border-radius: 10px; cursor: pointer;
  background: rgba(255,255,255,0.05); border: 1px solid rgba(255,255,255,0.1);
  color: rgba(255,255,255,0.78); font-size: 11.5px; font-weight: 700;
  transition: background 130ms, color 130ms, border-color 130ms;
}
.hs-style-btn:hover:not(:disabled) { background: rgba(255,255,255,0.1); color: #fff; }
.hs-style-btn:active:not(:disabled) { transform: scale(0.97); }
.hs-style-btn:disabled { opacity: 0.4; cursor: not-allowed; }
.hs-style-btn:focus-visible { outline: 2px solid #60a5fa; outline-offset: 2px; }
.hs-style-btn--all { border-color: rgba(96,165,250,0.45); color: #bfdbfe; }
.hs-style-btn--confirm { background: #1d4ed8; border-color: #1d4ed8; color: #fff; }
@media (prefers-reduced-motion: reduce) { .hs-style-btn { transition: none; } .hs-style-btn:active:not(:disabled) { transform: none; } }

/* ── Footer ── */
.hs-footer {
  display: flex;
  gap: 8px;
  padding: 12px 16px;
  border-top: 1px solid rgba(255,255,255,0.07);
  flex-shrink: 0;
}
.hs-btn-save {
  flex: 1;
  height: 42px;
  border-radius: 14px;
  background: #1d4ed8;
  border: none;
  color: #fff;
  font-size: 12px;
  font-weight: 800;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: background 140ms, transform 100ms;
  box-shadow: 0 8px 24px rgba(79,70,229,0.3);
}
.hs-btn-save:hover { background: #4338ca; }
.hs-btn-save:active { transform: scale(0.97); }
.hs-btn-save:disabled { opacity: 0.5; cursor: not-allowed; }
.hs-save-spin {
  width: 16px;
  height: 16px;
  border: 2px solid rgba(255,255,255,0.25);
  border-top-color: #fff;
  border-radius: 50%;
  animation: spin 0.6s linear infinite;
  display: inline-block;
}
@keyframes spin { to { transform: rotate(360deg); } }

.hs-btn-delete {
  width: 42px;
  height: 42px;
  border-radius: 14px;
  background: rgba(255,255,255,0.04);
  border: 1px solid rgba(255,255,255,0.08);
  color: rgba(239,68,68,0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  flex-shrink: 0;
  transition: background 140ms, color 140ms;
}
.hs-btn-delete:hover { background: rgba(239,68,68,0.1); color: #f87171; }
.hs-btn-delete:disabled { opacity: 0.4; cursor: not-allowed; }

/* ── Transitions ── */
.panel-slide-enter-active { transition: all 0.35s cubic-bezier(0.34, 1.56, 0.64, 1); }
.panel-slide-leave-active { transition: all 0.22s ease-in; }
.panel-slide-enter-from   { opacity: 0; transform: translateY(36px); }
.panel-slide-leave-to     { opacity: 0; transform: translateY(36px); }

@media (min-width: 640px) {
  .panel-slide-enter-from { opacity: 0; transform: translate(28px, -50%); }
  .panel-slide-leave-to   { opacity: 0; transform: translate(28px, -50%); }
}

.adv-enter-active { transition: all 200ms ease; }
.adv-leave-active { transition: all 150ms ease; }
.adv-enter-from   { opacity: 0; transform: translateY(-6px); }
.adv-leave-to     { opacity: 0; }

/* ── Scrollbar ── */
.custom-scrollbar::-webkit-scrollbar { width: 3px; }
.custom-scrollbar::-webkit-scrollbar-track { background: transparent; }
.custom-scrollbar::-webkit-scrollbar-thumb {
  background: rgba(255,255,255,0.08);
  border-radius: 10px;
}
.hs-card-looks { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; }
.hs-card-look {
  display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px;
  min-height: 64px; padding: 6px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.12);
  background: rgba(255,255,255,0.04); color: rgba(255,255,255,0.7); font: inherit; font-size: 11px; font-weight: 600; cursor: pointer;
  transition: background 130ms, border-color 130ms, color 130ms;
}
.hs-card-look:hover { border-color: rgba(255,255,255,0.24); }
.hs-card-look--on { background: rgba(255,255,255,0.92); border-color: #fff; color: #0e0f12; }
.hs-card-look:focus-visible, .hs-card-color:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.hs-card-colors { display: flex; gap: 6px; margin-top: 8px; }
.hs-card-color { width: 26px; height: 26px; padding: 0; border-radius: 6px; border: 1px solid rgba(255,255,255,0.25); cursor: pointer; }
.hs-card-color--on { outline: 2px solid #fff; outline-offset: 2px; }
.hs-card-color--custom { position: relative; display: inline-flex; align-items: center; justify-content: center; color: #fff; font-weight: 700; font-size: 15px; background: conic-gradient(#e53935, #f9a825, #43a047, #1e88e5, #8e24aa, #e53935); }
.hs-card-color--custom:focus-within { outline: 2px solid #fff; outline-offset: 2px; }
.hs-card-color--custom span { text-shadow: 0 1px 2px rgba(0,0,0,0.6); pointer-events: none; }
.hs-color-input { position: absolute; inset: 0; width: 100%; height: 100%; opacity: 0; cursor: pointer; border: 0; padding: 0; }
.hs-card-icon-colors { margin-top: 12px; }
.hs-btn-trace--quiet { background: transparent !important; border: 1px solid rgba(255,255,255,0.18) !important; color: rgba(255,255,255,0.85) !important; }
.hs-boundary { flex-wrap: wrap; gap: 6px; }
.hs-hl { margin-bottom: 14px; }
.hs-hl__head { display: flex; align-items: baseline; justify-content: space-between; margin-bottom: 6px; }
.hs-hl__hint { font-size: 10.5px; color: rgba(255,255,255,0.4); }
.hs-hl__list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
.hs-hl__row { display: flex; align-items: center; gap: 6px; padding: 4px 4px 4px 6px; border-radius: 9px; background: rgba(255,255,255,0.04); border: 1px solid transparent; }
.hs-hl__row.is-hidden .hs-hl__name span { opacity: 0.5; }
.hs-hl__row.is-drag { opacity: 0.4; }
.hs-hl__row.is-over { border-color: rgba(96,165,250,0.8); }
.hs-hl__grip { color: rgba(255,255,255,0.35); cursor: grab; display: grid; place-items: center; width: 12px; }
.hs-hl__num { font-variant-numeric: tabular-nums; font-size: 11px; font-weight: 700; color: rgba(255,255,255,0.55); width: 14px; text-align: right; }
.hs-hl__name { flex: 1; min-width: 0; min-height: 40px; display: flex; flex-direction: column; justify-content: center; align-items: flex-start; background: none; border: 0; color: #fff; text-align: left; cursor: pointer; padding: 0 4px; font: inherit; border-radius: 6px; }
.hs-hl__name span { font-size: 12.5px; font-weight: 600; max-width: 100%; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow-wrap: anywhere; line-height: 1.25; }
.hs-hl__name small { font-size: 10.5px; color: rgba(255,255,255,0.45); }
.hs-hl__name:focus-visible, .hs-hl__btn:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.hs-hl__btn { width: 32px; height: 36px; display: grid; place-items: center; border: 0; border-radius: 7px; background: transparent; color: rgba(255,255,255,0.65); cursor: pointer; font-size: 13px; }
.hs-hl__btn:hover:not(:disabled) { background: rgba(255,255,255,0.08); color: #fff; }
.hs-hl__btn:disabled { opacity: 0.25; cursor: default; }
.hs-hl__move { width: 24px; }
.hs-hl__del:hover:not(:disabled) { color: #f87171; }
.hs-hl__others { display: block; margin-top: 14px; }
.hs-seg { display: flex; gap: 4px; padding: 3px; border-radius: 9px; background: rgba(255,255,255,0.06); }
.hs-seg button { flex: 1; min-height: 40px; border: 0; border-radius: 7px; background: transparent; color: rgba(255,255,255,0.7); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer; }
.hs-seg button.on { background: rgba(255,255,255,0.92); color: #0e0f12; }
.hs-seg button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.hs-fact { display: grid; grid-template-columns: 1fr 1.3fr 36px; gap: 6px; margin-bottom: 6px; }
.hs-fact__x { border: 1px solid rgba(255,255,255,0.14); border-radius: 7px; background: transparent; color: rgba(255,255,255,0.7); font-size: 18px; cursor: pointer; min-height: 36px; }
.hs-fact__x:hover { color: #fff; background: rgba(255,255,255,0.08); }
.hs-check { display: flex; gap: 10px; align-items: center; margin: 4px 0 14px; font-size: 12px; color: rgba(255,255,255,0.8); cursor: pointer; min-height: 40px; }
.hs-check input { width: 18px; height: 18px; accent-color: #2563eb; }
.hs-card-icon-colors .hs-card-colors { margin-top: 6px; }
@media (prefers-reduced-motion: reduce) { .hs-card-look { transition: none; } }
.hs-file-hidden { display: none; }
.hs-image-row { display: flex; align-items: center; gap: 12px; margin-bottom: 8px; }
.hs-upload-btn {
  min-height: 36px; padding: 0 14px; border-radius: 7px; border: 1px solid rgba(255,255,255,0.16);
  background: rgba(255,255,255,0.08); color: rgba(255,255,255,0.9); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
}
.hs-upload-btn:hover:not(:disabled) { background: rgba(255,255,255,0.14); }
.hs-upload-btn:disabled { opacity: 0.5; cursor: progress; }
.hs-upload-btn:focus-visible, .hs-link-btn:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.hs-link-btn { padding: 0; border: 0; background: none; color: rgba(255,255,255,0.6); font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
.hs-hint--err { color: #f87171; }
.hs-card-look__pic { display: grid; place-items: center; width: 48px; height: 32px; border-radius: 5px; background: #4a525c; }
.hs-card-look--on .hs-card-look__pic { background: #3a4048; }
</style>
