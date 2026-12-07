<template>
  <div class="q-root q-shell">
    <header class="q-shell__bar">
      <a :href="marketingUrl" class="q-shell__brand">Viewora</a>
      <span class="q-shell__product">Capture</span>
      <!-- Names the other language in that language, so it can be found by someone who can't read this one -->
      <button
        v-if="lang === 'en'" type="button" class="q-shell__lang" lang="sw" :disabled="switching"
        aria-label="Badilisha lugha iwe Kiswahili" @click="switchTo('sw')"
      >Kiswahili</button>
      <button
        v-else type="button" class="q-shell__lang" lang="en" :disabled="switching"
        aria-label="Switch the language to English" @click="switchTo('en')"
      >English</button>
    </header>
    <main class="q-shell__main">
      <slot />
    </main>
  </div>
</template>

<script setup lang="ts">
import '~/assets/css/quote.css'

const marketingUrl = useRuntimeConfig().public.marketingUrl
const { lang, setLang } = useQuoteLang()
const { track } = useAnalytics()
useHead({ htmlAttrs: { lang: computed(() => (lang.value === 'sw' ? 'sw' : 'en')) } })

const switching = ref(false)
async function switchTo(next: 'en' | 'sw') {
  switching.value = true
  try {
    await setLang(next)
    track('quote_lang_changed', { lang: next })
  } finally {
    switching.value = false
  }
}

// A link opened later in the same tab (?lang=sw) still switches
const route = useRoute()
watch(() => route.query.lang, (q) => { if (q === 'sw' || q === 'en') switchTo(q) })
</script>

<style scoped>
.q-shell { min-height: 100dvh; }
.q-shell__bar {
  display: flex; align-items: center; gap: 8px;
  padding: 2px var(--q-gutter);
  border-bottom: 1px solid var(--q-border);
  background: var(--q-surface);
}
/* Text wordmark: the logo PNGs are ~2000px and too heavy for 3G */
.q-shell__brand { display: inline-flex; align-items: center; min-height: var(--q-tap); font: 700 1.125rem/1 var(--q-font-display); color: var(--q-ink); text-decoration: none; letter-spacing: -0.01em; }
.q-shell__brand:focus-visible { outline: none; box-shadow: var(--q-focus); border-radius: 4px; }
.q-shell__product { font-size: var(--q-text-sm); color: var(--q-ink-2); }
.q-shell__lang {
  margin-left: auto; min-height: var(--q-tap); padding: 0 12px;
  background: none; border: 0; border-radius: 8px; cursor: pointer;
  font: 600 var(--q-text-sm)/1 var(--q-font-body, inherit); color: var(--q-ink);
  text-decoration: underline; text-underline-offset: 3px;
}
.q-shell__lang:hover { background: var(--q-surface-2, rgba(0,0,0,.04)); }
.q-shell__lang:active { background: var(--q-border); }
.q-shell__lang:focus-visible { outline: none; box-shadow: var(--q-focus); }
.q-shell__lang:disabled { opacity: .6; cursor: wait; }
.q-shell__main { padding: 20px var(--q-gutter) 48px; }
</style>
