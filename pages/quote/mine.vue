<template>
  <div class="qm">
    <header class="qm__head">
      <h1 class="q-h1">{{ t('mine.title') }}</h1>
      <p class="q-body">{{ t('mine.intro') }}</p>
    </header>

    <div v-if="state === 'loading'" class="qm__list" aria-busy="true">
      <div v-for="n in 2" :key="n" class="qm__item"><span class="qm__skeleton" /><span class="qm__skeleton qm__skeleton--short" /></div>
      <p class="q-small">{{ t('mine.loading') }}</p>
    </div>

    <!-- Not signed in, or a guest session from WhatsApp -->
    <section v-else-if="state === 'signin'" class="qm__card" aria-labelledby="qm-signin">
      <h2 id="qm-signin" class="q-h2">{{ t('mine.signInTitle') }}</h2>
      <p class="q-body">{{ t('mine.signInBody') }}</p>
      <QuoteButton class="qm__solo" icon="user" href="/login?next=%2Fquote%2Fmine">{{ t('deliver.signIn') }}</QuoteButton>
    </section>

    <section v-else-if="state === 'problem'" class="qm__card qm__card--bad" role="alert">
      <h2 class="q-h2">{{ t('mine.problemTitle') }}</h2>
      <p class="q-body">{{ t('deliver.loadFailed') }}</p>
      <QuoteButton class="qm__solo" variant="secondary" icon="refresh" @click="load">{{ t('actions.retry') }}</QuoteButton>
    </section>

    <section v-else-if="!quotes.length" class="qm__card">
      <h2 class="q-h2">{{ t('mine.emptyTitle') }}</h2>
      <p class="q-body">{{ t('mine.emptyBody') }}</p>
      <QuoteButton class="qm__solo" icon="arrow-right" href="/quote?from=app">{{ t('mine.start') }}</QuoteButton>
    </section>

    <template v-else>
      <ul class="qm__list" :aria-label="t('mine.title')">
        <li v-for="q in quotes" :key="q.id" class="qm__item">
          <div class="qm__top">
            <h2 class="qm__name">{{ nameOf(q) }}</h2>
            <span class="qm__status" :class="`qm__status--${q.status}`">{{ t(`mine.status.${q.status}`) }}</span>
          </div>
          <ol v-if="q.items.length > 1" class="qm__props">
            <li v-for="p in q.items" :key="p.item">{{ p.title }}</li>
          </ol>
          <p class="qm__total q-num">
            <template v-if="q.total !== null">{{ money(q.total, q.currency) }}<template v-if="q.totalHigh && q.totalHigh !== q.total"> – {{ money(q.totalHigh, q.currency) }}</template></template>
          </p>
          <p class="q-small">{{ dateLine(q) }}</p>
          <p v-if="errors[q.id]" class="qm__error" role="alert">{{ errors[q.id] }}</p>
          <QuoteButton
            v-if="q.status !== 'expired'" class="qm__open" variant="secondary" icon="arrow-right"
            :loading="opening === q.id" :disabled="!!opening" :aria-label="t('mine.openLabel', { name: nameOf(q) })" @click="open(q)"
          >{{ t('mine.open') }}</QuoteButton>
          <QuoteButton v-else class="qm__open" variant="quiet" icon="brand-whatsapp" :href="waFor(q)">{{ t('mine.askNew') }}</QuoteButton>
        </li>
      </ul>
      <p><NuxtLink to="/quote?from=app" class="qm__link">{{ t('mine.another') }}</NuxtLink></p>
    </template>
  </div>
</template>

<script setup lang="ts">
// Every price we gave this account: /quote/mine. Opening one asks the API
// for a fresh link (the one in WhatsApp may have expired), then goes to it.
definePageMeta({ layout: 'quote' })
useSeoMeta({ title: 'My quotes | Viewora', robots: 'noindex, nofollow' })

const runtime = useRuntimeConfig().public
if (!runtime.quoteEngine) throw createError({ statusCode: 404, statusMessage: 'Not found' })

interface MyQuote {
  id: string; version: number; status: 'sent' | 'viewed' | 'accepted' | 'expired'; currency: 'KES' | 'USD'
  total: number | null; totalHigh: number | null; validUntil: string | null; sentAt: string | null; startedAt: string
  industry: string | null; items: Array<{ item: number; title: string }>
}

const { t, dateLocale } = useQuoteStrings()
const { apiFetch } = useApiFetch()
const analytics = useAnalytics()
const track = (event: string, props: Record<string, unknown> = {}) => analytics.track(event, props)
const supabase = useSupabaseClient()
let accessToken = ''
const authed = () => ({ headers: { Authorization: `Bearer ${accessToken}` } })

const state = ref<'loading' | 'signin' | 'problem' | 'ready'>('loading')
const quotes = ref<MyQuote[]>([])
const opening = ref('')
const errors = reactive<Record<string, string>>({})

const money = (n: number, c: 'KES' | 'USD') => formatMoney(n, c)
const longDate = (iso: string) => new Date(iso.length === 10 ? `${iso}T12:00:00+03:00` : iso)
  .toLocaleDateString(dateLocale(), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Nairobi' })
// One property: its industry. Several: how many.
const nameOf = (q: MyQuote) => q.items.length > 1
  ? t('mine.several', { count: q.items.length })
  : q.industry ? t(`industries.${q.industry}`) : t('mine.aQuote')
const dateLine = (q: MyQuote) => {
  if (q.status === 'expired') return t('mine.expired', { date: q.validUntil ? longDate(q.validUntil) : '' })
  if (q.status === 'accepted') return t('mine.accepted')
  return q.validUntil ? t('mine.validUntil', { date: longDate(q.validUntil) }) : t('mine.sent', { date: longDate(q.sentAt ?? q.startedAt) })
}
const waFor = (q: MyQuote) => `https://wa.me/${runtime.quoteWhatsapp}?text=${encodeURIComponent(t('mine.askNewText', { name: nameOf(q) }))}`

const statusOf = (e: any) => e?.statusCode ?? e?.response?.status

async function load() {
  state.value = 'loading'
  const { data: { session } } = await supabase.auth.getSession()
  if (!session?.access_token || session.user?.is_anonymous) { state.value = 'signin'; return }
  accessToken = session.access_token
  try {
    quotes.value = (await apiFetch<{ quotes: MyQuote[] }>('/quote/account/quotes', authed())).quotes
    state.value = 'ready'
    track('quote_mine_viewed', { count: quotes.value.length })
  } catch (e) {
    const s = statusOf(e)
    state.value = s === 401 || s === 403 ? 'signin' : 'problem'
  }
}

async function open(q: MyQuote) {
  opening.value = q.id
  delete errors[q.id]
  try {
    const { token } = await apiFetch<{ token: string }>(`/quote/account/quotes/${q.id}/open`, { method: 'POST', ...authed() })
    track('quote_mine_opened', { status: q.status, properties: Math.max(1, q.items.length) })
    await navigateTo(`/quote/view/${token}`)
  } catch (e: any) {
    const s = statusOf(e)
    if (s === 401) { state.value = 'signin'; return }
    // The server's words for "expired" or "not openable"; ours when it was not reached
    errors[q.id] = s && s < 500 ? (e?.data?.statusMessage ?? t('mine.openFailed')) : t('mine.openFailed')
  } finally {
    opening.value = ''
  }
}

onMounted(load)
</script>

<style scoped>
.qm { max-width: 640px; margin: 0 auto; display: grid; grid-template-columns: minmax(0, 1fr); gap: 20px; }
.qm__head { display: grid; gap: 6px; }
.qm__card { display: grid; gap: 12px; padding: 18px; background: var(--q-surface); border: 1px solid var(--q-border); border-radius: var(--q-radius); }
.qm__card--bad { border-color: var(--q-bad); background: var(--q-bad-bg); }
.qm__solo { justify-self: start; }
.qm__list { display: grid; gap: 12px; }
.qm__item { display: grid; gap: 8px; padding: 16px 18px; background: var(--q-surface); border: 1px solid var(--q-border); border-radius: var(--q-radius); }
.qm__top { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; }
.qm__name { font-size: var(--q-text-md); font-weight: 700; }
.qm__status { flex: none; font-size: var(--q-text-sm); font-weight: 600; color: var(--q-ink-2); }
.qm__status--accepted { color: var(--q-good); }
.qm__status--expired { color: var(--q-bad); }
.qm__props { display: grid; gap: 2px; padding-left: 20px; list-style: decimal; font-size: var(--q-text-sm); color: var(--q-ink-2); }
.qm__total { font: 700 var(--q-text-lg)/1.2 var(--q-font); }
.qm__open { justify-self: start; }
.qm__error { color: var(--q-bad); font-size: var(--q-text-sm); }
.qm__link { color: var(--q-ink); text-decoration: underline; text-underline-offset: 3px; min-height: 48px; display: inline-flex; align-items: center; }
.qm__skeleton { display: block; height: 14px; border-radius: 4px; background: var(--q-sunken); }
.qm__skeleton--short { width: 60%; }
@media (max-width: 599px) { .qm__solo, .qm__open { justify-self: stretch; } }
</style>
