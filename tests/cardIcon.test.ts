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
