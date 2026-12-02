/**
 * stores/plan.ts
 *
 * Single source of truth for the authenticated user's subscription, plan limits,
 * and feature entitlements. Populated on login via fetchSubscriptionStatus().
 *
 * Usage:
 *   const planStore = usePlanStore()
 *   planStore.plan                         // plan details + limits
 *   planStore.subscription                 // active subscription row
 *   planStore.usage                        // active_properties_count, storage_used_bytes
 *   planStore.isGracePeriod                // true when in 7-day grace window
 *   planStore.can('lead_capture_enabled')  // boolean entitlement check
 */
import { defineStore } from 'pinia'
import { ref, computed } from 'vue'

export interface Plan {
  id: string
  name: string
  slug?: string
  description?: string
  cta_label?: string
  price_monthly_kes: number
  price_yearly_kes: number
  max_active_spaces: number
  max_storage_bytes: number
  max_scenes_per_tour?: number | null
  shoot_allowance?: number
  qr_download_enabled: boolean
  qr_svg_enabled: boolean
  embeds_enabled: boolean
  advanced_embeds_enabled: boolean
  lead_capture_enabled: boolean
  advanced_analytics_enabled: boolean
  branding_customization_enabled: boolean
  max_team_members: number
  sort_order?: number
  is_active?: boolean
  is_popular?: boolean
  is_legacy?: boolean
  is_custom_pricing?: boolean
  paystack_plan_code?: string | null
  features?: Record<string, boolean> | string[] | undefined
}

export interface Subscription {
  id: string
  user_id: string
  plan_id: string
  status: 'active' | 'trialing' | 'past_due' | 'grace_period' | 'expired' | 'canceled' | 'unpaid' | 'pending_payment'
  billing_cycle: string
  current_period_start: string | null
  current_period_end: string | null
  grace_period_ends_at: string | null
}

export interface UsageCounters {
  active_spaces_count: number
  storage_used_bytes: number
}

export const usePlanStore = defineStore('plan', () => {
  // ── State ──────────────────────────────────────────────────────────────────
  const plan = ref<Plan | null>(null)
  const subscription = ref<Subscription | null>(null)
  const usage = ref<UsageCounters>({ active_spaces_count: 0, storage_used_bytes: 0 })
  const pending = ref(false)
  const error = ref<string | null>(null)

  // ... (computed and can helper) ...
  const isActive = computed(() => {
    const s = subscription.value?.status
    return s === 'active' || s === 'trialing'
  })

  const isGracePeriod = computed(() => {
    const g = subscription.value?.grace_period_ends_at
    if (!g) return false
    return new Date(g) > new Date()
  })

  const entitlements = computed(() => plan.value)

  function can(feature: keyof Plan): boolean {
    return Boolean(plan.value?.[feature])
  }

  function unwrapApiData<T = any>(value: any): T {
    if (value && typeof value === 'object' && 'data' in value && value.data !== undefined) {
      return value.data as T
    }
    if (value && typeof value === 'object' && 'result' in value && value.result !== undefined) {
      return value.result as T
    }
    return value as T
  }

  // ── Actions ───────────────────────────────────────────────────────────────
  /**
   * Loads the plan. A failed load is never shown as the Free plan (that told
   * paying customers they'd been downgraded): it retries a brief outage
   * (503, network), then keeps the last plan it had, or none, and sets
   * `error` so the page can say the plan didn't load.
   */
  async function fetchSubscriptionStatus() {
    pending.value = true
    error.value = null
    const { apiFetch } = useApiFetch()
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          const raw = await apiFetch<any>('/billing/status')
          const data = unwrapApiData<{
            plan: Plan
            subscription: Subscription | null
            usage: UsageCounters
          }>(raw)
          plan.value = data.plan
          subscription.value = data.subscription
          usage.value = data.usage ?? { active_spaces_count: 0, storage_used_bytes: 0 }
          return
        } catch (e: any) {
          if (attempt < RETRY_DELAYS_MS.length && isTemporary(e)) {
            await new Promise(r => setTimeout(r, RETRY_DELAYS_MS[attempt]))
            continue
          }
          error.value = e?.data?.message ?? e?.data?.statusMessage ?? e?.message ?? 'Could not load your plan'
          return
        }
      }
    } finally {
      pending.value = false
    }
  }

  function $reset() {
    plan.value = null
    subscription.value = null
    usage.value = { active_spaces_count: 0, storage_used_bytes: 0 }
    pending.value = false
    error.value = null
  }

  return {
    plan,
    subscription,
    usage,
    pending,
    error,
    isActive,
    isGracePeriod,
    entitlements,
    can,
    fetchSubscriptionStatus,
    $reset,
  }
})

/** Waits before retrying a plan load that hit a brief outage. */
const RETRY_DELAYS_MS = [1000, 3000]

/** A brief outage worth retrying: the API said "try again" (503), or no answer at all. */
function isTemporary(e: any): boolean {
  const status = e?.response?.status ?? e?.status ?? e?.statusCode
  return !status || status === 502 || status === 503 || status === 504
}
