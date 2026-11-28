<template>
  <section class="mi" aria-labelledby="map-intelligence-title">
    <div class="mi-head">
      <div>
        <h2 id="map-intelligence-title">Map intelligence</h2>
        <p>Reviews each 360° scene before you decide between a floor map and an aerial map.</p>
      </div>
      <span v-if="summary" class="mi-count" aria-label="Scenes reviewed">{{ summary }}</span>
    </div>

    <p v-if="error" class="mi-error" role="status">{{ error }}</p>

    <div v-if="!configured && !loading" class="mi-state">
      <p>Map intelligence is not available for this workspace yet.</p>
    </div>
    <div v-else-if="loading && !analyses.length" class="mi-state"><p>Loading scene review…</p></div>
    <div v-else-if="!analyses.length" class="mi-state">
      <p>Analyse your ready 360° scenes to identify indoor rooms, outdoor areas and likely venue types.</p>
    </div>

    <ul v-else class="mi-list" aria-label="Scene suggestions">
      <li v-for="item in analyses" :key="item.scene_id" class="mi-item">
        <img v-if="item.scene.thumbnail_url" :src="item.scene.thumbnail_url" :alt="`Preview of ${item.scene.name}`" class="mi-thumb" />
        <span v-else class="mi-thumb mi-thumb--blank" aria-hidden="true" />
        <div class="mi-copy">
          <strong>{{ item.scene.name || 'Untitled view' }}</strong>
          <template v-if="item.status === 'ready' && item.analysis">
            <span class="mi-route" :class="`mi-route--${item.analysis.environment}`">{{ route(item.analysis.environment) }}</span>
            <span class="mi-detail">{{ room(item.analysis.room_type) }} · {{ venue(item.analysis.venue_type) }} · {{ confidence(item.analysis.confidence) }}</span>
            <span class="mi-review" :class="`mi-review--${item.review_status}`">{{ reviewLabel(item.review_status) }}</span>
          </template>
          <span v-else-if="item.status === 'failed'" class="mi-failed">Could not analyse this scene. Try again after checking the image.</span>
          <span v-else class="mi-pending">{{ item.status === 'processing' ? 'Analysing scene…' : 'Queued for analysis' }}</span>
        </div>
        <div v-if="item.status === 'ready' && item.analysis" class="mi-actions">
          <button type="button" :disabled="saving === item.scene_id" class="mi-action" @click="review(item, 'accepted')">Use</button>
          <button type="button" :disabled="saving === item.scene_id" class="mi-action mi-action--quiet" @click="review(item, 'rejected')">Change</button>
        </div>
      </li>
    </ul>

    <button
      type="button"
      class="mi-run"
      :disabled="running || loading || !configured"
      @click="analyse"
    >
      <span v-if="running" class="mi-spin" aria-hidden="true" />
      {{ running ? 'Queuing scenes…' : analyses.length ? 'Analyse again' : 'Review scenes' }}
    </button>
    <p class="mi-note">Suggestions never change your published tour. Confirm each one before using it in a map.</p>
  </section>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useApiFetch } from '~/composables/useApiFetch'

type Analysis = {
  environment: 'indoor' | 'outdoor' | 'uncertain'
  room_type: string
  venue_type: string
  confidence: number
}
type Row = {
  scene_id: string
  status: 'queued' | 'processing' | 'ready' | 'failed'
  review_status: 'pending' | 'accepted' | 'rejected'
  analysis: Analysis | null
  scene: { id: string; name: string | null; thumbnail_url: string | null; order_index: number | null }
}

const props = defineProps<{ spaceId: string }>()
const { apiFetch } = useApiFetch()
const analyses = ref<Row[]>([])
const configured = ref(true)
const loading = ref(true)
const running = ref(false)
const saving = ref<string | null>(null)
const error = ref('')
let poller: ReturnType<typeof setInterval> | null = null

const summary = computed(() => {
  const ready = analyses.value.filter(item => item.status === 'ready').length
  return ready ? `${ready}/${analyses.value.length}` : ''
})
const hasInFlight = computed(() => analyses.value.some(item => item.status === 'queued' || item.status === 'processing'))

function normalise(item: any): Row {
  return { ...item, scene: Array.isArray(item.scenes) ? item.scenes[0] : item.scenes }
}
function message(err: any, fallback: string) {
  return err?.data?.statusMessage || err?.data?.message || err?.message || fallback
}
function room(value: string) { return value.replace(/-/g, ' ') }
function venue(value: string) { return value === 'uncertain' ? 'venue needs review' : value.replace(/-/g, ' ') }
function confidence(value: number) { return `${Math.round(value * 100)}% confidence` }
function route(value: Analysis['environment']) {
  if (value === 'outdoor') return 'Aerial map'
  if (value === 'indoor') return 'Floor map'
  return 'Map type needs review'
}
function reviewLabel(value: Row['review_status']) {
  return value === 'accepted' ? 'Marked for use' : value === 'rejected' ? 'Needs correction' : 'Review needed'
}

async function load() {
  loading.value = !analyses.value.length
  try {
    const result: any = await apiFetch(`/spaces/${props.spaceId}/map-intelligence`)
    analyses.value = (result?.analyses ?? []).map(normalise)
    configured.value = result?.configured !== false
    error.value = ''
  } catch (err: any) {
    error.value = message(err, 'Could not load map intelligence.')
  } finally {
    loading.value = false
  }
}

async function analyse() {
  running.value = true
  error.value = ''
  try {
    await apiFetch(`/spaces/${props.spaceId}/map-intelligence/analyse`, { method: 'POST' })
    await load()
  } catch (err: any) {
    error.value = message(err, 'Could not queue the scene review.')
  } finally {
    running.value = false
  }
}

async function review(item: Row, review_status: 'accepted' | 'rejected') {
  saving.value = item.scene_id
  try {
    await apiFetch(`/spaces/${props.spaceId}/map-intelligence/${item.scene_id}/review`, { method: 'PATCH', body: { review_status } })
    item.review_status = review_status
  } catch (err: any) {
    error.value = message(err, 'Could not save the review.')
  } finally {
    saving.value = null
  }
}

onMounted(() => {
  void load()
  poller = setInterval(() => { if (hasInFlight.value) void load() }, 3500)
})
onBeforeUnmount(() => { if (poller) clearInterval(poller) })
</script>

<style scoped>
.mi { display: grid; gap: 10px; margin-top: 18px; padding-top: 18px; border-top: 1px solid var(--border, rgba(255,255,255,.12)); color: var(--text-main); }
.mi-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.mi h2 { margin: 0; font-size: 13px; letter-spacing: -.01em; color: inherit; }
.mi-head p, .mi-note, .mi-state p { margin: 4px 0 0; font-size: 11.5px; line-height: 1.45; color: var(--text-muted); }
.mi-count { min-width: 34px; padding: 3px 6px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); font-size: 11px; font-variant-numeric: tabular-nums; text-align: center; color: var(--text-muted); }
.mi-error { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); background: var(--danger-bg); color: var(--danger); font-size: 11.5px; line-height: 1.4; }
.mi-state { padding: 4px 0; }
.mi-list { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--border); }
.mi-item { display: grid; grid-template-columns: 42px minmax(0,1fr) auto; gap: 9px; align-items: center; min-height: 64px; padding: 8px 0; border-bottom: 1px solid var(--border); }
.mi-thumb { display: block; width: 42px; height: 42px; object-fit: cover; background: var(--surface-alt); }
.mi-thumb--blank { border: 1px solid var(--border); }
.mi-copy { display: grid; min-width: 0; gap: 1px; }
.mi-copy strong { overflow: hidden; font-size: 11.5px; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; }
.mi-route, .mi-detail, .mi-review, .mi-pending, .mi-failed { font-size: 10.5px; line-height: 1.35; color: var(--text-muted); }
.mi-route { font-weight: 750; color: var(--text-main); }
.mi-route--outdoor { color: #0f766e; }
.mi-route--uncertain, .mi-failed { color: var(--danger); }
.mi-review { color: var(--text-dim); }
.mi-review--accepted { color: var(--success); }
.mi-review--rejected { color: var(--danger); }
.mi-actions { display: grid; gap: 3px; }
.mi-action, .mi-run { min-height: 34px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface); color: var(--text-main); font-size: 11px; font-weight: 750; cursor: pointer; }
.mi-action { min-width: 50px; }
.mi-action--quiet { color: var(--text-muted); font-weight: 600; }
.mi-action:hover:not(:disabled), .mi-run:hover:not(:disabled) { border-color: var(--text-muted); }
.mi-run { display: inline-flex; width: 100%; min-height: 42px; align-items: center; justify-content: center; gap: 7px; background: var(--accent); border-color: var(--accent); color: var(--accent-foreground); }
.mi-run:disabled, .mi-action:disabled { opacity: .5; cursor: not-allowed; }
.mi-run:focus-visible, .mi-action:focus-visible { outline: 2px solid var(--text-main); outline-offset: 2px; }
.mi-note { margin: 0; }
.mi-spin { width: 13px; height: 13px; border: 2px solid color-mix(in srgb, var(--accent-foreground) 35%, transparent); border-top-color: var(--accent-foreground); border-radius: 50%; animation: mi-spin .8s linear infinite; }
@keyframes mi-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .mi-spin { animation: none; } }
</style>
