<template>
  <section class="vd" aria-label="Venue diagram editor">
    <div class="vd-head">
      <div>
        <h3>Venue diagram</h3>
        <p>Draw the site as people know it — not as an aerial photograph.</p>
      </div>
      <span class="vd-save" :class="`vd-save--${saveState}`" aria-live="polite">{{ saveLabel }}</span>
    </div>

    <div class="vd-tools" role="toolbar" aria-label="Diagram tools">
      <button v-for="item in tools" :key="item.key" type="button" class="vd-tool"
        :class="{ 'vd-tool--active': tool === item.key }" :aria-pressed="tool === item.key"
        @click="chooseTool(item.key)">
        {{ item.label }}
      </button>
    </div>

    <p v-if="tool" class="vd-instruction">
      {{ instruction }} <button v-if="draft.length" type="button" class="vd-text-btn" @click="undo">Undo point</button>
      <button v-if="canFinish" type="button" class="vd-text-btn" @click="finish">Finish</button>
      <button type="button" class="vd-text-btn" @click="cancel">Cancel</button>
    </p>

    <div ref="stage" class="vd-stage" :class="{ 'vd-stage--drawing': !!tool }" @click="onStageClick">
      <img :src="plan.image_url" alt="Blank venue diagram canvas" class="vd-image" draggable="false" />
      <svg class="vd-svg" viewBox="0 0 1000 625" preserveAspectRatio="none" aria-hidden="true">
        <polygon v-if="diagram.boundary?.length" :points="points(diagram.boundary)" class="vd-boundary" />
        <template v-for="area in diagram.areas" :key="area.id">
          <polygon :points="points(area.points)" :class="`vd-area vd-area--${area.kind}`" />
          <text v-if="area.label" :x="centroid(area.points)[0] * 1000" :y="centroid(area.points)[1] * 625" class="vd-area-label">{{ area.label }}</text>
        </template>
        <polyline v-for="(line, index) in paths" :key="`path-${index}`" :points="points(line)" class="vd-path" />
        <polyline v-if="draft.length > 1" :points="points(draft)" class="vd-draft" />
        <circle v-for="(point, index) in draft" :key="`draft-${index}`" :cx="point[0] * 1000" :cy="point[1] * 625" r="7" class="vd-draft-point" />
      </svg>
      <button v-for="place in venue.places" :key="place.id" type="button" class="vd-place"
        :style="{ left: `${place.x * 100}%`, top: `${place.y * 100}%` }" :title="place.name" @click.stop="selectPlace(place.id)">
        <span></span>{{ place.name }}
      </button>
    </div>

    <div class="vd-inspector">
      <template v-if="selectedPlace">
        <div class="vd-inspector-head"><strong>Edit location</strong><button type="button" class="vd-text-btn" @click="selectedPlaceId = null">Done</button></div>
        <label>Name<input v-model="selectedPlace.name" maxlength="120" @change="save" /></label>
        <label>Type<input v-model="selectedPlace.category" maxlength="60" placeholder="Entrance, food, stage…" @change="save" /></label>
        <label>Link to 360 view (optional)
          <select v-model="selectedPlace.scene_id" @change="save">
            <option value="">No 360 link</option>
            <option v-for="scene in scenes" :key="scene.id" :value="scene.id">{{ scene.name }}</option>
          </select>
        </label>
        <button type="button" class="vd-delete" @click="removePlace(selectedPlace.id)">Remove location</button>
      </template>
      <template v-else>
        <strong>Start with the outline</strong>
        <p>Mark the fence or site edge, then add buildings, paths, and visitor locations. You can change every part later.</p>
      </template>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { toast } from 'vue-sonner'
import type { FloorPlan } from '~/shared/utils/floorPlan'
import type { VenueDiagram, VenueFloorData, VenuePlace } from '~/shared/utils/venue'

type Point = [number, number]
type Tool = 'boundary' | 'building' | 'fence' | 'area' | 'path' | 'place'

const props = defineProps<{
  plan: FloorPlan
  scenes: Array<{ id: string; name: string }>
  setVenue: (id: string, venue: VenueFloorData) => Promise<void>
}>()

const tools: Array<{ key: Tool; label: string }> = [
  { key: 'boundary', label: 'Site edge' }, { key: 'building', label: 'Building' },
  { key: 'fence', label: 'Fence' }, { key: 'area', label: 'Area' },
  { key: 'path', label: 'Path' }, { key: 'place', label: 'Location' },
]
const stage = ref<HTMLElement | null>(null)
const tool = ref<Tool | null>(null)
const draft = ref<Point[]>([])
const selectedPlaceId = ref<string | null>(null)
const saveState = ref<'idle' | 'saving' | 'saved' | 'error'>('idle')
let saving: Promise<void> | null = null

function cloneVenue(input: VenueFloorData | null | undefined): VenueFloorData {
  const value = input ?? { places: [], nodes: [], edges: [], links: [], kind: 'events' as const }
  return {
    ...value,
    kind: value.kind ?? 'events',
    places: value.places.map(p => ({ ...p, entrances: p.entrances ? [...p.entrances] : undefined })),
    nodes: value.nodes.map(p => [p[0], p[1]] as Point),
    edges: value.edges.map(e => [...e] as [number, number] | [number, number, number]),
    links: value.links.map(l => ({ ...l })),
    diagram: { boundary: value.diagram?.boundary?.map(p => [p[0], p[1]] as Point), areas: value.diagram?.areas?.map(a => ({ ...a, points: a.points.map(p => [p[0], p[1]] as Point) })) ?? [] },
  }
}
const venue = ref<VenueFloorData>(cloneVenue(props.plan.venue))
watch(() => props.plan.id, () => { venue.value = cloneVenue(props.plan.venue); selectedPlaceId.value = null; cancel() })
const diagram = computed<VenueDiagram>(() => venue.value.diagram ?? { areas: [] })
const selectedPlace = computed(() => venue.value.places.find(p => p.id === selectedPlaceId.value) ?? null)
const paths = computed<Point[][]>(() => {
  const nodes = venue.value.nodes
  return venue.value.edges.map(edge => [nodes[edge[0]], nodes[edge[1]]].filter(Boolean) as Point[]).filter(line => line.length === 2)
})
const canFinish = computed(() => tool.value === 'path' ? draft.value.length >= 2 : tool.value === 'place' ? false : draft.value.length >= 3)
const instruction = computed(() => {
  const name = tools.find(item => item.key === tool.value)?.label.toLowerCase() ?? ''
  if (tool.value === 'place') return 'Click where visitors should find this location.'
  return `Click to draw the ${name}. ${tool.value === 'path' ? 'Use at least two points.' : 'Use at least three points.'}`
})
const saveLabel = computed(() => saveState.value === 'saving' ? 'Saving…' : saveState.value === 'saved' ? 'Saved' : saveState.value === 'error' ? 'Not saved' : 'Draft')

function chooseTool(next: Tool) { tool.value = tool.value === next ? null : next; draft.value = [] }
function cancel() { tool.value = null; draft.value = [] }
function undo() { draft.value.pop() }
function pointId(prefix: string) { return `${prefix}-${crypto.randomUUID().slice(0, 8)}` }
function onStageClick(event: MouseEvent) {
  if (!tool.value || !stage.value) return
  const box = stage.value.getBoundingClientRect()
  const point: Point = [Math.max(0, Math.min(1, (event.clientX - box.left) / box.width)), Math.max(0, Math.min(1, (event.clientY - box.top) / box.height))]
  if (tool.value === 'place') {
    const item: VenuePlace = { id: pointId('place'), name: 'New location', category: '', x: point[0], y: point[1] }
    venue.value.places.push(item); selectedPlaceId.value = item.id; void save(); cancel(); return
  }
  draft.value.push(point)
}
function finish() {
  if (!tool.value || !canFinish.value) return
  const points = [...draft.value]
  const current = diagram.value
  if (tool.value === 'path') {
    const first = venue.value.nodes.length
    venue.value.nodes.push(...points)
    for (let i = 1; i < points.length; i++) venue.value.edges.push([first + i - 1, first + i])
  } else if (tool.value === 'boundary') {
    venue.value.diagram = { ...current, boundary: points }
  } else {
    const kind = tool.value === 'building' ? 'building' : tool.value === 'fence' ? 'fence' : 'area'
    venue.value.diagram = { ...current, areas: [...current.areas, { id: pointId(kind), kind, points, label: kind === 'area' ? 'New area' : undefined }] }
  }
  void save(); cancel()
}
function selectPlace(id: string) { if (!tool.value) selectedPlaceId.value = id }
function removePlace(id: string) { venue.value.places = venue.value.places.filter(place => place.id !== id); selectedPlaceId.value = null; void save() }
async function save() {
  if (saving) return saving
  saveState.value = 'saving'
  // Select controls use an empty string for “none”; the API correctly treats
  // scene_id as a UUID, so omit it rather than sending an invalid empty UUID.
  const payload = cloneVenue(venue.value)
  payload.places = payload.places.map(place => {
    const { scene_id, ...rest } = place
    return scene_id ? { ...rest, scene_id } : rest
  })
  saving = props.setVenue(props.plan.id, payload)
    .then(() => { saveState.value = 'saved'; window.setTimeout(() => { if (saveState.value === 'saved') saveState.value = 'idle' }, 1600) })
    .catch(() => { saveState.value = 'error'; toast.error('Could not save the venue diagram. Try again.') })
    .finally(() => { saving = null })
  return saving
}
function points(value: Point[]) { return value.map(p => `${p[0] * 1000},${p[1] * 625}`).join(' ') }
function centroid(value: Point[]): Point { const total = value.reduce((sum, p) => [sum[0] + p[0], sum[1] + p[1]] as Point, [0, 0]); return [total[0] / value.length, total[1] / value.length] }
</script>

<style scoped>
.vd { --vd-surface: #16181d; --vd-panel: #20242b; --vd-line: rgba(255,255,255,.14); --vd-text: #f3f5f7; --vd-muted: #b5bcc8; --vd-accent: #75d89a; color: var(--vd-text); border-top: 1px solid var(--vd-line); margin-top: 20px; padding-top: 18px; }
.vd-head { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; }.vd h3 { margin:0; font-size:15px; }.vd-head p,.vd-inspector p { margin:4px 0 0; color:var(--vd-muted); font-size:12px; line-height:1.45; }.vd-save { font-size:12px; color:var(--vd-muted); }.vd-save--saved { color:var(--vd-accent); }.vd-save--error { color:#ff9b9b; }
.vd-tools { display:flex; gap:6px; flex-wrap:wrap; margin:14px 0 9px; }.vd-tool,.vd-text-btn,.vd-delete { font:inherit; cursor:pointer; }.vd-tool { min-height:36px; padding:0 10px; border:1px solid var(--vd-line); border-radius:8px; background:transparent; color:var(--vd-text); font-size:12px; }.vd-tool--active { background:var(--vd-accent); border-color:var(--vd-accent); color:#082112; }.vd-tool:focus-visible,.vd-text-btn:focus-visible,.vd-place:focus-visible { outline:2px solid #fff; outline-offset:2px; }
.vd-instruction { margin:0 0 10px; padding:9px 10px; border-left:2px solid var(--vd-accent); background:rgba(117,216,154,.09); color:var(--vd-muted); font-size:12px; line-height:1.45; }.vd-text-btn { margin-left:8px; border:0; padding:0; background:transparent; color:var(--vd-text); text-decoration:underline; font-size:12px; }
.vd-stage { position:relative; aspect-ratio: 1.6; overflow:hidden; border:1px solid var(--vd-line); border-radius:10px; background:#e8e3d6; touch-action:none; }.vd-stage--drawing { cursor:crosshair; }.vd-image,.vd-svg { position:absolute; inset:0; width:100%; height:100%; }.vd-image { object-fit:cover; user-select:none; pointer-events:none; }.vd-svg { pointer-events:none; }.vd-boundary { fill:rgba(30,42,48,.045); stroke:#132d34; stroke-width:5; stroke-dasharray:10 7; }.vd-area { stroke-width:3; stroke-linejoin:round; }.vd-area--building { fill:#627475; stroke:#314b4b; }.vd-area--fence { fill:none; stroke:#8a6545; stroke-width:5; stroke-dasharray:9 5; }.vd-area--area { fill:#b9cc94; stroke:#66784d; }.vd-area-label { fill:#172024; text-anchor:middle; dominant-baseline:middle; font:700 19px/1 system-ui,sans-serif; pointer-events:none; }.vd-path { fill:none; stroke:#f7f2e8; stroke-width:11; stroke-linecap:round; filter:drop-shadow(0 1px 1px rgba(0,0,0,.35)); }.vd-draft { fill:none; stroke:#d97835; stroke-width:4; stroke-dasharray:8 6; }.vd-draft-point { fill:#d97835; stroke:#fff; stroke-width:3; }
.vd-place { position:absolute; z-index:2; transform:translate(-50%,-100%); max-width:128px; border:0; padding:4px 7px; border-radius:6px; background:#142b34; color:#fff; font-size:11px; font-weight:750; line-height:1.2; box-shadow:0 2px 7px rgba(0,0,0,.28); white-space:nowrap; overflow:hidden; text-overflow:ellipsis; cursor:pointer; }.vd-place span { display:inline-block; width:7px; height:7px; margin-right:5px; border-radius:50%; background:var(--vd-accent); }
.vd-inspector { margin-top:10px; padding:12px; border:1px solid var(--vd-line); border-radius:9px; background:var(--vd-panel); font-size:12px; }.vd-inspector-head { display:flex; justify-content:space-between; align-items:center; }.vd-inspector label { display:grid; gap:5px; margin-top:10px; color:var(--vd-muted); }.vd-inspector input,.vd-inspector select { height:36px; min-width:0; padding:0 9px; border:1px solid var(--vd-line); border-radius:6px; background:var(--vd-surface); color:var(--vd-text); font:inherit; }.vd-delete { margin-top:12px; border:0; padding:0; background:transparent; color:#ffaaa7; font-size:12px; }
@media (max-width:640px) { .vd-tool { flex:1 0 auto; min-height:44px; }.vd-place { max-width:96px; font-size:10px; }.vd-stage { border-radius:7px; } }
</style>
