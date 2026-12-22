import test from 'node:test'
import assert from 'node:assert/strict'
import { buildEmbedCode } from '../shared/utils/embedCode.ts'

test('embed code paints a real poster at once and starts each tour only near the screen', () => {
  const html = buildEmbedCode({
    embedUrl: 'https://app.viewora.software/embed/demo-tour',
    title: 'Jane & Sons "Showroom"',
    posterUrl: 'https://api.viewora.software/embed/demo-tour/poster',
  })
  assert.match(html, /data-viewora-shell/)
  assert.match(html, /data-viewora-poster/)
  assert.match(html, /https:\/\/api\.viewora\.software\/embed\/demo-tour\/poster/)
  assert.match(html, /<img data-viewora-poster[^>]*loading="eager"/)
  assert.match(html, /<iframe data-viewora-frame[^>]*loading="lazy"/)
  assert.match(html, /Jane &amp; Sons &quot;Showroom&quot;/)
  assert.match(html, /https:\/\/app\.viewora\.software\/embed\.js/)
})

test('white-label embed omits the Viewora backlink and unsafe poster schemes', () => {
  const html = buildEmbedCode({
    embedUrl: 'https://app.viewora.software/embed/demo-tour',
    title: 'Virtual tour',
    posterUrl: 'javascript:alert(1)',
    brandingEnabled: true,
  })
  assert.doesNotMatch(html, /data-viewora-poster/)
  assert.doesNotMatch(html, /Created with/)
})
