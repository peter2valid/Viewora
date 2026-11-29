<template>
  <section class="mi" aria-labelledby="map-intelligence-title">
    <div class="mi-head">
      <div>
        <h2 id="map-intelligence-title">Map intelligence</h2>
        <p>Reviews each 360° scene before you decide between a floor map and an aerial map.</p>
      </div>
      <span v-if="summary" class="mi-count" aria-label="Scenes reviewed">{{ summary }}</span>
    </div>

    <div v-if="loading" class="mi-state mi-state--loading" aria-live="polite">
      <span class="mi-spin mi-spin--muted" aria-hidden="true" />
      <p>Checking map intelligence…</p>
    </div>

    <div v-else-if="unavailable" class="mi-unavailable" role="status">
      <div class="mi-unavailable__mark" aria-hidden="true">!</div>
      <div>
        <h3>Map intelligence is not ready</h3>
        <p>{{ unavailableMessage }}</p>
      </div>
      <button type="button" class="mi-button mi-button--primary" @click="retry">Try again</button>
    </div>

    <template v-else>
    <p v-if="error" class="mi-error" role="status">{{ error }}</p>

    <form v-if="!plan || editingPlan" class="mi-setup" @submit.prevent="savePlan">
      <fieldset>
        <legend>What does this tour cover?</legend>
        <label class="mi-choice">
          <input v-model="planDraft.scope" type="radio" value="single_property" />
          <span>One home or venue</span>
        </label>
        <label class="mi-choice">
          <input v-model="planDraft.scope" type="radio" value="multi_floor_building" />
          <span>One building with several floors</span>
        </label>
        <label class="mi-choice">
          <input v-model="planDraft.scope" type="radio" value="multi_building" />
          <span>Several homes or buildings</span>
        </label>
      </fieldset>
      <fieldset v-if="planDraft.scope === 'multi_building'" class="mi-follow-up">
        <legend>Should visitors move between buildings?</legend>
        <label class="mi-choice"><input v-model="planDraft.connect_buildings" type="radio" :value="true" /> <span>Yes, connect them</span></label>
        <label class="mi-choice"><input v-model="planDraft.connect_buildings" type="radio" :value="false" /> <span>No, keep them separate</span></label>
      </fieldset>
      <div class="mi-setup__actions">
        <button type="submit" class="mi-button mi-button--primary" :disabled="savingPlan">{{ savingPlan ? 'Saving…' : 'Continue to scene review' }}</button>
        <button v-if="plan" type="button" class="mi-button" :disabled="savingPlan" @click="editingPlan = false">Cancel</button>
      </div>
    </form>

    <div v-else class="mi-plan">
      <span><strong>Map setup:</strong> {{ planLabel(plan.scope) }}<template v-if="plan.scope === 'multi_building'"> · {{ plan.connect_buildings ? 'connect buildings' : 'keep buildings separate' }}</template></span>
      <button type="button" class="mi-text-button" @click="startEditingPlan">Change</button>
    </div>

    <div v-if="!analyses.length" class="mi-state">
      <p>{{ plan ? 'Analyse your ready 360° scenes to identify indoor rooms, outdoor areas and likely venue types.' : 'Set up the map first. We only ask a second question when this is a multi-building tour.' }}</p>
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

    <div v-if="plan && analyses.length && !hasInFlight" class="mi-paths">
      <div class="mi-paths__head">
        <div>
          <h3>Suggested pathways</h3>
          <p>Uses placed scene pins and facing direction. Nothing is added until you approve it.</p>
        </div>
        <button type="button" class="mi-action" :disabled="suggestingPaths" @click="suggestPaths">{{ suggestingPaths ? 'Checking…' : pathSuggestions.length ? 'Refresh' : 'Suggest paths' }}</button>
      </div>
      <p v-if="pathNote" class="mi-paths__note">{{ pathNote }}</p>
      <ul v-if="pathSuggestions.length" class="mi-path-list" aria-label="Suggested navigation paths">
        <li v-for="item in pathSuggestions" :key="item.id">
          <label>
            <input v-model="selectedPathIds" type="checkbox" :value="item.id" />
            <span><strong>{{ item.fromSceneName }}</strong> to <strong>{{ item.toSceneName }}</strong><small>{{ item.label }} · {{ Math.round(item.confidence * 100) }}% confidence</small></span>
          </label>
        </li>
      </ul>
      <button v-if="pathSuggestions.length" type="button" class="mi-run" :disabled="applyingPaths || !selectedPathIds.length" @click="applyPaths">
        {{ applyingPaths ? 'Adding pathways…' : `Add ${selectedPathIds.length} selected path${selectedPathIds.length === 1 ? '' : 's'}` }}
      </button>
    </div>

    <button
      type="button"
      class="mi-run"
      :disabled="running || !plan || savingPlan"
      @click="analyse"
    >
      <span v-if="running" class="mi-spin" aria-hidden="true" />
      {{ running ? 'Queuing scenes…' : !plan ? 'Set up map first' : analyses.length ? 'Analyse again' : 'Review scenes' }}
    </button>
    <p class="mi-note">Suggestions never change your published tour. Confirm each one before using it in a map.</p>
    </template>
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
type MapScope = 'single_property' | 'multi_floor_building' | 'multi_building'
type MapPlan = { scope: MapScope; connect_buildings: boolean | null; updated_at: string }
type PathSuggestion = {
  id: string; fromSceneId: string; fromSceneName: string; toSceneId: string; toSceneName: string
  yaw: number; pitch: number; label: string; icon?: string; scale?: number; confidence: number
}

const props = defineProps<{ spaceId: string }>()
const { apiFetch } = useApiFetch()
const analyses = ref<Row[]>([])
const configured = ref(true)
const loading = ref(true)
const running = ref(false)
const saving = ref<string | null>(null)
const unavailable = ref(false)
const unavailableMessage = ref('Map intelligence is not available in this deployment yet.')
const plan = ref<MapPlan | null>(null)
const editingPlan = ref(false)
const savingPlan = ref(false)
const planDraft = ref<{ scope: MapScope | null; connect_buildings: boolean | null }>({ scope: null, connect_buildings: null })
const suggestingPaths = ref(false)
const applyingPaths = ref(false)
const pathSuggestions = ref<PathSuggestion[]>([])
const selectedPathIds = ref<string[]>([])
const pathNote = ref('')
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
  const candidate = err?.data?.statusMessage || err?.data?.message || err?.message || ''
  return /the route .* was not found|not found on this server/i.test(candidate) ? fallback : candidate || fallback
}
function room(value: string) { return value.replace(/-/g, ' ') }
function venue(value: string) { return value === 'uncertain' ? 'venue needs review' : value.replace(/-/g, ' ') }
function confidence(value: number) { return `${Math.round(value * 100)}% confidence` }
function route(value: Analysis['environment']) {
  if (value === 'outdoor') return 'Aerial map'
  if (value === 'indoor') return 'Floor map'
  return 'Map type needs review'
}
function planLabel(value: MapScope) {
  return value === 'single_property' ? 'one home or venue' : value === 'multi_floor_building' ? 'one building with several floors' : 'several homes or buildings'
}
function reviewLabel(value: Row['review_status']) {
  return value === 'accepted' ? 'Marked for use' : value === 'rejected' ? 'Needs correction' : 'Review needed'
}

async function load() {
  loading.value = true
  try {
    const result: any = await apiFetch(`/spaces/${props.spaceId}/map-intelligence`)
    analyses.value = (result?.analyses ?? []).map(normalise)
    plan.value = result?.plan ?? null
    if (plan.value && !editingPlan.value) {
      planDraft.value = { scope: plan.value.scope, connect_buildings: plan.value.connect_buildings }
    }
    configured.value = result?.configured !== false
    unavailable.value = !configured.value
    if (unavailable.value) unavailableMessage.value = 'Map intelligence has not been connected to this workspace yet.'
    error.value = ''
  } catch (err: any) {
    unavailable.value = true
    unavailableMessage.value = 'This deployment cannot reach map intelligence yet. Deploy the matching backend, then try again.'
    error.value = ''
  } finally {
    loading.value = false
  }
}

function retry() {
  void load()
}

function startEditingPlan() {
  if (plan.value) planDraft.value = { scope: plan.value.scope, connect_buildings: plan.value.connect_buildings }
  editingPlan.value = true
}

async function savePlan() {
  if (!planDraft.value.scope) {
    error.value = 'Choose what this tour covers.'
    return
  }
  if (planDraft.value.scope === 'multi_building' && planDraft.value.connect_buildings === null) {
    error.value = 'Choose whether visitors should move between buildings.'
    return
  }
  savingPlan.value = true
  error.value = ''
  try {
    const result: any = await apiFetch(`/spaces/${props.spaceId}/map-intelligence/plan`, {
      method: 'PUT',
      body: {
        scope: planDraft.value.scope,
        ...(planDraft.value.scope === 'multi_building' ? { connect_buildings: planDraft.value.connect_buildings } : {}),
      },
    })
    plan.value = result.plan
    editingPlan.value = false
  } catch (err: any) {
    error.value = message(err, 'Could not save map setup.')
  } finally {
    savingPlan.value = false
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

async function suggestPaths() {
  suggestingPaths.value = true
  error.value = ''
  pathNote.value = ''
  try {
    const result: any = await apiFetch(`/spaces/${props.spaceId}/auto-link/floor-plan`, { method: 'POST' })
    pathSuggestions.value = (result?.suggestions ?? []).map((item: any) => ({
      ...item,
      id: `${item.fromSceneId}:${item.toSceneId}`,
      confidence: Number(item.confidence ?? 0),
    }))
    selectedPathIds.value = pathSuggestions.value.map(item => item.id)
    const skipped = (result?.unpinned?.length ?? 0) + (result?.noDirection?.length ?? 0)
    pathNote.value = skipped ? `${skipped} scene${skipped === 1 ? '' : 's'} need a pin or facing direction before every path can be suggested.` : pathSuggestions.value.length ? '' : 'No new paths found. Your current links may already cover this tour.'
  } catch (err: any) {
    error.value = message(err, 'Could not suggest pathways.')
  } finally {
    suggestingPaths.value = false
  }
}

async function applyPaths() {
  applyingPaths.value = true
  error.value = ''
  try {
    const chosen = pathSuggestions.value.filter(item => selectedPathIds.value.includes(item.id))
    for (const item of chosen) {
      await apiFetch(`/scenes/${item.fromSceneId}/hotspots`, {
        method: 'POST',
        body: {
          type: 'scene_link', yaw: item.yaw, pitch: item.pitch, label: item.label,
          target_scene_id: item.toSceneId, content: { icon: item.icon, scale: item.scale ?? 1 },
        },
      })
    }
    pathSuggestions.value = pathSuggestions.value.filter(item => !selectedPathIds.value.includes(item.id))
    selectedPathIds.value = []
    pathNote.value = `${chosen.length} pathway${chosen.length === 1 ? '' : 's'} added. Review them in the 360° tour before publishing.`
  } catch (err: any) {
    error.value = message(err, 'Some pathways could not be added. Check the tour and try again.')
  } finally {
    applyingPaths.value = false
  }
}

onMounted(() => {
  void load()
  poller = setInterval(() => { if (hasInFlight.value) void load() }, 3500)
})
onBeforeUnmount(() => { if (poller) clearInterval(poller) })
</script>

<style scoped>
.mi {
  --surface: #15171c;
  --surface-alt: #22252c;
  --text-main: #f7f8fa;
  --text-muted: #b3b8c2;
  --text-dim: #8c939f;
  --border: rgba(255,255,255,.16);
  --accent: #22c55e;
  --accent-foreground: #07120b;
  --danger: #ff9797;
  --danger-bg: rgba(185, 28, 28, .2);
  --success: #65d995;
  display: grid; gap: 12px; margin-top: 18px; padding-top: 18px;
  border-top: 1px solid var(--border); color: var(--text-main);
}
.mi-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.mi h2 { margin: 0; font-size: 14px; letter-spacing: -.01em; color: inherit; }
.mi-head p, .mi-note, .mi-state p { max-width: 44ch; margin: 4px 0 0; font-size: 12px; line-height: 1.45; color: var(--text-muted); }
.mi-count { min-width: 34px; padding: 3px 6px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); font-size: 11px; font-variant-numeric: tabular-nums; text-align: center; color: var(--text-muted); }
.mi-error { margin: 0; padding: 8px 10px; border-left: 3px solid var(--danger); background: var(--danger-bg); color: var(--danger); font-size: 11.5px; line-height: 1.4; }
.mi-setup { display: grid; gap: 12px; padding: 14px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface); }
.mi-setup fieldset { display: grid; gap: 3px; min-width: 0; margin: 0; padding: 0; border: 0; }
.mi-setup legend { padding: 0 0 5px; font-size: 12px; font-weight: 750; color: var(--text-main); }
.mi-follow-up { padding-top: 10px !important; border-top: 1px solid var(--border) !important; }
.mi-choice { display: flex; gap: 9px; align-items: center; min-height: 38px; padding: 0 8px; border-radius: 5px; color: var(--text-main); font-size: 12px; cursor: pointer; }
.mi-choice:hover { background: var(--surface-alt); }
.mi-choice input { width: 16px; height: 16px; margin: 0; accent-color: var(--accent); }
.mi-setup__actions { display: flex; gap: 6px; }
.mi-button { min-height: 36px; padding: 0 11px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface-alt); color: var(--text-main); font-size: 12px; font-weight: 750; cursor: pointer; }
.mi-button--primary { background: var(--accent); border-color: var(--accent); color: var(--accent-foreground); }
.mi-button:hover:not(:disabled) { border-color: #7f8998; }
.mi-button--primary:hover:not(:disabled) { background: #4ade80; border-color: #4ade80; }
.mi-button:disabled { opacity: .55; cursor: not-allowed; }
.mi-button:focus-visible { outline: 2px solid #fff; outline-offset: 2px; }
.mi-plan { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; padding: 8px 0; border-top: 1px solid var(--border); border-bottom: 1px solid var(--border); color: var(--text-muted); font-size: 10.5px; line-height: 1.4; }
.mi-plan strong { color: var(--text-main); }
.mi-text-button { margin: 0; padding: 0; border: 0; background: transparent; color: var(--accent); font: inherit; font-weight: 750; cursor: pointer; }
.mi-text-button:focus-visible { outline: 2px solid var(--text-main); outline-offset: 2px; }
.mi-state { display: flex; gap: 9px; align-items: center; padding: 12px 0; }
.mi-state--loading { min-height: 66px; }
.mi-state--loading p { margin: 0; }
.mi-unavailable { display: grid; grid-template-columns: 30px minmax(0,1fr); gap: 10px; align-items: start; padding: 14px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface); }
.mi-unavailable__mark { display: grid; width: 28px; height: 28px; place-items: center; border: 1px solid var(--danger); border-radius: 50%; color: var(--danger); font-size: 15px; font-weight: 800; }
.mi-unavailable h3 { margin: 1px 0 0; color: var(--text-main); font-size: 12px; }
.mi-unavailable p { margin: 4px 0 0; color: var(--text-muted); font-size: 12px; line-height: 1.45; }
.mi-unavailable .mi-button { grid-column: 2; justify-self: start; margin-top: 2px; }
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
.mi-action, .mi-run { min-height: 34px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface-alt); color: var(--text-main); font-size: 11px; font-weight: 750; cursor: pointer; }
.mi-action { min-width: 50px; }
.mi-action--quiet { color: var(--text-muted); font-weight: 600; }
.mi-action:hover:not(:disabled), .mi-run:hover:not(:disabled) { border-color: var(--text-muted); }
.mi-run { display: inline-flex; width: 100%; min-height: 42px; align-items: center; justify-content: center; gap: 7px; background: var(--accent); border-color: var(--accent); color: var(--accent-foreground); }
.mi-run:disabled, .mi-action:disabled { opacity: .5; cursor: not-allowed; }
.mi-run:focus-visible, .mi-action:focus-visible { outline: 2px solid var(--text-main); outline-offset: 2px; }
.mi-paths { display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid var(--border); }
.mi-paths__head { display: flex; justify-content: space-between; gap: 8px; align-items: flex-start; }
.mi-paths h3 { margin: 0; font-size: 11.5px; }
.mi-paths p, .mi-paths__note { margin: 3px 0 0; color: var(--text-muted); font-size: 10.5px; line-height: 1.4; }
.mi-paths__head .mi-action { min-width: 88px; }
.mi-path-list { display: grid; gap: 0; margin: 0; padding: 0; list-style: none; border-top: 1px solid var(--border); }
.mi-path-list li { border-bottom: 1px solid var(--border); }
.mi-path-list label { display: flex; gap: 8px; min-height: 44px; align-items: center; padding: 6px 0; font-size: 10.5px; line-height: 1.3; cursor: pointer; }
.mi-path-list input { width: 15px; height: 15px; flex: 0 0 auto; accent-color: var(--accent); }
.mi-path-list span { display: grid; gap: 1px; }
.mi-path-list small { color: var(--text-muted); font-size: inherit; }
.mi-note { margin: 0; }
.mi-spin { width: 13px; height: 13px; border: 2px solid color-mix(in srgb, var(--accent-foreground) 35%, transparent); border-top-color: var(--accent-foreground); border-radius: 50%; animation: mi-spin .8s linear infinite; }
.mi-spin--muted { border-color: rgba(255,255,255,.22); border-top-color: var(--accent); }
@keyframes mi-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .mi-spin { animation: none; } }
</style>
