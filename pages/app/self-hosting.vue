<template>
  <div class="sh">
    <header class="sh-head">
      <h1 class="sh-title">Self-hosting</h1>
      <p class="sh-lead">
        Host finished tours on your own website. You keep editing here on Viewora; the copy you download
        runs on your servers and keeps working without Viewora.
      </p>
    </header>

    <div v-if="!enabled" class="sh-panel sh-empty">
      <p>Self-hosting is not switched on for this account yet.</p>
    </div>

    <div v-else-if="pending" class="sh-panel sh-loading" role="status" aria-live="polite">
      <span class="sh-spinner" aria-hidden="true" />
      Loading your licenses…
    </div>

    <div v-else-if="loadError" class="sh-panel sh-empty" role="alert">
      <p class="sh-strong">We could not load your licenses.</p>
      <p>{{ loadError }}</p>
      <button class="btn btn-secondary sh-tap" type="button" @click="load">Try again</button>
    </div>

    <div v-else-if="!licenses.length" class="sh-panel sh-empty">
      <p class="sh-strong">You have no self-hosting license.</p>
      <p>
        A license lets you put your tours on your own servers, with your own domain and, if you choose,
        without the Viewora badge. Tell us which tours and which website, and we will send a quote.
      </p>
      <div class="sh-actions">
        <a class="btn btn-primary sh-tap" :href="`mailto:sales@viewora.software?subject=${encodeURIComponent('Self-hosting license')}`">Ask for a quote</a>
        <a class="btn btn-secondary sh-tap" :href="`${marketingUrl}/self-hosting`" target="_blank" rel="noopener">How it works</a>
      </div>
    </div>

    <template v-else>
      <section v-for="lic in licenses" :key="lic.id" class="sh-license" :aria-labelledby="`lic-${lic.id}`">
        <div class="sh-license-head">
          <div>
            <h2 :id="`lic-${lic.id}`" class="sh-h2">{{ lic.customer_name }}</h2>
            <p class="sh-meta">
              <span class="sh-mono">{{ lic.license_number }}</span>
              · {{ lic.tier === 'connected' ? 'Download and sync' : 'Download' }}
              <template v-if="lic.status === 'revoked'"> · <span class="sh-status-off">Revoked {{ shortDate(lic.revoked_at) }}</span></template>
            </p>
          </div>
        </div>

        <p v-if="lic.status === 'revoked'" class="sh-note">
          New downloads are switched off for this license. Copies already on your servers keep working.
        </p>

        <dl class="sh-facts">
          <div>
            <dt>Domains</dt>
            <dd>{{ lic.domains.join(', ') }}</dd>
          </div>
          <div>
            <dt>Viewora badge</dt>
            <dd>{{ lic.white_label ? 'Removed on these domains' : 'Shown' }}</dd>
          </div>
          <div>
            <dt>Updates</dt>
            <dd>
              Until {{ longDate(lic.updates_until) }}<span v-if="isPast(lic.updates_until)">. Ended: you keep the player you have, with all its rights</span>
            </dd>
          </div>
          <div>
            <dt>Enquiries go to</dt>
            <dd class="sh-break">{{ leadsLine(lic) }}</dd>
          </div>
        </dl>

        <div class="sh-table" role="table" :aria-label="`Tours in ${lic.license_number}`">
          <div class="sh-row sh-row-head" role="row">
            <span role="columnheader">Tour</span>
            <span role="columnheader">Last download</span>
            <span role="columnheader" class="sh-sr">Action</span>
          </div>
          <div v-for="t in lic.tours" :key="t.id" class="sh-row" role="row">
            <div role="cell" class="sh-tour">
              <span class="sh-strong">{{ t.title || 'Tour no longer in this account' }}</span>
              <span v-if="t.available && !t.is_published" class="sh-meta">Not published: publish it to download</span>
            </div>
            <div role="cell" class="sh-meta">
              <template v-if="lastExport(lic, t.id)">No. {{ lastExport(lic, t.id)!.export_number }} · {{ shortDate(lastExport(lic, t.id)!.created_at) }}</template>
              <template v-else>None yet</template>
            </div>
            <div role="cell" class="sh-cell-action">
              <template v-if="job && job.key === `${lic.id}:${t.id}`">
                <div class="sh-progress" role="status" aria-live="polite">
                  <div v-if="job.state === 'working'" class="sh-bar" aria-hidden="true"><span :style="{ width: `${job.percent}%` }" /></div>
                  <span class="sh-meta" :class="{ 'sh-done': job.state === 'done', 'sh-failed': job.state === 'failed' }">{{ job.text }}</span>
                </div>
                <button v-if="job.state === 'working'" type="button" class="btn btn-secondary sh-tap" @click="cancel">Cancel</button>
                <button v-else type="button" class="btn btn-secondary sh-tap" @click="download(lic, t)">{{ job.state === 'failed' ? 'Try again' : 'Download again' }}</button>
              </template>
              <button
                v-else
                type="button"
                class="btn btn-primary sh-tap"
                :disabled="!t.available || !t.is_published || lic.status !== 'active' || Boolean(job && job.state === 'working')"
                @click="download(lic, t)"
              >
                <UiIcon name="file-download" :size="16" class="mr-2" /> Download
              </button>
            </div>
          </div>
        </div>

        <details v-if="lic.tier === 'connected' && lic.status === 'active'" class="sh-details">
          <summary>Keep the copy up to date automatically</summary>
          <p>
            Your developer can run the sync script that comes in every download. It fetches changes you make here,
            checks every file, and can go back to the previous version.
          </p>
          <pre class="sh-code"><code>VIEWORA_SYNC_TOKEN=vosh_… node viewora-sync.mjs pull --out /var/www/tours</code></pre>
          <p class="sh-meta">
            Token in use: <span class="sh-mono">{{ lic.sync_token_prefix }}…</span>
            <template v-if="lic.sync_last_used_at"> · last used {{ shortDate(lic.sync_last_used_at) }}</template>.
            We gave you the full token once, when the license was issued. If it is lost, write to
            <a href="mailto:support@viewora.software">support@viewora.software</a> and we will issue a new one.
          </p>
        </details>
      </section>

      <section class="sh-panel sh-guide" aria-labelledby="sh-guide">
        <h2 id="sh-guide" class="sh-h2">What is in a download</h2>
        <div class="sh-two">
          <div>
            <h3 class="sh-h3">Yours to host</h3>
            <ul>
              <li>The tour: scenes, hotspots, floor plans and guided visits with their narration</li>
              <li>The viewer, fonts and decoders, so nothing loads from Viewora</li>
              <li>Your signed license and a settings file for where enquiries go</li>
              <li>A README for your developer, with hosting steps for common servers</li>
            </ul>
          </div>
          <div>
            <h3 class="sh-h3">Stays on Viewora</h3>
            <ul>
              <li>Editing, uploading and processing photos</li>
              <li>Visitor insights: your copy does not report visits to us</li>
              <li>Changes reach your copy only when you download again or run the sync script</li>
            </ul>
          </div>
        </div>
        <h3 class="sh-h3">Put it online</h3>
        <ol>
          <li>Unzip the download. Each tour is one folder.</li>
          <li>Upload the folder to your web server or storage bucket, on one of your licensed domains, over HTTPS.</li>
          <li>Link to it, or embed it with an iframe. The README has the exact code.</li>
        </ol>
      </section>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { definePageMeta, useRuntimeConfig, useSeoMeta } from '#imports'
import { useApiFetch } from '~/composables/useApiFetch'
import { packagePlan, type ExportPlan } from '~/shared/selfhost/packager'

definePageMeta({ layout: 'app', middleware: 'auth' })
useSeoMeta({ title: 'Self-hosting | Viewora' })

interface Tour { id: string; slug: string | null; title: string | null; is_published: boolean; available: boolean }
interface ExportRow { id: string; space_id: string; export_number: number; via: string; player_version: string; created_at: string }
interface License {
  id: string
  license_number: string
  customer_name: string
  tier: 'static' | 'connected'
  domains: string[]
  white_label: boolean
  updates_until: string
  leads_mode: 'client' | 'email' | 'off'
  leads_endpoint: string | null
  leads_email: string | null
  sync_token_prefix: string | null
  sync_last_used_at: string | null
  status: 'active' | 'revoked'
  revoked_at: string | null
  tours: Tour[]
  exports: ExportRow[]
}

const config = useRuntimeConfig()
const enabled = computed(() => Boolean((config.public as any).selfHost))
const marketingUrl = String(config.public.marketingUrl || 'https://viewora.software').replace(/\/+$/, '')
const { apiFetch } = useApiFetch()

const licenses = ref<License[]>([])
const pending = ref(true)
const loadError = ref('')

async function load() {
  if (!enabled.value) { pending.value = false; return }
  pending.value = true
  loadError.value = ''
  try {
    const res = await apiFetch<{ licenses: License[] }>('/self-host/licenses')
    licenses.value = res.licenses
  } catch (err: any) {
    loadError.value = err?.data?.statusMessage || 'Check your connection and try again.'
  } finally {
    pending.value = false
  }
}
onMounted(load)

const lastExport = (lic: License, tourId: string) => lic.exports.find(e => e.space_id === tourId) ?? null
const shortDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' }) : '')
const longDate = (d: string) => new Date(`${d}T00:00:00`).toLocaleDateString('en-KE', { day: 'numeric', month: 'long', year: 'numeric' })
const isPast = (d: string) => d < new Date().toISOString().slice(0, 10)
const leadsLine = (lic: License) => lic.leads_mode === 'client'
  ? `Your own system: ${lic.leads_endpoint}`
  : lic.leads_mode === 'email' ? `Email: ${lic.leads_email}` : 'Nowhere: the contact form is off'

// ── Download: plan from the API, files from the CDN, zip built here ────────────
const job = ref<{ key: string; state: 'working' | 'done' | 'failed'; percent: number; text: string } | null>(null)
let controller: AbortController | null = null

const mb = (n: number) => `${(n / 1024 / 1024).toFixed(1)} MB`

async function download(lic: License, tour: Tour) {
  controller?.abort()
  controller = new AbortController()
  const key = `${lic.id}:${tour.id}`
  job.value = { key, state: 'working', percent: 0, text: 'Preparing the download…' }
  try {
    const plan = await apiFetch<ExportPlan>(`/self-host/licenses/${lic.id}/plan/${tour.id}`, { method: 'POST' })
    const result = await packagePlan(plan, {
      signal: controller.signal,
      onProgress: (p) => {
        if (!job.value || job.value.key !== key) return
        job.value.percent = Math.round((p.done / p.total) * 100)
        job.value.text = p.phase === 'finishing'
          ? 'Putting the zip together…'
          : `Downloading ${p.done} of ${p.total} files · ${mb(p.bytes)}`
      },
    })
    const url = URL.createObjectURL(result.blob)
    const a = Object.assign(document.createElement('a'), { href: url, download: result.fileName })
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
    job.value = { key, state: 'done', percent: 100, text: `Saved ${result.fileName} (${mb(result.bytes)}, ${result.files} files)` }
    load()
  } catch (err: any) {
    if (err?.name === 'AbortError') { job.value = null; return }
    const why = err?.data?.statusMessage || err?.message || 'Something went wrong.'
    job.value = { key, state: 'failed', percent: 0, text: `Download failed: ${why} Nothing was saved.` }
  }
}

function cancel() {
  controller?.abort()
  job.value = null
}

onBeforeUnmount(() => controller?.abort())
</script>

<style scoped>
.sh { max-width: 1040px; display: flex; flex-direction: column; gap: 24px; padding-bottom: 48px; }
.sh-head { display: flex; flex-direction: column; gap: 8px; }
.sh-title { font-size: 28px; line-height: 1.15; font-weight: 800; letter-spacing: -0.02em; color: var(--text-main); margin: 0; }
.sh-lead { font-size: 15px; line-height: 1.55; color: var(--text-muted); max-width: 640px; margin: 0; }
.sh-h2 { font-size: 18px; font-weight: 700; color: var(--text-main); margin: 0; letter-spacing: -0.01em; }
.sh-h3 { font-size: 13px; font-weight: 700; color: var(--text-main); margin: 16px 0 6px; }
.sh-meta { font-size: 13px; color: var(--text-dim); line-height: 1.45; }
.sh-strong { font-weight: 600; color: var(--text-main); }
.sh-mono { font-family: var(--font-mono); font-variant-numeric: tabular-nums; }
.sh-break { overflow-wrap: anywhere; }
.sh-sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.sh-panel {
  border: 1px solid var(--border); border-radius: 16px; background: var(--surface);
  padding: 20px; color: var(--text-muted); font-size: 14px; line-height: 1.55;
}
.sh-empty { display: flex; flex-direction: column; gap: 10px; align-items: flex-start; }
.sh-empty p { margin: 0; max-width: 620px; }
.sh-loading { display: flex; align-items: center; gap: 10px; }
.sh-spinner { width: 16px; height: 16px; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--text-main); animation: sh-spin .8s linear infinite; }
@keyframes sh-spin { to { transform: rotate(360deg); } }
@media (prefers-reduced-motion: reduce) { .sh-spinner { animation-duration: 2.4s; } .sh-bar span { transition: none; } }
.sh-actions { display: flex; flex-wrap: wrap; gap: 10px; margin-top: 4px; }
.sh-tap { min-height: 48px; }
.sh-tap:focus-visible, .sh-details summary:focus-visible { outline: 2px solid var(--text-main); outline-offset: 2px; }
.btn:active:not(:disabled) { transform: translateY(1px); }
.btn:disabled { opacity: .45; cursor: not-allowed; }

.sh-license { border: 1px solid var(--border); border-radius: 16px; background: var(--surface); padding: 20px; display: flex; flex-direction: column; gap: 16px; }
.sh-license-head { display: flex; justify-content: space-between; gap: 12px; }
.sh-license-head .sh-meta { margin: 4px 0 0; }
.sh-status-off { color: var(--danger, #dc2626); font-weight: 600; }
.sh-note { margin: 0; font-size: 14px; color: var(--text-muted); }

.sh-facts { display: grid; grid-template-columns: 1fr; gap: 12px; margin: 0; }
.sh-facts dt { font-size: 12px; font-weight: 600; color: var(--text-dim); margin-bottom: 2px; }
.sh-facts dd { margin: 0; font-size: 14px; color: var(--text-main); line-height: 1.45; }
@media (min-width: 720px) { .sh-facts { grid-template-columns: repeat(2, minmax(0, 1fr)); } }

.sh-table { border-top: 1px solid var(--border); }
.sh-row { display: grid; grid-template-columns: 1fr; gap: 8px; padding: 14px 0; border-bottom: 1px solid var(--border); align-items: center; }
.sh-row-head { display: none; }
.sh-tour { display: flex; flex-direction: column; gap: 2px; font-size: 14px; }
.sh-cell-action { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.sh-cell-action .btn { width: 100%; }
@media (min-width: 720px) {
  .sh-row { grid-template-columns: minmax(0, 1.4fr) minmax(0, 1fr) 260px; gap: 16px; }
  .sh-row-head { display: grid; padding: 8px 0; font-size: 12px; font-weight: 600; color: var(--text-dim); }
  .sh-cell-action { justify-content: flex-end; }
  .sh-cell-action .btn { width: auto; }
}
.sh-progress { display: flex; flex-direction: column; gap: 6px; width: 100%; }
.sh-bar { height: 6px; border-radius: 3px; background: var(--surface-alt); overflow: hidden; }
.sh-bar span { display: block; height: 100%; background: var(--text-main); transition: width .15s linear; }

.sh-details { border-top: 1px solid var(--border); padding-top: 14px; font-size: 14px; color: var(--text-muted); }
.sh-details summary { cursor: pointer; font-weight: 600; color: var(--text-main); min-height: 32px; display: flex; align-items: center; }
.sh-details p { margin: 8px 0; line-height: 1.55; }
.sh-details a { color: var(--text-main); text-decoration: underline; }
.sh-code { margin: 8px 0; padding: 12px; border-radius: 10px; background: var(--surface-alt); overflow-x: auto; font-size: 12.5px; font-family: var(--font-mono); color: var(--text-main); }

.sh-guide ul, .sh-guide ol { margin: 0; padding-left: 20px; display: flex; flex-direction: column; gap: 4px; }
.sh-guide ul { list-style: disc; }
.sh-guide ol { list-style: decimal; }
.sh-done { color: var(--text-main); }
.sh-failed { color: var(--danger, #dc2626); }
.sh-two { display: grid; grid-template-columns: 1fr; gap: 4px 24px; }
@media (min-width: 720px) { .sh-two { grid-template-columns: 1fr 1fr; } }
</style>
