<script setup lang="ts">
// A screen's settings in the hotspot panel: what it shows (a picture, a video
// file, YouTube, Vimeo or a Google map), how it plays, fits and is framed, and
// its 4 corners. Every change previews live in the room; links are normalised
// here (shared/screens/sources.ts) and checked again by the API.
import { computed, ref, watch } from 'vue'
import type { ScreenConfig, ScreenSource } from '~/domain/hotspot'
import type { EditDraft } from '~/features/editor/hotspotPayload'
import { isSatellite, parseSource, withSatellite, youtubeThumbs } from '~/shared/screens/sources'

const props = defineProps<{
  draft: EditDraft
  spaceId?: string
}>()

const emit = defineEmits<{
  (e: 'update-draft', patch: Partial<EditDraft>): void
  /** keep: drag the current corners; otherwise click 4 new ones. */
  (e: 'redraw', keep: boolean): void
}>()

const SOURCES: Array<{ key: ScreenSource; label: string }> = [
  { key: 'image', label: 'Picture' },
  { key: 'youtube', label: 'YouTube' },
  { key: 'maps', label: 'Map' },
  { key: 'video', label: 'Video file' },
  { key: 'vimeo', label: 'Vimeo' },
]

const screen = computed<ScreenConfig>(() => props.draft.screen ?? { source: 'image', src: '', fit: 'cover', frame: 'none', play: 'auto' })
const source = computed(() => screen.value.source)

/** What was set for each source, so switching back and forth keeps it. */
const remembered = ref<Partial<Record<ScreenSource, string>>>({})
const linkText = ref('')
const linkError = ref('')
const linkNote = ref('')

function setScreen(patch: Partial<ScreenConfig>) {
  emit('update-draft', { screen: { ...screen.value, ...patch } })
}

function pickSource(key: ScreenSource) {
  if (key === source.value) return
  if (screen.value.src) remembered.value[source.value] = screen.value.src
  linkError.value = ''
  linkNote.value = ''
  const src = remembered.value[key] ?? ''
  linkText.value = key === 'image' || key === 'video' ? '' : src
  setScreen({ source: key, src })
}

// A different hotspot opened: start from its saved link.
watch(() => props.draft.screen?.src, (src) => {
  if (!linkError.value && src !== undefined && (source.value !== 'image' && source.value !== 'video') && document.activeElement?.id !== 'screen-link') {
    linkText.value = src
  }
}, { immediate: true })

function onLink(value: string) {
  linkText.value = value
  linkNote.value = ''
  const text = value.trim()
  if (!text) { linkError.value = ''; setScreen({ src: '' }); return }
  const r = parseSource(source.value, text, source.value === 'maps' && isSatellite(screen.value.src))
  if (!r.ok) { linkError.value = r.error; return }
  linkError.value = ''
  linkNote.value = r.note ?? ''
  setScreen({ src: r.src })
}

const linkLabel = computed(() => ({
  youtube: 'YouTube link',
  vimeo: 'Vimeo link',
  maps: 'Place on Google Maps',
}[source.value as 'youtube' | 'vimeo' | 'maps']))

const linkPlaceholder = computed(() => ({
  youtube: 'https://youtu.be/…',
  vimeo: 'https://vimeo.com/…',
  maps: 'Maps link, embed code, place name or -1.29, 36.82',
}[source.value as 'youtube' | 'vimeo' | 'maps']))

const linkHelp = computed(() => ({
  youtube: 'On YouTube press Share and copy the link. A link with a start time (?t=) starts there.',
  vimeo: 'On Vimeo press Share and copy the link. Private links work too.',
  maps: 'In Google Maps, find the place and copy the link from the browser bar, or use Share → Embed a map and paste the HTML.',
}[source.value as 'youtube' | 'vimeo' | 'maps']))

const ytThumb = computed(() => (source.value === 'youtube' && screen.value.src ? youtubeThumbs(screen.value.src)[1] : ''))
const satellite = computed(() => isSatellite(screen.value.src))
const canSatellite = computed(() => source.value === 'maps' && /^https:\/\/maps\.google\.com\//.test(screen.value.src))
function setSatellite(on: boolean) {
  if (!screen.value.src) return
  setScreen({ src: withSatellite(screen.value.src, on) })
}

const playable = computed(() => source.value === 'youtube' || source.value === 'vimeo' || source.value === 'video')
const fittable = computed(() => source.value === 'image' || source.value === 'video')

// ── Uploads (same presigned PUT as hotspot pictures) ──
const { apiFetch } = useApiFetch()
const fileInput = ref<HTMLInputElement | null>(null)
const uploading = ref(false)
const uploadError = ref('')
const LIMITS = {
  image: { types: ['image/jpeg', 'image/png', 'image/webp'], bytes: 10 * 1024 * 1024, route: 'hotspot-image-url', wrongType: 'Use a JPG, PNG or WebP picture.', tooBig: 'That picture is over 10 MB. Use a smaller one.' },
  video: { types: ['video/mp4', 'video/webm', 'video/quicktime'], bytes: 60 * 1024 * 1024, route: 'hotspot-video-url', wrongType: 'Use an MP4 or WebM video.', tooBig: 'That video is over 60 MB. Trim it or export it smaller.' },
} as const

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  uploadError.value = ''
  const kind = source.value === 'video' ? 'video' : 'image'
  const lim = LIMITS[kind]
  if (!file || !props.spaceId) return
  if (!(lim.types as readonly string[]).includes(file.type)) { uploadError.value = lim.wrongType; return }
  if (file.size > lim.bytes) { uploadError.value = lim.tooBig; return }
  uploading.value = true
  try {
    const { uploadUrl, publicUrl } = (await apiFetch(`/spaces/${props.spaceId}/${lim.route}`, {
      method: 'POST',
      body: { contentType: file.type, fileName: file.name },
    })) as { uploadUrl: string; publicUrl: string }
    const put = await fetch(uploadUrl, { method: 'PUT', body: file, headers: { 'Content-Type': file.type } })
    if (!put.ok) throw new Error('upload')
    setScreen({ src: publicUrl })
  } catch {
    uploadError.value = `The ${kind === 'video' ? 'video' : 'picture'} could not be uploaded. Check your connection and try again.`
  } finally {
    uploading.value = false
  }
}

const fileName = computed(() => {
  const src = screen.value.src
  if (!src || (source.value !== 'image' && source.value !== 'video')) return ''
  return decodeURIComponent(src.split('/').pop() ?? '').replace(/^\d+-[a-z0-9]+\./, 'file.')
})
</script>

<template>
  <div class="sf">
    <!-- What it shows -->
    <div class="sf-field">
      <span id="sf-source" class="sf-label">Shows</span>
      <div class="sf-sources" role="radiogroup" aria-labelledby="sf-source">
        <button
          v-for="s in SOURCES"
          :key="s.key"
          type="button"
          role="radio"
          :aria-checked="source === s.key"
          :class="{ on: source === s.key }"
          @click="pickSource(s.key)"
        >{{ s.label }}</button>
      </div>
    </div>

    <!-- Picture / video file: an upload -->
    <div v-if="source === 'image' || source === 'video'" class="sf-field">
      <span class="sf-label">{{ source === 'image' ? 'Picture' : 'Video' }}</span>
      <div v-if="source === 'image' && screen.src" class="sf-preview" :style="{ backgroundImage: `url('${screen.src}')` }" />
      <video v-else-if="source === 'video' && screen.src" class="sf-preview sf-preview--video" :src="`${screen.src}#t=0.1`" muted playsinline preload="metadata" />
      <div class="sf-row">
        <button type="button" class="sf-btn" :disabled="uploading || !spaceId" @click="fileInput?.click()">
          {{ uploading ? 'Uploading…' : screen.src ? `Replace ${source === 'image' ? 'picture' : 'video'}` : `Upload ${source === 'image' ? 'a picture' : 'a video'}` }}
        </button>
        <button v-if="screen.src" type="button" class="sf-link" @click="setScreen({ src: '' })">Remove</button>
      </div>
      <input
        ref="fileInput"
        type="file"
        class="sf-hidden"
        :accept="source === 'image' ? 'image/jpeg,image/png,image/webp' : 'video/mp4,video/webm,video/quicktime'"
        @change="onFile"
      />
      <p v-if="uploadError" class="sf-help sf-help--err" role="alert">{{ uploadError }}</p>
      <p v-else-if="fileName" class="sf-help">{{ fileName }}</p>
      <p v-else class="sf-help">
        {{ source === 'image'
          ? 'A poster, menu, floor plan or artwork. JPG, PNG or WebP up to 10 MB. Visitors tap it to see it full size.'
          : 'A short clip works best: MP4 under a minute and under 60 MB. Big files load slowly on mobile data.' }}
      </p>
    </div>

    <!-- YouTube / Vimeo / Map: a link -->
    <div v-else class="sf-field">
      <label class="sf-label" for="screen-link">{{ linkLabel }}</label>
      <textarea
        v-if="source === 'maps'"
        id="screen-link"
        class="sf-input sf-input--area"
        rows="2"
        :value="linkText"
        :placeholder="linkPlaceholder"
        spellcheck="false"
        :aria-invalid="!!linkError"
        aria-describedby="screen-link-help"
        @input="onLink(($event.target as HTMLTextAreaElement).value)"
      />
      <input
        v-else
        id="screen-link"
        class="sf-input"
        type="url"
        inputmode="url"
        :value="linkText"
        :placeholder="linkPlaceholder"
        spellcheck="false"
        :aria-invalid="!!linkError"
        aria-describedby="screen-link-help"
        @input="onLink(($event.target as HTMLInputElement).value)"
      />
      <p v-if="linkError" id="screen-link-help" class="sf-help sf-help--err" role="alert">{{ linkError }}</p>
      <p v-else-if="linkNote" id="screen-link-help" class="sf-help">{{ linkNote }}</p>
      <p v-else id="screen-link-help" class="sf-help">{{ linkHelp }}</p>
      <div v-if="ytThumb" class="sf-preview" :style="{ backgroundImage: `url('${ytThumb}')` }" />
      <label v-if="canSatellite" class="sf-check">
        <input type="checkbox" :checked="satellite" @change="setSatellite(($event.target as HTMLInputElement).checked)" />
        Satellite view
      </label>
    </div>

    <!-- Playback -->
    <div v-if="playable" class="sf-field">
      <span id="sf-play" class="sf-label">Playing</span>
      <div class="sf-seg" role="radiogroup" aria-labelledby="sf-play">
        <button type="button" role="radio" :aria-checked="screen.play !== 'tap'" :class="{ on: screen.play !== 'tap' }" @click="setScreen({ play: 'auto' })">Plays silently</button>
        <button type="button" role="radio" :aria-checked="screen.play === 'tap'" :class="{ on: screen.play === 'tap' }" @click="setScreen({ play: 'tap' })">Waits for a tap</button>
      </div>
      <p class="sf-help">
        {{ screen.play !== 'tap'
          ? 'Plays without sound on the wall as soon as the scene opens. A tap turns the sound on and it carries on from where it is. Visitors on slow data see the still until they tap.'
          : 'Shows the still with a play button. A tap plays it with sound on the wall.' }}
      </p>
    </div>

    <!-- Fit -->
    <div v-if="fittable" class="sf-field">
      <span id="sf-fit" class="sf-label">Fit</span>
      <div class="sf-seg" role="radiogroup" aria-labelledby="sf-fit">
        <button type="button" role="radio" :aria-checked="screen.fit !== 'contain'" :class="{ on: screen.fit !== 'contain' }" @click="setScreen({ fit: 'cover' })">Fill the screen</button>
        <button type="button" role="radio" :aria-checked="screen.fit === 'contain'" :class="{ on: screen.fit === 'contain' }" @click="setScreen({ fit: 'contain' })">Show all of it</button>
      </div>
    </div>

    <!-- Frame -->
    <div class="sf-field">
      <span id="sf-frame" class="sf-label">Edge</span>
      <div class="sf-seg" role="radiogroup" aria-labelledby="sf-frame">
        <button type="button" role="radio" :aria-checked="(screen.frame ?? 'none') === 'none'" :class="{ on: (screen.frame ?? 'none') === 'none' }" @click="setScreen({ frame: 'none' })">None</button>
        <button type="button" role="radio" :aria-checked="screen.frame === 'bezel'" :class="{ on: screen.frame === 'bezel' }" @click="setScreen({ frame: 'bezel' })">TV</button>
        <button type="button" role="radio" :aria-checked="screen.frame === 'mat'" :class="{ on: screen.frame === 'mat' }" @click="setScreen({ frame: 'mat' })">Frame</button>
      </div>
    </div>

    <!-- Corners -->
    <div class="sf-field">
      <span class="sf-label">Corners</span>
      <div class="sf-row">
        <button type="button" class="sf-btn" @click="emit('redraw', true)">Move corners</button>
        <button type="button" class="sf-btn sf-btn--quiet" @click="emit('redraw', false)">Trace again</button>
      </div>
      <p class="sf-help">Drag each corner onto the edge of the TV, wall or board. Zoom in for a close fit.</p>
    </div>
  </div>
</template>

<style scoped>
.sf { display: flex; flex-direction: column; gap: 16px; }
.sf-field { display: flex; flex-direction: column; gap: 6px; }
.sf-label {
  font-size: 10px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em;
  color: rgba(255, 255, 255, 0.35);
}
.sf-sources { display: grid; grid-template-columns: repeat(3, 1fr); gap: 4px; padding: 3px; border-radius: 9px; background: rgba(255, 255, 255, 0.06); }
.sf-sources button, .sf-seg button {
  min-height: 40px; border: 0; border-radius: 7px; background: transparent;
  color: rgba(255, 255, 255, 0.7); font: inherit; font-size: 12px; font-weight: 600; cursor: pointer;
  transition: background-color 120ms ease, color 120ms ease;
}
.sf-sources button:hover:not(.on), .sf-seg button:hover:not(.on) { color: #fff; background: rgba(255, 255, 255, 0.06); }
.sf-sources button.on, .sf-seg button.on { background: rgba(255, 255, 255, 0.92); color: #0e0f12; }
.sf-sources button:focus-visible, .sf-seg button:focus-visible { outline: 2px solid #fff; outline-offset: 1px; }
.sf-seg { display: flex; gap: 4px; padding: 3px; border-radius: 9px; background: rgba(255, 255, 255, 0.06); }
.sf-seg button { flex: 1; }
.sf-input {
  width: 100%; height: 40px; padding: 0 12px; box-sizing: border-box;
  border-radius: 12px; border: 1px solid rgba(255, 255, 255, 0.09); background: rgba(255, 255, 255, 0.05);
  color: #fff; font: inherit; font-size: 13px; font-weight: 600; outline: none;
  transition: border-color 150ms, background 150ms;
}
.sf-input--area { height: auto; padding: 10px 12px; resize: vertical; line-height: 1.45; font-weight: 500; }
.sf-input:focus { border-color: rgba(59, 130, 246, 0.5); background: rgba(255, 255, 255, 0.08); }
.sf-input[aria-invalid='true'] { border-color: rgba(248, 113, 113, 0.6); }
.sf-help { margin: 0; font-size: 11px; line-height: 1.5; color: rgba(255, 255, 255, 0.45); }
.sf-help--err { color: #f87171; }
.sf-preview {
  width: 100%; aspect-ratio: 16 / 9; border-radius: 10px; object-fit: cover; display: block;
  background: rgba(255, 255, 255, 0.04) center / cover no-repeat; border: 1px solid rgba(255, 255, 255, 0.07);
}
.sf-preview--video { background: #000; }
.sf-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.sf-btn {
  min-height: 40px; padding: 0 14px; border-radius: 9px; border: 0;
  background: #3b82f6; color: #fff; font: inherit; font-size: 12px; font-weight: 700; cursor: pointer;
  transition: background-color 120ms ease;
}
.sf-btn:hover:not(:disabled) { background: #2563eb; }
.sf-btn:active:not(:disabled) { transform: scale(0.98); }
.sf-btn:disabled { opacity: 0.5; cursor: progress; }
.sf-btn--quiet { background: transparent; border: 1px solid rgba(255, 255, 255, 0.18); color: rgba(255, 255, 255, 0.85); }
.sf-btn--quiet:hover:not(:disabled) { background: rgba(255, 255, 255, 0.08); }
.sf-btn:focus-visible, .sf-link:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.sf-link { padding: 0; border: 0; background: none; color: rgba(255, 255, 255, 0.6); font: inherit; font-size: 12px; text-decoration: underline; cursor: pointer; }
.sf-check { display: flex; gap: 10px; align-items: center; min-height: 40px; font-size: 12px; color: rgba(255, 255, 255, 0.8); cursor: pointer; }
.sf-check input { width: 18px; height: 18px; accent-color: #3b82f6; }
.sf-hidden { display: none; }
@media (prefers-reduced-motion: reduce) {
  .sf-sources button, .sf-seg button, .sf-btn { transition: none; }
}
</style>
