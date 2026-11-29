<template>
  <section class="mi" aria-labelledby="map-intelligence-title">
    <header class="mi-head">
      <div>
        <p class="mi-eyebrow">Map workspace</p>
        <h2 id="map-intelligence-title">Scene intelligence</h2>
        <p>Review room, outdoor and venue suggestions before placing them on a map.</p>
      </div>
      <span v-if="summary" class="mi-count" aria-label="Scenes ready for review">{{ summary }}</span>
    </header>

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
      <p class="mi-step"><span>Step 1 of 3</span><strong>Set the map scope</strong></p>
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
      <span><strong>Scope:</strong> {{ planLabel(plan.scope) }}<template v-if="plan.scope === 'multi_building'"> · {{ plan.connect_buildings ? 'connect buildings' : 'keep buildings separate' }}</template></span>
      <button type="button" class="mi-text-button" @click="startEditingPlan">Change</button>
    </div>

    <div v-if="!analyses.length" class="mi-state">
      <span class="mi-state__glyph" aria-hidden="true">01</span>
      <p>{{ plan ? 'Run a private scene review to identify indoor rooms, outdoor areas and likely venue types. Nothing changes in your tour until you approve it.' : 'Set up the map first. We only ask a second question when this is a multi-building tour.' }}</p>
    </div>

    <template v-else>
      <div class="mi-queue-head">
        <div>
          <p class="mi-step"><span>Step 2 of 3</span><strong>Review scene suggestions</strong></p>
          <p>{{ queueSummary }}</p>
        </div>
        <button v-if="failedSceneIds.length" type="button" class="mi-action" :disabled="retrying" @click="retryFailed">
          {{ retrying ? 'Retrying…' : `Retry ${failedSceneIds.length} failed` }}
        </button>
      </div>

      <div v-if="failedSceneIds.length" class="mi-alert" role="status">
        <div class="mi-alert__mark" aria-hidden="true">!</div>
        <div><strong>Analysis needs attention</strong><p>{{ failureSummary }}</p></div>
      </div>

      <ul class="mi-list" aria-label="Scene suggestions">
        <li v-for="item in analyses" :key="item.scene_id" class="mi-item" :class="`mi-item--${item.status}`">
          <img v-if="item.scene.thumbnail_url" :src="item.scene.thumbnail_url" :alt="`Preview of ${item.scene.name}`" class="mi-thumb" />
          <span v-else class="mi-thumb mi-thumb--blank" aria-hidden="true" />
          <div class="mi-copy">
            <div class="mi-card-head"><strong>{{ item.scene.name || 'Untitled view' }}</strong><span class="mi-status" :class="`mi-status--${item.status}`">{{ statusLabel(item) }}</span></div>
            <template v-if="item.status === 'ready' && item.analysis">
              <span class="mi-route" :class="`mi-route--${item.analysis.environment}`">{{ route(item.analysis.environment) }}</span>
              <span class="mi-detail">{{ room(item.analysis.room_type) }} · {{ venue(item.analysis.venue_type) }} · {{ confidence(item.analysis.confidence) }}</span>
              <span class="mi-review" :class="`mi-review--${item.review_status}`">{{ reviewLabel(item.review_status) }}</span>
            </template>
            <template v-else-if="item.status === 'failed'">
              <span class="mi-failed">{{ failureLabel(item.error_message) }}</span>
              <span class="mi-detail">{{ failureNextStep(item.error_message) }}</span>
            </template>
            <span v-else class="mi-pending">{{ item.status === 'processing' ? 'Reading this 360° scene…' : 'Waiting for the analysis worker…' }}</span>
          </div>
          <div v-if="item.status === 'ready' && item.analysis" class="mi-actions">
            <button type="button" :disabled="saving === item.scene_id" class="mi-action" @click="review(item, 'accepted')">Use</button>
            <button type="button" :disabled="saving === item.scene_id" class="mi-action mi-action--quiet" @click="review(item, 'rejected')">Correct</button>
          </div>
        </li>
      </ul>
    </template>

    <div v-if="plan && analyses.length && !hasInFlight" class="mi-paths">
      <div class="mi-paths__head">
        <div>
          <p class="mi-step"><span>Step 3 of 3</span><strong>Review suggested links</strong></p>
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
  error_message: string | null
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
const retrying = ref(false)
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
const failedSceneIds = computed(() => analyses.value.filter(item => item.status === 'failed').map(item => item.scene_id))
const queueSummary = computed(() => {
  const ready = analyses.value.filter(item => item.status === 'ready').length
  const pending = analyses.value.filter(item => item.status === 'queued' || item.status === 'processing').length
  const failed = failedSceneIds.value.length
  const parts = [`${ready} ready`]
  if (pending) parts.push(`${pending} in progress`)
  if (failed) parts.push(`${failed} need attention`)
  return parts.join(' · ')
})
const failureSummary = computed(() => {
  const examples = [...new Set(analyses.value.filter(item => item.status === 'failed').map(item => failureLabel(item.error_message)))]
  return examples.length === 1 ? examples[0] : `${failedSceneIds.value.length} scenes could not be completed. Retry them after the service is available.`
})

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
function statusLabel(item: Row) {
  if (item.status === 'ready') return item.review_status === 'accepted' ? 'Used' : item.review_status === 'rejected' ? 'Correct' : 'Review'
  if (item.status === 'failed') return 'Needs attention'
  return item.status === 'processing' ? 'Working' : 'Queued'
}
function failureLabel(value: string | null) {
  const message = String(value ?? '').toLowerCase()
  if (/not configured|unauthori[sz]ed|returned 401|returned 403|token/.test(message)) return 'The analysis connection needs to be restored.'
  if (/timed out|timeout|abort/.test(message)) return 'The analysis service took too long to respond.'
  if (/returned 5\d\d|service unavailable|model/.test(message)) return 'The analysis service is temporarily unavailable.'
  if (/fetch|image|panorama|view/.test(message)) return 'This scene could not be prepared for analysis.'
  return 'This scene could not be analysed right now.'
}
function failureNextStep(value: string | null) {
  const message = String(value ?? '').toLowerCase()
  if (/fetch|image|panorama|view/.test(message)) return 'Check that the panorama opens in the tour, then retry.'
  if (/not configured|unauthori[sz]ed|returned 401|returned 403|token|returned 5\d\d|service unavailable|model/.test(message)) return 'Retry after the map analysis service has been restored.'
  return 'Retry this scene. Your map and published tour are unchanged.'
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

async function analyse(sceneIds?: string[]) {
  running.value = true
  error.value = ''
  try {
    await apiFetch(`/spaces/${props.spaceId}/map-intelligence/analyse`, {
      method: 'POST',
      ...(sceneIds?.length ? { body: { scene_ids: sceneIds } } : {}),
    })
    await load()
  } catch (err: any) {
    error.value = message(err, 'Could not queue the scene review.')
  } finally {
    running.value = false
  }
}

async function retryFailed() {
  if (!failedSceneIds.value.length) return
  retrying.value = true
  try {
    await analyse(failedSceneIds.value)
  } finally {
    retrying.value = false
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
  --surface: #151a20;
  --surface-alt: #202730;
  --text-main: #f5f7fa;
  --text-muted: #aeb7c4;
  --text-dim: #7e8999;
  --border: rgba(198,214,230,.16);
  --accent: #4fcc88;
  --accent-foreground: #07150d;
  --danger: #f39a9a;
  --danger-bg: rgba(189, 66, 65, .16);
  --success: #72dca2;
  display: grid; gap: 12px; margin-top: 28px; padding: 18px;
  border-top: 1px solid var(--border); color: var(--text-main);
  background: #10151b;
  border: 1px solid var(--border);
  border-radius: 14px;
}
.mi-head { display: flex; justify-content: space-between; gap: 12px; align-items: flex-start; }
.mi-eyebrow, .mi-step { margin: 0; color: var(--text-dim); font-size: 10px; font-weight: 800; letter-spacing: .09em; line-height: 1.3; text-transform: uppercase; }
.mi-step { display: flex; align-items: center; flex-wrap: wrap; gap: 6px; }
.mi-step span { color: #9dcfb4; }
.mi-step strong { color: var(--text-main); font-size: inherit; }
.mi h2 { margin: 0; font-size: 14px; letter-spacing: -.01em; color: inherit; }
.mi-head p, .mi-note, .mi-state p { max-width: 44ch; margin: 4px 0 0; font-size: 12px; line-height: 1.45; color: var(--text-muted); }
.mi-head .mi-eyebrow { margin: 0 0 4px; }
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
.mi-state { display: flex; gap: 10px; align-items: center; padding: 14px; border: 1px dashed var(--border); background: rgba(255,255,255,.018); }
.mi-state--loading { min-height: 66px; }
.mi-state--loading p { margin: 0; }
.mi-state__glyph { display: grid; width: 28px; height: 28px; flex: 0 0 auto; place-items: center; border: 1px solid rgba(79,204,136,.55); color: #9ce4ba; font-size: 9px; font-weight: 800; font-variant-numeric: tabular-nums; }
.mi-unavailable { display: grid; grid-template-columns: 30px minmax(0,1fr); gap: 10px; align-items: start; padding: 14px; border: 1px solid var(--border); border-radius: var(--vo-radius-sm); background: var(--surface); }
.mi-unavailable__mark { display: grid; width: 28px; height: 28px; place-items: center; border: 1px solid var(--danger); border-radius: 50%; color: var(--danger); font-size: 15px; font-weight: 800; }
.mi-unavailable h3 { margin: 1px 0 0; color: var(--text-main); font-size: 12px; }
.mi-unavailable p { margin: 4px 0 0; color: var(--text-muted); font-size: 12px; line-height: 1.45; }
.mi-unavailable .mi-button { grid-column: 2; justify-self: start; margin-top: 2px; }
.mi-queue-head { display: flex; justify-content: space-between; gap: 10px; align-items: flex-end; }
.mi-queue-head > div > p:last-child { margin: 4px 0 0; color: var(--text-muted); font-size: 11px; line-height: 1.4; }
.mi-alert { display: grid; grid-template-columns: 30px minmax(0,1fr); gap: 9px; align-items: start; padding: 10px; border: 1px solid rgba(233,106,104,.45); background: var(--danger-bg); }
.mi-alert__mark { display: grid; width: 26px; height: 26px; place-items: center; border: 1px solid var(--danger); color: var(--danger); font-size: 13px; font-weight: 800; }
.mi-alert strong { display: block; color: var(--text-main); font-size: 11.5px; }
.mi-alert p { margin: 3px 0 0; color: var(--text-muted); font-size: 10.5px; line-height: 1.4; }
.mi-list { display: grid; gap: 8px; margin: 0; padding: 0; list-style: none; }
.mi-item { display: grid; grid-template-columns: 46px minmax(0,1fr) auto; gap: 10px; align-items: center; min-height: 70px; padding: 10px; border: 1px solid var(--border); background: var(--surface); }
.mi-item--failed { border-color: rgba(233,106,104,.38); }
.mi-thumb { display: block; width: 46px; height: 46px; object-fit: cover; background: var(--surface-alt); }
.mi-thumb--blank { border: 1px solid var(--border); }
.mi-copy { display: grid; min-width: 0; gap: 1px; }
.mi-card-head { display: flex; min-width: 0; justify-content: space-between; gap: 6px; align-items: center; }
.mi-copy strong { overflow: hidden; font-size: 11.5px; line-height: 1.25; text-overflow: ellipsis; white-space: nowrap; }
.mi-status { flex: 0 0 auto; color: var(--text-dim); font-size: 9px; font-weight: 800; letter-spacing: .045em; text-transform: uppercase; }
.mi-status--ready { color: #9ae4ba; }
.mi-status--failed { color: var(--danger); }
.mi-status--processing { color: #e9c775; }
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
@media (max-width: 480px) {
  .mi { margin-top: 20px; padding: 14px; }
  .mi-queue-head { align-items: flex-start; flex-direction: column; }
  .mi-queue-head .mi-action { width: 100%; }
  .mi-item { grid-template-columns: 42px minmax(0,1fr); gap: 8px; padding: 9px; }
  .mi-thumb { width: 42px; height: 42px; }
  .mi-actions { grid-column: 2; grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .mi-action { width: 100%; }
}
</style>
