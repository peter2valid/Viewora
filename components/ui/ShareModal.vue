<template>
  <ShareSheet
    :open="!!space"
    :url="shareUrl"
    :title="space?.title || ''"
    :subtitle="space?.location_text || ''"
    :image="space?.cover_image_url || ''"
    :message="shareMessage"
    :email-subject="space?.title || 'Virtual tour'"
    :show-embed="!visitor"
    :embed-locked="!canEmbed"
    :embed-code="shareEmbedCode"
    :embed-preview-url="embedUrl"
    :file-name="qrFileName"
    @upgrade="$emit('close')"
    @close="$emit('close')"
  >
    <!-- A car: two links. The listing (spin, price, details) or just the spin to turn. -->
    <div v-if="isCar && !visitor && CAR_LISTING_PAGE" class="share-pick" role="radiogroup" aria-label="What to share">
      <button
        v-for="o in carLinkOptions"
        :key="o.id"
        type="button"
        role="radio"
        class="share-pick__btn"
        :class="{ 'is-on': carLink === o.id }"
        :aria-checked="carLink === o.id"
        @click="carLink = o.id"
      >
        <span class="share-pick__title">{{ o.title }}</span>
        <span class="share-pick__sub">{{ o.sub }}</span>
      </button>
    </div>
  </ShareSheet>
</template>

<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import type { Space } from '~/composables/useSpaces'
import { resolvePublicTourUrl, resolveSpinUrl } from '~/utils/publicTourUrl'
import { usePlanStore } from '~/stores/plan'
import { buildEmbedCode } from '~/shared/utils/embedCode'
import ShareSheet from '~/components/ui/ShareSheet.vue'

const planStore = usePlanStore()
const runtimeConfig = useRuntimeConfig()
const canEmbed = computed(() => planStore.can('embeds_enabled'))

const props = withDefaults(defineProps<{
  space: Space | null
  /** Which editor tab this share/publish action originated from (kept for
   * analytics/compat — the link is always app.viewora.software/p/<slug>). */
  context?: 'tour' | 'details'
  /** A buyer sharing what they are looking at: just the link and QR code, no embed or plan upsell. */
  visitor?: boolean
  /** The link to share, when it is not the listing's own (e.g. the car's spin-only page). */
  url?: string
}>(), {
  context: 'details',
  visitor: false,
  url: '',
})
defineEmits<{ close: [] }>()

const publicUrl = computed(() => (props.space ? resolvePublicTourUrl(props.space, props.context) : ''))

const isCar = computed(() => (props.space as any)?.space_type === 'automotive')
// The car details page is switched off for now (it forwards to the spin), so a car shares its spin.
const CAR_LISTING_PAGE = false
const carLink = ref<'listing' | 'spin'>(CAR_LISTING_PAGE ? 'listing' : 'spin')
const carLinkOptions: Array<{ id: 'listing' | 'spin'; title: string; sub: string }> = [
  { id: 'listing', title: 'Full listing', sub: 'Spin, price and details' },
  { id: 'spin', title: 'Spin only', sub: 'Just the car to turn' },
]
/** The link being shared: a car can share just its spin. */
const shareUrl = computed(() => {
  if (props.url) return props.url
  return props.space && isCar.value && carLink.value === 'spin' ? resolveSpinUrl(props.space) : publicUrl.value
})
const embedUrl = computed(() => {
  if (!props.space) return ''
  const base = typeof window !== 'undefined' ? window.location.origin : ''
  return `${base}/embed/${props.space.slug || props.space.id}`
})
const shareMessage = computed(() => {
  if (isCar.value) return 'Have a look at this car:'
  return props.space?.branding_enabled
    ? 'Take a look at this virtual tour:'
    : 'Check out this immersive virtual tour created with Viewora:'
})
const embedPosterUrl = computed(() => {
  if (!props.space) return ''
  const slug = props.space.slug || props.space.id
  const base = String(runtimeConfig.public.apiBaseUrl || '').replace(/\/$/, '')
  return `${base || 'https://api.viewora.software'}/embed/${encodeURIComponent(slug)}/poster-v1.jpg`
})
const shareEmbedCode = computed(() => buildEmbedCode({
  embedUrl: embedUrl.value,
  title: props.space?.title || (props.space?.branding_enabled ? 'Virtual tour' : 'Viewora tour'),
  posterUrl: embedPosterUrl.value,
  brandingEnabled: !!props.space?.branding_enabled,
}))
const qrFileName = computed(() => {
  const slug = publicUrl.value.split('/').filter(Boolean).pop() || 'viewora-tour'
  return `${slug}${isCar.value && carLink.value === 'spin' ? '-spin' : ''}`
})

watch(() => props.space, () => {
  carLink.value = CAR_LISTING_PAGE ? 'listing' : 'spin'
})
</script>

<style scoped>
.share-pick { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
.share-pick__btn { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; min-height: 56px; padding: 10px 14px; border-radius: 16px; border: 1.5px solid #e4e7ec; background: #fff; color: #1f2329; text-align: left; cursor: pointer; transition: border-color 120ms, background 120ms; }
.share-pick__btn:hover { background: #fafbfc; }
.share-pick__btn.is-on { border-color: #0a0a0a; }
.share-pick__title { font-size: 14px; font-weight: 600; }
.share-pick__sub { font-size: 12px; color: #5f6670; }
</style>
