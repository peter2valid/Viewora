<template>
  <div class="h-full">

    <!-- Header -->
    <header class="mb-8">
      <h1 class="text-2xl font-bold tracking-tight text-main">Billing & Plans</h1>
      <p class="text-sm text-dim mt-1">Manage your subscription and upgrade your agency's capabilities.</p>
    </header>

    <!-- Loading skeleton -->
    <div v-if="pending" class="space-y-6 animate-pulse">
      <div class="h-44 bg-surface-alt rounded-2xl"></div>
      <div class="h-32 bg-surface-alt rounded-2xl"></div>
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div v-for="i in 4" :key="i" class="h-56 bg-surface-alt rounded-2xl"></div>
      </div>
    </div>

    <!-- The plan didn't load: say so. Never show "Free" in its place. -->
    <div v-else-if="loadError" role="alert" class="rounded-2xl border border-border bg-surface p-6 text-left">
      <h2 class="text-lg font-bold text-main">We couldn't load your plan</h2>
      <p class="mt-1 text-sm text-dim">
        Your plan and your tours are safe. This page couldn't reach our servers just now.
        Try again in a moment. If it keeps happening, contact support.
      </p>
      <button
        type="button"
        class="mt-4 min-h-[44px] rounded-lg bg-main px-5 text-sm font-bold text-bg hover:opacity-90 active:opacity-80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
        @click="fetchBillingData()"
      >Try again</button>
    </div>

    <div v-else class="space-y-6">

      <!-- ① CURRENT PLAN ──────────────────────────────────────────────────── -->
      <section class="bg-card rounded-2xl border border-border dark:border-transparent p-6 md:p-8">
        <div class="flex flex-col md:flex-row md:items-start justify-between gap-6 overflow-hidden">

          <!-- Plan identity -->
          <div class="flex-1">
            <div class="flex items-center gap-2 mb-3">
              <span class="text-[10px] font-bold uppercase tracking-widest text-dim">Current Plan</span>
              <span class="px-2 py-0.5 rounded-full border border-border text-[10px] font-bold uppercase tracking-wider" :class="statusBadgeClass">{{ statusLabel }}</span>
            </div>
            <h2 class="text-3xl font-bold tracking-tight text-main tracking-tight">{{ plan?.name }}</h2>
            <p class="text-sm text-dim mt-1">{{ plan?.description || 'Basic access' }}</p>
            <p v-if="subscription?.current_period_end" class="text-xs text-dim mt-2 font-medium">
              Renews {{ formatDate(subscription.current_period_end) }}
            </p>
          </div>

          <!-- Usage stats -->
          <div class="flex items-start gap-8 md:gap-10 flex-shrink-0">
            <div class="text-center">
              <div class="text-2xl font-bold tabular-nums text-main leading-none">{{ usage?.active_spaces_count || 0 }}</div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-dim mt-2">Tours</div>
            </div>
            <div class="text-center">
              <div class="text-2xl font-bold tabular-nums text-main leading-none">{{ formatBytes(usage?.storage_used_bytes || 0) }}</div>
              <div class="text-[10px] font-bold uppercase tracking-wider text-dim mt-2">Storage</div>
            </div>
          </div>
        </div>

        <!-- Usage progress bars -->
        <div class="mt-8 grid grid-cols-2 gap-4">
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[10px] font-bold uppercase tracking-tight text-dim">Active Tours Capacity</span>
              <span class="text-xs font-bold tabular-nums" :class="spaceUsagePct >= 80 ? 'text-amber-500' : 'text-main'">{{ spaceUsagePct }}%</span>
            </div>
            <div class="h-1.5 bg-surface-alt rounded-full overflow-hidden">
              <div class="h-full rounded-full transition-all duration-1000" :class="spaceUsagePct >= 80 ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-main'" :style="{ width: spaceUsagePct + '%' }"></div>
            </div>
          </div>
          <div>
            <div class="flex items-center justify-between mb-1.5">
              <span class="text-[10px] font-bold uppercase tracking-tight text-dim">Cloud Storage</span>
              <span class="text-xs font-bold tabular-nums" :class="storageUsagePct >= 80 ? 'text-amber-500' : 'text-main'">{{ storageUsagePct }}%</span>
            </div>
            <div class="h-1.5 bg-surface-alt rounded-full overflow-hidden">
              <div class="h-full rounded-full transition-all duration-1000" :class="storageUsagePct >= 80 ? 'bg-amber-500 shadow-[0_0_10px_rgba(245,158,11,0.5)]' : 'bg-main'" :style="{ width: storageUsagePct + '%' }"></div>
            </div>
          </div>
        </div>
      </section>

      <!-- ② UPGRADE TRIGGER ──────────────────────────────────────────────── -->
      <div v-if="isNearLimit && recommendedPlan" class="flex flex-wrap items-start gap-4 p-6 bg-amber-500/5 rounded-2xl border border-amber-500/20 shadow-xl animate-in fade-in slide-in-from-bottom-5">
        <div class="w-10 h-10 rounded-xl bg-amber-500/10 flex items-center justify-center flex-shrink-0 border border-amber-500/20 text-amber-500">
          <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
        </div>
        <div class="flex-1">
          <p class="text-sm font-black text-amber-500 uppercase tracking-widest">Quota Threshold Notice</p>
          <p class="text-xs text-amber-700/80 dark:text-amber-200/60 mt-1 font-bold leading-relaxed">{{ limitMessage }}</p>
        </div>
        <button @click="scrollToPlans" class="btn btn-secondary !px-5 !py-2.5 !rounded-xl !text-amber-500 !border-amber-500/20 hover:!bg-amber-500 hover:!text-bg text-xs">Upgrade Fleet</button>
      </div>



      <!-- ④ MONTHLY / YEARLY TOGGLE + ALL PLANS ───────────────────────────── -->
      <section ref="plansSection">
        <div class="flex flex-wrap items-center justify-between gap-4 mb-5">
          <h3 class="text-base font-semibold text-main">All plans</h3>
          <!-- Toggle -->
          <div class="flex items-center gap-3 p-1 bg-surface-alt rounded-xl">
            <button
              @click="billingCycle = 'monthly'"
              class="px-5 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all duration-300"
              :class="billingCycle === 'monthly' ? 'bg-main text-bg shadow-xl scale-[1.02]' : 'text-dim hover:text-main hover:bg-white/5'"
            >Monthly</button>
            <button
              @click="billingCycle = 'yearly'"
              class="px-5 py-2 text-xs font-black uppercase tracking-widest rounded-xl transition-all duration-300 flex items-center gap-2"
              :class="billingCycle === 'yearly' ? 'bg-main text-bg shadow-xl scale-[1.02]' : 'text-dim hover:text-main hover:bg-white/5'"
            >
              Yearly
              <span class="px-2 py-0.5 bg-emerald-500/20 text-emerald-400 text-[10px] font-extrabold rounded-md border border-emerald-500/30">Save 20%</span>
            </button>
          </div>
        </div>

        <!-- Plans grid -->
        <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 mt-4">
          <div
            v-for="p in availablePlans"
            :key="p.id"
            class="relative p-6 flex flex-col transition-all duration-300 rounded-2xl border"
            :class="[
              p.id === plan?.id
                ? 'bg-main/[0.04] dark:bg-main/[0.06] border-2 border-main shadow-xl'
                : 'bg-card border-border dark:border-transparent'
            ]"
          >
            <!-- Badges -->
            <div class="absolute -top-4 left-4 flex gap-1.5 z-10">
              <span v-if="p.id === plan?.id" class="px-2.5 py-1 bg-main text-bg text-[10px] font-bold rounded-lg shadow-lg border border-border">Current Plan</span>
              <span v-if="p.id === recommendedPlan?.id && p.id !== plan?.id" class="px-2.5 py-1 bg-emerald-600 text-white text-[10px] font-bold rounded-lg shadow-lg border border-emerald-500">Recommended</span>
              <span v-if="p.is_popular" class="px-2.5 py-1 bg-surface-alt text-main text-[10px] font-bold rounded-lg shadow-lg border border-border">Most Popular</span>
            </div>

            <div class="mb-4 mt-2">
              <span class="text-[10px] font-bold text-dim uppercase tracking-wider block mb-0.5 line-clamp-1">{{ p.description || '' }}</span>
              <h4 class="text-base font-bold text-main">{{ p.name }}</h4>
              <div class="mt-2 flex items-baseline gap-1">
                <template v-if="p.is_custom_pricing">
                  <span class="text-xl font-bold text-main">Custom</span>
                </template>
                <template v-else-if="p.price_monthly_kes === 0">
                  <span class="text-xl font-bold text-main">Free</span>
                </template>
                <template v-else-if="billingCycle === 'yearly'">
                  <span class="text-xl font-bold text-main">KES {{ formatPricePM(p.price_yearly_kes) }}</span>
                  <span class="text-xs text-dim">/mo</span>
                </template>
                <template v-else>
                  <span class="text-xl font-bold text-main">KES {{ p.price_monthly_kes.toLocaleString() }}</span>
                  <span class="text-xs text-dim">/mo</span>
                </template>
              </div>
              <div v-if="!p.is_custom_pricing && billingCycle === 'yearly' && p.price_monthly_kes > 0" class="text-[11px] text-dim mt-0.5">
                KES {{ p.price_yearly_kes.toLocaleString() }} billed annually
              </div>
              <div v-if="currencyLines[p.id]" class="text-[11px] text-dim mt-0.5">
                {{ currencyLines[p.id] }}
              </div>
            </div>

            <ul class="space-y-2 mb-6 flex-1 text-[12px]">
              <li class="flex items-center gap-2 text-dim">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                <span class="font-bold text-main">{{ p.max_active_spaces ?? 'Custom' }}</span> tours
              </li>
              <li class="flex items-center gap-2 text-dim">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                <span class="font-bold text-main">{{ formatBytes(p.max_storage_bytes) }}</span> storage
              </li>
              <li v-if="p.lead_capture_enabled" class="flex items-center gap-2 text-dim">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                Leads
              </li>
              <li v-if="p.branding_customization_enabled" class="flex items-center gap-2 text-dim">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                Branding
              </li>
              <li v-if="p.shoot_allowance > 0" class="flex items-center gap-2 text-dim">
                <svg class="w-3.5 h-3.5 text-emerald-400 flex-shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="4"><polyline points="20 6 9 17 4 12"/></svg>
                <span class="font-bold text-main">{{ p.shoot_allowance }}</span> shoots
              </li>
            </ul>

            <!-- CTA -->
            <a
              v-if="p.is_custom_pricing && p.id !== plan?.id"
              :href="contactSalesUrl"
              target="_blank"
              rel="noopener"
              class="btn btn-secondary w-full !py-4 text-center"
            >Contact Sales</a>
            <button
              v-else-if="p.price_monthly_kes > 0 && p.id !== plan?.id"
              @click="subscribeTo(p.id)"
              :disabled="subscribing === p.id"
              class="btn btn-primary w-full !py-4"
            >
              <div v-if="subscribing === p.id" class="w-3.5 h-3.5 border-2 border-current/30 border-t-current rounded-full animate-spin mr-2 inline-block align-middle"></div>
              <span>{{ subscribing === p.id ? 'Redirecting...' : 'Get ' + p.name }}</span>
            </button>
            <div v-else-if="p.id === plan?.id" class="w-full py-2.5 text-center text-xs font-bold text-main bg-main/10 rounded-lg">
              Active Plan
            </div>
          </div>
        </div>
      </section>

      <!-- ⑤ BILLING CLARITY ───────────────────────────────────────────────── -->
      <section class="p-5 bg-surface-alt rounded-2xl">
        <div class="grid grid-cols-1 md:grid-cols-3 gap-5 text-xs">
          <div>
            <p class="font-semibold text-muted mb-1">Prorated billing</p>
            <p class="text-dim leading-relaxed">When you upgrade mid-cycle, you're only charged for the remaining days in your current period.</p>
          </div>
          <div>
            <p class="font-semibold text-muted mb-1">Cancel anytime</p>
            <p class="text-dim leading-relaxed">Your plan stays active until the end of the billing period. No surprise charges or hidden fees.</p>
          </div>
          <div>
            <p class="font-semibold text-muted mb-1">Downgrade rules</p>
            <p class="text-dim leading-relaxed">Downgrades take effect at renewal. All existing spaces remain accessible until you exceed plan limits.</p>
          </div>
        </div>
      </section>

    </div>


  </div>
</template>

<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { definePageMeta, useSeoMeta, useSupabaseUser, useRuntimeConfig } from '#imports'
import { usePlanStore } from '~/stores/plan'
import { useApiFetch } from '~/composables/useApiFetch'
import { useCurrencyDisplay } from '~/composables/useCurrencyDisplay'
import { toast } from 'vue-sonner'
import { unwrapApiData, toArrayPayload } from '~/shared/utils/api'

definePageMeta({ layout: 'app', middleware: 'auth' })
useSeoMeta({ title: 'Billing | Viewora' })

const { apiFetch } = useApiFetch()
const analytics = useAnalytics()
const runtimeConfig = useRuntimeConfig()
const { currency, formatPrice } = useCurrencyDisplay()

// Enterprise ("is_custom_pricing") plans route to the marketing site's
// contact page instead of Paystack checkout — the backend now rejects
// initialize-paystack for these plans.
const contactSalesUrl = computed(() => `${runtimeConfig.public.marketingUrl || 'https://viewora.software'}/contact`)

// ── State ──────────────────────────────────────────────────────────────────
const pending = ref(true)
const subscribing = ref<string | null>(null)
const billingCycle = ref<'monthly' | 'yearly'>('monthly')
const plan = ref<any>(null)
/** The status call failed: the page shows an error, not a made-up Free plan. */
const loadError = ref(false)
const subscription = ref<any>(null)
const usage = ref<any>(null)
const availablePlans = ref<any[]>([])
const plansSection = ref<HTMLElement | null>(null)


// ── Toast ──────────────────────────────────────────────────────────────────
const showToast = (message: string, type: 'success' | 'error' = 'success') => {
  if (type === 'error') {
    toast.error(message)
  } else {
    toast.success(message)
  }
}

// ── Computed ───────────────────────────────────────────────────────────────
const currentPlanIndex = computed(() =>
  availablePlans.value.findIndex(p => p.id === plan.value?.id)
)
const recommendedPlan = computed(() => {
  const idx = currentPlanIndex.value
  if (idx === -1 || idx >= availablePlans.value.length - 1) return null
  return availablePlans.value[idx + 1]
})

const spaceUsagePct = computed(() =>
  Math.min(Math.round(((usage.value?.active_spaces_count || 0) / (plan.value?.max_active_spaces || 1)) * 100), 100)
)
const storageUsagePct = computed(() =>
  Math.min(Math.round(((usage.value?.storage_used_bytes || 0) / (plan.value?.max_storage_bytes || 1)) * 100), 100)
)
const isNearLimit = computed(() => spaceUsagePct.value >= 70 || storageUsagePct.value >= 70)
const limitMessage = computed(() =>
  spaceUsagePct.value >= storageUsagePct.value
    ? `You've used ${spaceUsagePct.value}% of your spaces allocation. Upgrade to add more tours.`
    : `You've used ${storageUsagePct.value}% of your storage. Upgrade for more capacity.`
)

const statusBadgeClass = computed(() => {
  const s = subscription.value?.status
  if (s === 'active' || s === 'trialing') return 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20'
  if (s === 'past_due') return 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20'
  return 'bg-zinc-200/80 dark:bg-zinc-700/50 text-zinc-500 dark:text-zinc-400 border-zinc-300 dark:border-zinc-600'
})
const statusLabel = computed(() => {
  const s = subscription.value?.status
  if (!s) return 'Free'
  const labels: Record<string, string> = { active: 'Active', trialing: 'Trial', past_due: 'Past Due', canceled: 'Canceled', unpaid: 'Unpaid' }
  return labels[s] ?? s.charAt(0).toUpperCase() + s.slice(1)
})

const spaceDiff = computed(() =>
  (recommendedPlan.value?.max_active_spaces || 0) - (plan.value?.max_active_spaces || 0)
)
const storageDiffGB = computed(() =>
  Math.round(((recommendedPlan.value?.max_storage_bytes || 0) - (plan.value?.max_storage_bytes || 0)) / (1024 ** 3))
)
const shootsDiff = computed(() =>
  (recommendedPlan.value?.shoot_allowance || 0) - (plan.value?.shoot_allowance || 0)
)
const yearlySavingsPct = computed(() => {
  const p = recommendedPlan.value
  if (!p?.price_monthly_kes || !p?.price_yearly_kes) return 0
  return Math.round((1 - p.price_yearly_kes / (p.price_monthly_kes * 12)) * 100)
})

function formatPricePM(yearlyTotal: number) {
  return Math.round(yearlyTotal / 12).toLocaleString()
}

// ── Data ───────────────────────────────────────────────────────────────────
onMounted(async () => {
  await fetchBillingData()
})

async function fetchBillingData() {
  pending.value = true
  loadError.value = false
  try {
    const [statusRaw, plansRaw] = await Promise.all([
      apiFetch<any>('/billing/status'),
      apiFetch<any[]>('/billing/plans'),
    ])
    const statusData = unwrapApiData<any>(statusRaw)
    const plansData = toArrayPayload<any>(plansRaw)
    plan.value = statusData.plan
    subscription.value = statusData.subscription
    usage.value = statusData.usage
    // Sort by sort_order (as the API already returns them) rather than price —
    // Enterprise has a null price_monthly_kes (custom pricing) which would
    // otherwise sort incorrectly against price-based comparison.
    availablePlans.value = plansData
      .slice()
      .sort((a, b) => (a.sort_order ?? a.price_monthly_kes ?? 0) - (b.sort_order ?? b.price_monthly_kes ?? 0))
    refreshCurrencyLines()
  } catch {
    loadError.value = true
  } finally {
    pending.value = false
  }
}

// ── Currency display (KES → visitor local currency, display-only) ──────────
const currencyLines = ref<Record<string, string | null>>({})

function monthlyKesFor(p: any): number {
  if (!p || p.is_custom_pricing || !p.price_monthly_kes) return 0
  if (billingCycle.value === 'yearly' && p.price_yearly_kes) return Math.round(p.price_yearly_kes / 12)
  return p.price_monthly_kes
}

async function refreshCurrencyLines() {
  if (!currency || !availablePlans.value.length) return
  const entries = await Promise.all(
    availablePlans.value.map(async (p) => {
      const kes = monthlyKesFor(p)
      if (!kes) return [p.id, null] as const
      const line = await formatPrice(kes, { suffix: '/mo' })
      return [p.id, line] as const
    })
  )
  currencyLines.value = Object.fromEntries(entries)
}

watch(billingCycle, refreshCurrencyLines)

async function subscribeTo(planId: string) {
  subscribing.value = planId
  const targetPlan = availablePlans.value.find(p => p.id === planId)
  analytics.track('upgrade_clicked', {
    current_plan: plan.value?.name,
    target_plan: targetPlan?.name,
    billing_cycle: billingCycle.value,
  })
  try {
    const raw = await apiFetch<any>('/billing/initialize-paystack', {
      method: 'POST',
      body: { planId, billingCycle: billingCycle.value },
    })
    const data = unwrapApiData<any>(raw)
    if (data.authorization_url) {
      window.location.href = data.authorization_url
      return
    }
    showToast('Missing payment authorization URL from billing service.', 'error')
  } catch (e: any) {
    showToast(e.data?.statusMessage || 'Failed to initialize payment', 'error')
  } finally {
    subscribing.value = null
  }
}

function scrollToPlans() {
  plansSection.value?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}

function formatDate(d: string) {
  if (!d) return '-'
  return new Date(d).toLocaleDateString('en-KE', { day: 'numeric', month: 'short', year: 'numeric' })
}

function formatBytes(bytes: number) {
  if (!bytes || bytes === 0) return '0 B'
  const k = 1024
  const sizes = ['B', 'KB', 'MB', 'GB', 'TB']
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i]
}
</script>
