import test from 'node:test'
import assert from 'node:assert/strict'
import { youtubeId } from '../shared/utils/viewerAdapters/mediaLightbox'

test('youtubeId reads the usual YouTube links', () => {
  for (const u of ['https://www.youtube.com/watch?v=dQw4w9WgXcQ', 'https://youtu.be/dQw4w9WgXcQ?si=abc', 'https://youtube.com/shorts/dQw4w9WgXcQ', 'https://m.youtube.com/watch?feature=share&v=dQw4w9WgXcQ', 'https://www.youtube.com/embed/dQw4w9WgXcQ']) {
    assert.equal(youtubeId(u), 'dQw4w9WgXcQ', u)
  }
})

test('youtubeId refuses other sites and look-alikes', () => {
  for (const u of ['', null, undefined, 'https://vimeo.com/1234', 'http://youtu.be/dQw4w9WgXcQ', 'https://evil.com/youtube.com/watch?v=dQw4w9WgXcQ', 'javascript:alert(1)']) {
    assert.equal(youtubeId(u as any), null, String(u))
  }
})
