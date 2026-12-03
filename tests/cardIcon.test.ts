import test from 'node:test'
import assert from 'node:assert/strict'
import { cardIconKey } from '../shared/utils/viewerAdapters/cardStyles'

test('card looks use Marzipano icons: a chosen one, else the look\'s own', () => {
  assert.equal(cardIconKey('reveal', 'info-3d-light'), 'mz-camera')   // an older saved icon is ignored
  assert.equal(cardIconKey('reveal', ''), 'mz-camera')
  assert.equal(cardIconKey('bubble', null), 'mz-person')
  assert.equal(cardIconKey('tip', 'mz-ring'), 'mz-ring')              // a Marzipano icon the owner picked
  assert.equal(cardIconKey('note', undefined), null)                  // the ring note draws its own ring
})

import { cardAccent, cardIconTint } from '../shared/utils/viewerAdapters/cardStyles'

test('card colours: named or any #rrggbb, with readable text', () => {
  assert.equal(cardAccent('#ffeb3b').ink, '#111111')   // light colour -> dark text
  assert.equal(cardAccent('#0d47a1').ink, '#ffffff')
  assert.equal(cardAccent('#0d47a1').fill, '#0d47a1')
  assert.equal(cardAccent('url(x)').fill, cardAccent('blue').fill)   // junk falls back
  assert.equal(cardIconTint(''), null)                   // white, as drawn
  assert.equal(cardIconTint('dark'), '#1d2127')
  assert.equal(cardIconTint('#ff0000'), '#ff0000')
  assert.equal(cardIconTint('red;x'), null)
})
