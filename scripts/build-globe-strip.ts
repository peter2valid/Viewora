// Writes the loader's globe from shared/utils/spinGlobe.ts: the strip it spins with
// (public/globe-spin-v1.svg) and the first picture drawn into BrandLoader.vue.
//   npx tsx scripts/build-globe-strip.ts
// Only needed when the globe's look changes. Then give the file a new number: it is cached for a year.
import { readFileSync, writeFileSync } from 'node:fs'
import { globeLogo, globeStrip } from '../shared/utils/spinGlobe'

writeFileSync('public/globe-spin-v1.svg', globeStrip())
const file = 'components/viewer/BrandLoader.vue'
const vue = readFileSync(file, 'utf8')
writeFileSync(file, vue.replace(/(<svg class="vbl__static"[^>]*>)[\s\S]*?(<\/svg>)/, (_m, open, close) => open + globeLogo() + close))
