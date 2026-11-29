import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../pages/embed/[slug].vue', import.meta.url), 'utf8')
const shareModalSource = readFileSync(new URL('../components/ui/ShareModal.vue', import.meta.url), 'utf8')
const nuxtConfigSource = readFileSync(new URL('../nuxt.config.ts', import.meta.url), 'utf8')

test('embed returns a shell instead of awaiting public tour data during SSR', () => {
  assert.match(source, /server:\s*false/)
  assert.match(source, /lazy:\s*true/)
  assert.match(source, /class="embed-poster"/)
  assert.match(source, /v-if="!firstFrameReady && !fetchError"/)
  assert.match(source, /fetchpriority="high"/)
  assert.match(source, /\/embed\/\$\{encodeURIComponent\(slug\)\}\/poster-v1\.jpg/)
  assert.doesNotMatch(source, /server:\s*true,\s*lazy:\s*false/)
})

test('embed viewers are split from the lightweight route shell', () => {
  assert.match(source, /<LazyViewerPsvViewer/)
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
