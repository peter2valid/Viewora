<template>
  <div class="embed-viewer" data-fullscreen-root>
    <!-- Everything the tour shows, so full screen can grow it in one piece (shared/utils/smoothFullscreen.ts). -->
    <div class="embed-stage" data-fullscreen-stage>
    <Transition name="embed-loading">
      <!-- 360 tours bring their own opening screen (the room's photo and the
           drawing Viewora mark), so this cover is only for the rest: cars,
           photo-only tours, and the moment before the tour's data is here. -->
      <div v-if="!firstFrameReady && !fetchError && !ownsOpeningScreen" class="embed-center embed-loading">
        <ViewerBrandLoader v-if="space && !space.branding_enabled" class="embed-brand" />
        <UiRingLoader v-else class="embed-loader" label="Loading virtual tour" />
      </div>
    </Transition>

    <div v-if="fetchError" class="embed-center">
      <p>{{ fetchError }}</p>
    </div>

    <template v-else-if="tour && space">
      <!-- A car: exterior spins, interior 360s and detail photos as one tour, same as /view/p. -->
      <CarTour
        v-if="isCarTour"
        class="embed-car"
        :tour="tour"
        embed
        :share-url="shareUrl"
        :title="hasBrandingDetails ? '' : (vehicleName(space) || space.title)"
        :top-offset="hasBrandingDetails ? 'var(--embed-car-top)' : '16px'"
        :dock="spinOnly ? 'open' : 'closed'"
        @loaded="announceFirstFrame"
      />

      <!-- PSV Viewer — Photo Sphere Viewer integration via ViewerPsvViewer -->
      <div v-else-if="tour.scenes?.length" class="relative h-full w-full">
        <EmbedTour
          :tour="tour"
          :share-url="shareUrl"
          :is-embed="true"
          :track-visits="true"
          :powered-by="!space.branding_enabled"
          :powered-by-href="watermarkUrl"
          @chrome-toggle="chromeHidden = $event"
          @loaded="announceFirstFrame"
        />
      </div>

      <!-- Gallery Fallback if no 360 scenes -->
      <div v-else class="embed-gallery">
        <NuxtImg 
          v-if="space.cover_image_url" 
          :src="space.cover_image_url" 
          class="embed-img" 
          width="800"
          height="450"
          format="webp"
          quality="80"
          loading="eager"
          @load="announceFirstFrame"
        />
        <div class="embed-overlay">          <h1 class="embed-title">{{ space.title }}</h1>
          <a :href="`/p/${space.slug}`" target="_blank" class="embed-link">View Full Tour</a>
        </div>
      </div>


      <!-- Owner's brand card, same rules as the full tour page (pages/p/[slug].vue):
           logo / name / contact top-left whenever the owner set any branding. -->
      <div v-if="hasBrandingDetails && !chromeHidden" class="brand-card" aria-label="Tour branding">
        <NuxtImg
          v-if="space.logo_url"
          :src="space.logo_url"
          width="140"
          height="52"
          fit="contain"
          class="brand-card__logo"
          :alt="brandName || space.title"
        />
        <div class="brand-card__body">
          <p v-if="brandName" class="brand-card__name">{{ brandName }}</p>
          <p v-if="space.description && !isCarTour" class="brand-card__desc">{{ space.description }}</p>
          <p v-if="space.location_text" class="brand-card__line">{{ space.location_text }}</p>
          <p v-if="space.phone" class="brand-card__line">{{ space.phone }}</p>
          <p v-if="space.email" class="brand-card__line">{{ space.email }}</p>
        </div>
      </div>

      <!-- Watermark: the photo gallery only (the 360 viewer shows its own
           "Powered by Viewora" badge). -->
      <a v-if="!space.branding_enabled && !tour?.scenes?.length" :href="watermarkUrl" @click="trackWatermarkClick" target="_blank" rel="noopener" class="embed-watermark" title="Viewora Virtual Tour Software">
        Viewora
      </a>
    </template>
    </div>
  </div>
</template>

<script setup lang="ts">
// /spin/<slug>: a car's spin on its own page, to send as a link (Share > Spin only).
definePageMeta({ layout: false, alias: ['/spin/:slug'] })
import { computed, defineAsyncComponent, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useHead, useSeoMeta } from '#imports'
import { buildCarTourItems, vehicleName } from '~/shared/utils/carTour'
import { cleanOrigins, withFrameAncestors } from '~/shared/utils/embedPolicy'
import { getResponseHeader, setResponseHeader } from 'h3'
import { tourShareImage } from '~/shared/utils/shareImage'

const { apiFetch } = useApiFetch()
const runtimeConfig = useRuntimeConfig()
const route = useRoute()
const slug = route.params.slug as string
const EmbedTour = defineAsyncComponent(() => import('~/components/viewer/EmbedTour.vue'))
const CarTour = defineAsyncComponent(() => import('~/features/viewer/car/CarTour.vue'))

if (import.meta.client) performance.mark('viewora:embed-boot')

// Partner tours may only be framed by the partner's own sites. Started now so
// it runs alongside the tour fetch. If it fails, the embed is not restricted.
const embedEvent = import.meta.server ? useRequestEvent() : null
const embedPolicy = import.meta.server
  ? $fetch<{ frame_ancestors: string[] | null }>(
      `${String(runtimeConfig.apiBaseUrl || runtimeConfig.public.apiBaseUrl || '').replace(/\/+$/, '')}/embed-policy/${encodeURIComponent(slug)}`,
      { timeout: 1500 },
    ).catch(() => null)
  : null

// Resolve the public tour during SSR so the browser can mount the viewer from
// the first response instead of paying an extra client-side API waterfall.
const { data: _payload, error: _error, pending } = await useAsyncData(
  `embed:${slug}`,
  () => apiFetch<any>(`/p/${encodeURIComponent(slug)}`),
  { server: true, lazy: false, default: () => null }
)

if (import.meta.server && embedEvent && embedPolicy) {
  const origins = cleanOrigins((await embedPolicy)?.frame_ancestors)
  if (origins.length) {
    const csp = String(getResponseHeader(embedEvent, 'content-security-policy') || '')
    setResponseHeader(embedEvent, 'content-security-policy', withFrameAncestors(csp, origins, String(runtimeConfig.public.appUrl || '')))
  }
}

const fetchError = computed(() => {
  if (!_error.value) return ''
  return (_error.value as any)?.data?.statusMessage ?? 'Tour not found'
})

const tour = computed(() => _payload.value?.tour || _payload.value || null)
const chromeHidden = ref(false)
const firstFrameReady = ref(false)
let dataTimingSent = false

function announceFirstFrame() {
  if (!firstFrameReady.value && import.meta.client) {
    performance.mark('viewora:embed-first-frame')
    performance.measure('viewora:embed-to-first-frame', 'viewora:embed-boot', 'viewora:embed-first-frame')
  }
  firstFrameReady.value = true
  if (typeof window === 'undefined' || window.parent === window) return
  try { window.parent.postMessage({ source: 'viewora', type: 'first-frame' }, '*') } catch { /* ignore */ }
}

function answerHostHello(event: MessageEvent) {
  if (!firstFrameReady.value || event.source !== window.parent) return
  const message = event.data
  if (message?.source === 'viewora-host' && message?.type === 'hello') announceFirstFrame()
}

onMounted(() => window.addEventListener('message', answerHostHello))
onBeforeUnmount(() => window.removeEventListener('message', answerHostHello))
watch(tour, (value) => {
  if (!value || dataTimingSent || !import.meta.client) return
  dataTimingSent = true
  performance.mark('viewora:embed-data-ready')
  performance.measure('viewora:embed-to-data', 'viewora:embed-boot', 'viewora:embed-data-ready')
}, { immediate: true })
const space = computed(() => tour.value?.space ?? null)
// A car with anything to show (a spin, an interior 360 or a detail photo) embeds as the car tour.
const isCarTour = computed(() => space.value?.space_type === 'automotive' && buildCarTourItems(tour.value).length > 0)
// A 360 tour shows its own opening screen (PsvViewer), so the page's cover steps aside.
const ownsOpeningScreen = computed(() => !isCarTour.value && !!tour.value?.scenes?.length)
// Same test as the full tour page: only real visual branding replaces the watermark.
// /spin/<slug> is the car alone, but still carries the dealer's brand (logo or business name).
const spinOnly = route.path.startsWith('/spin/')
// A car's title is the car: its card names the dealer (their profile's business name) instead.
const brandName = computed(() => (isCarTour.value ? tour.value?.seller?.company_name?.trim() || '' : space.value?.title || ''))
const hasBrandingDetails = computed(() => {
  const sp = space.value
  if (!sp) return false
  if (spinOnly) return !!(sp.logo_url || brandName.value)
  return !!(sp.logo_url || sp.description || sp.location_text || sp.email)
})
// Same value on server and client (no window.location) so SSR hydration can't leave a relative link.
// The spin-only page shares itself; an embed shares the full listing.
const shareUrl = computed(() => `${String(runtimeConfig.public.appUrl || 'https://app.viewora.software').replace(/\/+$/, '')}/${spinOnly ? 'spin' : 'p'}/${space.value?.slug || space.value?.id || slug}`)


const watermarkUrl = computed(() => {
  const base = runtimeConfig.public.marketingUrl || 'https://viewora.software'
  const cleanBase = base.endsWith('/') ? base.slice(0, -1) : base
  return `${cleanBase}/?utm_source=embed&utm_medium=watermark&utm_campaign=platform_branding`
})

function trackWatermarkClick() {
  if (typeof window !== 'undefined' && (window as any).gtag) {
    (window as any).gtag('event', 'click', {
      event_category: 'outbound',
      event_label: watermarkUrl.value,
      transport_type: 'beacon'
    })
  }
}

// White-label tours carry no Viewora name in the title or description.
const whiteLabel = computed(() => !!space.value?.branding_enabled)
const seoTitle = computed(() => {
  if (!space.value) return 'Virtual Tour'
  const t = (spinOnly && space.value ? vehicleName(space.value) : '') || space.value?.title
  if (whiteLabel.value) return t || 'Virtual Tour'
  return t ? `${t} — Viewora` : 'Virtual Tour — Viewora'
})
const seoDescription = computed(() => space.value?.description || (spinOnly
  ? 'Turn the car all the way round, inside and out.'
  : (whiteLabel.value ? 'Explore this immersive virtual tour.' : 'Experience this immersive virtual tour on Viewora.')))
const shareImage = computed(() => tourShareImage(tour.value))
useSeoMeta({
  title: seoTitle,
  description: seoDescription,
  robots: 'index, follow',
  // Link previews: the API's cached 1200×630 picture (a car's front exterior frame).
  ogType: 'website',
  ogSiteName: computed(() => (!space.value || whiteLabel.value ? undefined : 'Viewora')),
  ogUrl: shareUrl,
  ogTitle: seoTitle,
  ogDescription: seoDescription,
  ogImage: computed(() => shareImage.value?.url),
  ogImageSecureUrl: computed(() => shareImage.value?.url),
  ogImageType: computed(() => (shareImage.value?.width ? 'image/jpeg' : undefined)),
  ogImageWidth: computed(() => shareImage.value?.width),
  ogImageHeight: computed(() => shareImage.value?.height),
  ogImageAlt: computed(() => vehicleName(space.value) || space.value?.title),
  twitterCard: 'summary_large_image',
  twitterTitle: seoTitle,
  twitterDescription: seoDescription,
  twitterImage: computed(() => shareImage.value?.url),
}, {
  // First in <head>: WhatsApp reads only the start of the page, and ~300 KB of inlined CSS sits
  // ahead of these tags otherwise. Crawlers get cached copies of the full page too.
  // A number, not 'critical': that alias only shifts meta from 100 to 92, still behind styles (60).
  // 15 puts them right after <title> (10).
  tagPriority: 15,
})

useHead(computed(() => {
  const scripts: any[] = []
  const gaId = runtimeConfig.public.gaMeasurementId
  const apiOrigin = String(runtimeConfig.public.apiBaseUrl || '').replace(/\/+$/, '')
  if (gaId) {
    scripts.push(
      {
        src: `https://www.googletagmanager.com/gtag/js?id=${gaId}`,
        async: true,
      },
      {
        children: `
          window.dataLayer = window.dataLayer || [];
          function gtag(){dataLayer.push(arguments);}
          gtag('js', new Date());
          gtag('config', '${gaId}', {
            page_path: window.location.pathname,
          });
        `,
      }
    )
  }

  return {
    link: [
      { rel: 'canonical', href: `${runtimeConfig.public.appUrl}/p/${slug}` },
      ...(apiOrigin ? [{ rel: 'preconnect', href: apiOrigin, crossorigin: '' }] : []),
      // Tiles and thumbnails come from here: open the connection before the first request needs it.
      { rel: 'preconnect', href: 'https://media.viewora.software', crossorigin: '' },
    ],
    script: scripts
  }
}))
</script>

<style scoped>
/* Black behind the tour so nothing flashes white while an embed resizes or goes full screen. */
:global(html), :global(body) { background: #000; }
.embed-viewer {
  width: 100%;
  width: 100svw;     /* small viewport width — excludes scrollbar */
  height: 100vh;     /* fallback for older browsers */
  height: 100dvh;    /* dynamic viewport height — adjusts as browser chrome shows/hides */
  background: #000;
  overflow: hidden;
  position: relative;
  font-family: sans-serif;
}

.embed-stage { position: absolute; inset: 0; overflow: hidden; background: #000; }
.embed-viewer::backdrop { background: #000; }
/* Growing to full screen and back: only the picture moves. The buttons step
   aside (unseen, their blurred glass costs nothing) and fade back in at their
   new places. */
.embed-viewer[data-fs="settle"] :deep(.public-viewer > *:not(.vt-canvas)),
.embed-viewer[data-fs="settle"] :deep(.psv-container > *:not(.psv-canvas-container)),
.embed-viewer[data-fs="settle"] :deep([class*="glass-dock"]),
.embed-viewer[data-fs="settle"] :deep(.ct > *:not(.ct__layer)),
.embed-viewer[data-fs="settle"] :deep(.vsv > *:not(.vsv__canvas, .vsv__poster, .vsv__backdrop)),
.embed-viewer[data-fs="settle"] .brand-card { transition: opacity 0.16s ease !important; }
.embed-viewer[data-fs]:not([data-fs="settle"]) :deep(.public-viewer > *:not(.vt-canvas)),
.embed-viewer[data-fs]:not([data-fs="settle"]) :deep(.psv-container > *:not(.psv-canvas-container)),
.embed-viewer[data-fs]:not([data-fs="settle"]) :deep([class*="glass-dock"]),
.embed-viewer[data-fs]:not([data-fs="settle"]) :deep(.ct > *:not(.ct__layer)),
.embed-viewer[data-fs]:not([data-fs="settle"]) :deep(.vsv > *:not(.vsv__canvas, .vsv__poster, .vsv__backdrop)),
.embed-viewer[data-fs]:not([data-fs="settle"]) .brand-card { opacity: 0 !important; pointer-events: none !important; transition: none !important; }
/* After pressing full screen, its label waits for the pointer to move. */
.embed-viewer[data-fs-hush] :deep([data-tooltip]::before) { display: none !important; }
/* Until the viewer has redrawn at a new size, keep showing its last picture, filling the frame without distortion.
   The canvas's own box needs a size too: without one, 100% of it means nothing and the canvas falls back to its
   size in pixels, a small picture in the corner of the library's white background. */
.embed-viewer :deep(.psv-container) { background: #000; }
.embed-viewer :deep(.psv-canvas-container) { width: 100%; height: 100%; }
.embed-viewer :deep(.psv-canvas) { width: 100% !important; height: 100% !important; object-fit: cover; }

/* Car tour: on narrow embeds the brand card (top-left) would cover the Exterior/Interior/Details
   switch, so the tour's top controls move below it. The open photo strip stops short of the watermark. */
.embed-viewer { --embed-car-top: 16px; }
@media (max-width: 640px) { .embed-viewer { --embed-car-top: 104px; } }
.embed-car { position: absolute; inset: 0; --ct-ribbon-right: 84px; --vsv-tl-right: 70px; }

.embed-center {
  position: absolute;
  inset: 0;
  z-index: 60;
  display: flex;
  align-items: center;
  justify-content: center;
  background: #090909;
  color: #fff;
}

.embed-loading .embed-loader {
  width: 64px;
  height: 64px;
  color: #fff;
}
.embed-loading .embed-brand { --vbl-size: 44px; }

.embed-loading {
  pointer-events: none;
}

.embed-loading-leave-active { transition: opacity 90ms ease; }
.embed-loading-leave-to { opacity: 0; }

.embed-gallery {
  width: 100%;
  height: 100%;
  position: relative;
}

.embed-img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.embed-overlay {
  position: absolute;
  inset: 0;
  background: rgba(0,0,0,0.4);
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  color: #fff;
  padding: 2rem;
  text-align: center;
}

.embed-title { font-size: 1.5rem; font-weight: 700; margin-bottom: 1rem; }
.embed-link { background: #fff; color: #000; padding: 0.5rem 1rem; border-radius: 4px; text-decoration: none; font-weight: 600; font-size: 0.9rem; }

/* Brand card: same look as the full tour page, fitted to an iframe. */
.brand-card {
  position: absolute; top: 14px; left: 14px; z-index: 30;
  display: flex; flex-direction: column; gap: 6px;
  max-width: min(200px, 46%);
  pointer-events: none;
}
.brand-card__logo {
  width: auto; max-width: 140px; max-height: 52px;
  object-fit: contain; object-position: left center;
  filter: drop-shadow(0 2px 8px rgba(0,0,0,0.6));
}
.brand-card__body { display: flex; flex-direction: column; gap: 2px; }
.brand-card__name {
  margin: 0; font-size: 14px; font-weight: 800; line-height: 1.2; letter-spacing: -0.01em;
  color: #fff; text-shadow: 0 1px 10px rgba(0,0,0,0.8);
}
.brand-card__desc {
  margin: 0; font-size: 10px; font-weight: 500; line-height: 1.45;
  color: rgba(255,255,255,0.6); text-shadow: 0 1px 6px rgba(0,0,0,0.7);
  display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.brand-card__line {
  margin: 0; font-size: 11px; font-weight: 500; line-height: 1.4;
  color: rgba(255,255,255,0.78); text-shadow: 0 1px 6px rgba(0,0,0,0.7);
}
/* Narrow iframes (phones): logo + name only, so it never crowds the tour. */
@media (max-width: 480px) { .brand-card__desc, .brand-card__line { display: none; } }
@media (max-height: 360px) { .brand-card { top: 8px; left: 8px; } .brand-card__logo { max-height: 34px; } }

.embed-watermark {
  position: absolute;
  bottom: 10px;
  right: 10px;
  background: rgba(0,0,0,0.5);
  color: #fff;
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 10px;
  text-decoration: none;
  opacity: 0.7;
  z-index: 10;
}
.embed-watermark:hover { opacity: 1; }

/* Hospital tours: the list of areas runs down the left (components/viewer/AreaRail.vue). */
@media (min-width: 901px) and (min-height: 521px) {
  :root[data-area-rail] .brand-card,
  :root[data-area-rail] .viewora-free-brand { left: 176px; }
  /* Branded sidebar open on left with its own logo: hide floating duplicate cleanly. */
  :root[data-sidebar-hide-brand="1"] .brand-card,
  :root[data-sidebar-hide-brand="1"] .viewora-free-brand { opacity: 0; pointer-events: none; }
  :root[data-sidebar-open="left"] .brand-card,
  :root[data-sidebar-open="left"] .viewora-free-brand { left: calc(var(--sidebar-offset, 256px) + 18px); }
}
.brand-card,
.viewora-free-brand { transition: left 260ms cubic-bezier(0.22, 1, 0.36, 1), opacity 200ms ease; }
/* Phones: a viewer button top right (Areas, Guided visit) sets
   --brand-clear-right to the width it takes (useBesideBrandHeading), so the
   brand keeps left of it and wraps. Unset, nothing changes. */
.viewora-free-brand { max-width: calc(100vw - 20px - var(--brand-clear-right, 0px)); }
.brand-card { max-width: min(200px, 46%, calc(100vw - 14px - var(--brand-clear-right, 0px))); }
.viewora-free-brand__name { min-width: 0; line-height: 1.1; }

/* Phones: logo and name only. Phone, email and the description are one tap away
   (WhatsApp / enquiry), and five lines over the photo crowded the tour. */
@media (max-width: 640px) {
  .brand-card { gap: 4px; max-width: min(160px, calc(100vw - 20px - var(--brand-clear-right, 0px))); }
  .brand-card__logo { max-width: 104px; max-height: 36px; }
  .brand-card__name { font-size: 12px; }
  .brand-card__desc, .brand-card__line { display: none; }
}
</style>
