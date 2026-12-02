import test from 'node:test'
import assert from 'node:assert/strict'
import { dockStartsOpen } from '../shared/utils/viewerOptions.ts'

const tour = (dock?: string) => ({ space: { property_360_settings: [{ viewer_options: dock ? { dock } : null }] } })

test('the owner\'s dock choice wins over the page default', () => {
  assert.equal(dockStartsOpen(tour('closed'), true), false)
  assert.equal(dockStartsOpen(tour('open'), false), true)
})

test('no choice (or an old tour) keeps the page default', () => {
  assert.equal(dockStartsOpen(tour(), true), true)
  assert.equal(dockStartsOpen(tour(), false), false)
  assert.equal(dockStartsOpen({ space: {} }, true), true)
  assert.equal(dockStartsOpen(null, true), true)
})

test('works on a space as well as a tour', () => {
  assert.equal(dockStartsOpen({ property_360_settings: [{ viewer_options: { dock: 'closed' } }] }, true), false)
})
