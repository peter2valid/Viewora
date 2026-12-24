import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../pages/embed/[slug].vue', import.meta.url), 'utf8')
const shareModalSource = readFileSync(new URL('../components/ui/ShareModal.vue', import.meta.url), 'utf8')
const nuxtConfigSource = readFileSync(new URL('../nuxt.config.ts', import.meta.url), 'utf8')

// Since f375adf the tour's data comes with the first response, so the viewer
// starts without a second trip to the API. A cover shows until the first picture.
test('embed sends the tour data with the page and covers the wait for the first picture', () => {
  assert.match(source, /\{ server: true, lazy: false, default: \(\) => null \}/)
  assert.match(source, /v-if="!firstFrameReady && !fetchError && !ownsOpeningScreen"/)
  assert.match(source, /<div v-if="fetchError" class="embed-center">/)
  assert.match(source, /@loaded="announceFirstFrame"/)
})

test('embed marks what goes full screen and what grows', () => {
  assert.match(source, /data-fullscreen-root>\s*(<!--[\s\S]*?-->\s*)?<div class="embed-stage" data-fullscreen-stage>/)
})

test('embed viewers are split from the lightweight route shell', () => {
  assert.match(source, /<EmbedTour\b/)
  assert.match(source, /defineAsyncComponent\(\(\) => import\('~\/components\/viewer\/EmbedTour\.vue'\)\)/)
  assert.match(source, /defineAsyncComponent\(\(\) => import\('~\/features\/viewer\/car\/CarTour\.vue'\)\)/)
  assert.doesNotMatch(source, /import CarTour from/)
})

test('dashboard share modal copies the same poster-first embed shell', () => {
  assert.match(shareModalSource, /buildEmbedCode/)
  assert.match(shareModalSource, /embedPosterUrl/)
  assert.doesNotMatch(shareModalSource, /computed\(\(\) => `<iframe/)
})

test('embed and spin CSP allow the API-hosted poster image', () => {
  const embedRules = nuxtConfigSource.slice(nuxtConfigSource.indexOf("'/embed/**'"), nuxtConfigSource.indexOf("'/spin/**'"))
  const spinRules = nuxtConfigSource.slice(nuxtConfigSource.indexOf("'/spin/**'"))
  assert.match(embedRules, /img-src[^\n]+https:\/\/api\.viewora\.software/)
  assert.match(spinRules, /img-src[^\n]+https:\/\/api\.viewora\.software/)
})
