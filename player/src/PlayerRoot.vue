<template>
  <div class="vo-player" data-fullscreen-root>
    <div v-if="props.state === 'loading'" class="vo-player__center" role="status">
      <div class="vo-player__loader" aria-hidden="true"></div>
      <span class="vo-player__sr">Loading the tour</span>
    </div>

    <div v-else-if="props.state === 'error'" class="vo-player__center vo-player__error" role="alert">
      <p class="vo-player__error-title">This tour could not load.</p>
      <p>{{ props.errorText }}</p>
    </div>

    <template v-else-if="props.tour && space">
      <CarTour
        v-if="isCarTour"
        class="vo-player__car"
        :tour="props.tour"
        embed
        :share-url="shareUrl"
        :title="hasBrandingDetails ? '' : (vehicleName(space) || space.title)"
        :top-offset="hasBrandingDetails ? 'var(--vo-player-car-top)' : '16px'"
        dock="closed"
      />
      <!-- Car tours have no badge of their own: unlicensed copies carry this one. -->
      <a
        v-if="isCarTour && !whiteLabel"
        :href="poweredByHref"
        class="vo-player__badge"
        target="_blank"
        rel="noopener"
        aria-label="Powered by Viewora. Opens viewora.software"
      >Powered by <strong>Viewora</strong></a>
      <div v-else-if="props.tour.scenes?.length" class="vo-player__fill">
        <PsvViewer
          :tour="props.tour"
          :share-url="shareUrl"
          :is-embed="true"
          :track-visits="false"
          :hide-embed-share="true"
          :powered-by="!whiteLabel"
          :powered-by-href="poweredByHref"
          @chrome-toggle="chromeHidden = $event"
        />
      </div>
      <div v-else class="vo-player__center">
        <p>This tour has no 360° scenes yet.</p>
      </div>

      <div v-if="hasBrandingDetails && !chromeHidden" class="vo-player__brand" aria-label="Tour branding">
        <img v-if="space.logo_url" :src="space.logo_url" class="vo-player__brand-logo" :alt="brandName || space.title" />
        <div class="vo-player__brand-body">
          <p v-if="brandName" class="vo-player__brand-name">{{ brandName }}</p>
          <p v-if="space.description && !isCarTour" class="vo-player__brand-desc">{{ space.description }}</p>
          <p v-if="space.location_text" class="vo-player__brand-line">{{ space.location_text }}</p>
          <p v-if="space.phone" class="vo-player__brand-line">{{ space.phone }}</p>
          <p v-if="space.email" class="vo-player__brand-line">{{ space.email }}</p>
        </div>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
import { computed, defineAsyncComponent, ref } from 'vue'
import { buildCarTourItems, vehicleName } from '~/shared/utils/carTour'
import { playerState, view } from './state'

const PsvViewer = defineAsyncComponent(() => import('~/components/viewer/PsvViewer.vue'))
const CarTour = defineAsyncComponent(() => import('~/features/viewer/car/CarTour.vue'))

const props = view

const chromeHidden = ref(false)
const space = computed(() => props.tour?.space ?? null)
const whiteLabel = computed(() => playerState.license.valid && playerState.license.whiteLabel)
const isCarTour = computed(() => space.value?.space_type === 'automotive' && buildCarTourItems(props.tour).length > 0)
const brandName = computed(() => (isCarTour.value ? props.tour?.seller?.company_name?.trim() || '' : space.value?.title || ''))
const hasBrandingDetails = computed(() => {
  const sp = space.value
  if (!sp) return false
  return !!(sp.logo_url || sp.description || sp.location_text || sp.email)
})
const shareUrl = computed(() => {
  const base = playerState.config.shareBaseUrl?.trim()
  return base || location.href.split('#')[0]
})
const poweredByHref = 'https://viewora.software/?utm_source=self-hosted&utm_medium=watermark&utm_campaign=platform_branding'
</script>

<style>
html, body { margin: 0; background: #000; }
.vo-player {
  position: relative;
  width: 100%;
  height: 100vh;
  height: 100dvh;
  background: #000;
  overflow: hidden;
  color: #fff;
  font-family: Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
  --vo-player-car-top: 16px;
}
@media (max-width: 640px) { .vo-player { --vo-player-car-top: 104px; } }
.vo-player__fill { position: relative; width: 100%; height: 100%; }
.vo-player__car { position: absolute; inset: 0; --ct-ribbon-right: 84px; --vsv-tl-right: 70px; }
.vo-player__center {
  display: flex; flex-direction: column; gap: 8px;
  align-items: center; justify-content: center;
  height: 100%; padding: 24px; text-align: center;
}
.vo-player__loader {
  width: 30px; height: 30px; border-radius: 50%;
  border: 2px solid rgba(255,255,255,0.2); border-top-color: #fff;
  animation: vo-player-spin 0.8s linear infinite;
}
@media (prefers-reduced-motion: reduce) { .vo-player__loader { animation-duration: 2.4s; } }
@keyframes vo-player-spin { to { transform: rotate(360deg); } }
.vo-player__sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
.vo-player__error { max-width: 520px; margin: 0 auto; font-size: 15px; line-height: 1.5; color: #e4e4e7; }
.vo-player__error p { margin: 0; }
.vo-player__error-title { font-weight: 600; font-size: 17px; color: #fff; }
.vo-player__badge {
  position: absolute; right: 12px; bottom: 12px; z-index: 40;
  min-height: 32px; display: inline-flex; align-items: center; gap: 4px; padding: 0 10px;
  font-size: 12px; line-height: 1; color: #fff; text-decoration: none;
  text-shadow: 0 1px 6px rgba(0,0,0,0.7);
}
.vo-player__badge strong { font-weight: 700; }
.vo-player__badge:focus-visible { outline: 2px solid #fff; outline-offset: 2px; border-radius: 4px; }
.vo-player__brand {
  position: absolute; top: 14px; left: 14px; z-index: 30;
  display: flex; flex-direction: column; gap: 6px;
  max-width: min(200px, 46%);
  pointer-events: none;
}
.vo-player__brand-logo {
  width: auto; max-width: 140px; max-height: 52px;
  object-fit: contain; object-position: left center;
  filter: drop-shadow(0 2px 8px rgba(0,0,0,0.6));
}
.vo-player__brand-body { display: flex; flex-direction: column; gap: 2px; }
.vo-player__brand-body p { margin: 0; text-shadow: 0 1px 10px rgba(0,0,0,0.8); }
.vo-player__brand-name { font-size: 14px; font-weight: 800; line-height: 1.2; }
.vo-player__brand-desc { font-size: 12px; line-height: 1.35; color: rgba(255,255,255,0.88); display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.vo-player__brand-line { font-size: 12px; line-height: 1.35; color: rgba(255,255,255,0.88); }
</style>
