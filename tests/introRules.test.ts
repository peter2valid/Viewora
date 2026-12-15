// Run with: tsx --test tests/introRules.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { introSkipReason, type IntroEnv } from '../shared/utils/introRules.ts'
import { introStyle } from '../shared/utils/viewerOptions.ts'

const on: IntroEnv = { style: 'planet', reducedMotion: false, saveData: false, liteMode: false, deepLink: false, guided: false, aerial: false, hosted: false }

test('plays only when the owner turned it on', () => {
  assert.equal(introSkipReason(on), null)
  assert.equal(introSkipReason({ ...on, style: null }), 'off')
})

test('never plays for reduced motion, data saver or lite mode', () => {
  assert.equal(introSkipReason({ ...on, reducedMotion: true }), 'reduced-motion')
  assert.equal(introSkipReason({ ...on, saveData: true }), 'lite')
  assert.equal(introSkipReason({ ...on, liteMode: true }), 'lite')
})

test('never plays over a shared link, a guided visit, the aerial map or a host page', () => {
  assert.equal(introSkipReason({ ...on, deepLink: true }), 'deep-link')
  assert.equal(introSkipReason({ ...on, guided: true }), 'guided')
  assert.equal(introSkipReason({ ...on, aerial: true }), 'aerial')
  assert.equal(introSkipReason({ ...on, hosted: true }), 'hosted')
})

test('the setting is read from viewer_options, and only the known style counts', () => {
  const tour = (vo: any) => ({ space: { property_360_settings: [{ viewer_options: vo }] } })
  assert.equal(introStyle(tour({ intro: 'planet' })), 'planet')
  assert.equal(introStyle(tour({})), null)
  assert.equal(introStyle(tour({ intro: 'spin' })), null)
  assert.equal(introStyle({}), null)
})
