// Run with: tsx --test tests/screenSources.test.ts
// Screens: links pasted by owners become safe, normalised embed addresses.
import test from 'node:test'
import assert from 'node:assert/strict'
import { cleanScreen, isMapsEmbed, parseMaps, parseVimeo, parseYouTube, vimeoEmbed, withSatellite, youtubeEmbed, youtubeParts } from '../shared/screens/sources.ts'

const ok = (r: any) => { assert.equal(r.ok, true, r.error); return r.src as string }

test('YouTube links of every shape give one watch link', () => {
  for (const u of [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?si=abc',
    'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/live/dQw4w9WgXcQ?si=x',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
  ]) assert.equal(ok(parseYouTube(u)), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', u)
  assert.equal(ok(parseYouTube('https://youtu.be/dQw4w9WgXcQ?t=1m30s')), 'https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=90')
  assert.equal(parseYouTube('https://example.com/watch?v=dQw4w9WgXcQ').ok, false)
  assert.equal(parseYouTube('dQw4w9WgXcQ').ok, false)
})

test('YouTube embeds: silent loop or played with sound', () => {
  const auto = youtubeEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=5', { auto: true })!
  assert.match(auto, /^https:\/\/www\.youtube-nocookie\.com\/embed\/dQw4w9WgXcQ\?/)
  assert.match(auto, /mute=1/); assert.match(auto, /loop=1/); assert.match(auto, /playlist=dQw4w9WgXcQ/); assert.match(auto, /start=5/)
  assert.match(auto, /enablejsapi=1/); assert.match(auto, /controls=0/)
  const tap = youtubeEmbed('https://www.youtube.com/watch?v=dQw4w9WgXcQ', { auto: false, start: 42.7, controls: true })!
  assert.doesNotMatch(tap, /mute=1/); assert.match(tap, /start=42/); assert.match(tap, /controls=1/)
  assert.deepEqual(youtubeParts('https://youtu.be/dQw4w9WgXcQ'), { id: 'dQw4w9WgXcQ', start: 0 })
})

test('Vimeo links, public and private', () => {
  assert.equal(ok(parseVimeo('https://vimeo.com/76979871')), 'https://player.vimeo.com/video/76979871')
  assert.equal(ok(parseVimeo('https://vimeo.com/76979871/abc123def0')), 'https://player.vimeo.com/video/76979871?h=abc123def0')
  assert.equal(ok(parseVimeo('https://player.vimeo.com/video/76979871?h=abc123def0&badge=0')), 'https://player.vimeo.com/video/76979871?h=abc123def0')
  const v = vimeoEmbed('https://player.vimeo.com/video/76979871', { auto: true })!
  assert.match(v, /muted=1/); assert.match(v, /controls=0/); assert.doesNotMatch(v, /background=1/)
  assert.match(vimeoEmbed('https://player.vimeo.com/video/76979871', { auto: false, start: 12 })!, /#t=12s$/)
  assert.equal(parseVimeo('https://vimeo.com/about').ok, false)
})

test('Google Maps: embed code, links, coordinates and place names', () => {
  const code = '<iframe src="https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3988.8!2d36.80!3d-1.26!2m3!1f0!2f0!3f0" width="600" height="450" style="border:0;" allowfullscreen="" loading="lazy"></iframe>'
  const embed = ok(parseMaps(code))
  assert.equal(embed, 'https://www.google.com/maps/embed?pb=!1m18!1m12!1m3!1d3988.8!2d36.80!3d-1.26!2m3!1f0!2f0!3f0')
  assert.ok(isMapsEmbed(embed))

  const place = ok(parseMaps('https://www.google.com/maps/place/Sarit+Centre/@-1.2610,36.8027,17z/data=!3m1!4b1'))
  assert.equal(place, 'https://maps.google.com/maps?q=-1.2610,36.8027%20(Sarit%20Centre)&z=17&output=embed')
  assert.ok(isMapsEmbed(place))

  assert.equal(ok(parseMaps('-1.2921, 36.8219')), 'https://maps.google.com/maps?q=-1.2921,36.8219&z=16&output=embed')
  assert.equal(ok(parseMaps('Kilimani, Nairobi', true)), 'https://maps.google.com/maps?q=Kilimani,%20Nairobi&z=15&t=k&output=embed')
  assert.equal(ok(parseMaps('https://www.google.com/maps?q=Westlands')), 'https://maps.google.com/maps?q=Westlands&z=15&output=embed')

  assert.equal(parseMaps('https://maps.app.goo.gl/abc').ok, false)
  assert.equal(parseMaps('https://evil.example/maps/place/x').ok, false)
  assert.equal(parseMaps('<script>alert(1)</script>').ok, false)
  assert.equal(parseMaps('95, 10').ok, false)
})

test('satellite toggles on the q= form only', () => {
  const road = 'https://maps.google.com/maps?q=Westlands&z=15&output=embed'
  const sat = withSatellite(road, true)
  assert.equal(sat, 'https://maps.google.com/maps?q=Westlands&z=15&t=k&output=embed')
  assert.equal(withSatellite(sat, false), road)
  assert.ok(isMapsEmbed(sat))
})

test('cleanScreen drops anything that is not a known, normalised source', () => {
  assert.equal(cleanScreen({ source: 'maps', src: 'https://evil.example/' }), null)
  assert.equal(cleanScreen({ source: 'iframe', src: 'https://x.com' }), null)
  assert.deepEqual(cleanScreen({ source: 'youtube', src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', frame: 'tv' }),
    { source: 'youtube', src: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ', fit: 'cover', frame: 'none', play: 'auto' })
})
