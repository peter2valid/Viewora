import test from 'node:test'
import assert from 'node:assert/strict'
import { matchTourAssistantIntent, tourAssistantAnswer } from '../features/viewer/tourAssistant.ts'

test('matches the main sales questions without calling an AI service', () => {
  assert.equal(matchTourAssistantIntent('How much does a 360 tour cost?'), 'pricing')
  assert.equal(matchTourAssistantIntent('When will my tour be ready?'), 'turnaround')
  assert.equal(matchTourAssistantIntent('How should I prepare before the shoot?'), 'preparation')
  assert.equal(matchTourAssistantIntent('Do you photograph vehicle interiors?'), 'vehicles')
  assert.equal(matchTourAssistantIntent('Can you make the lighting sharp and clear?'), 'quality')
  assert.equal(matchTourAssistantIntent('Can I add hotspots and a floor plan?'), 'features')
  assert.equal(matchTourAssistantIntent('Can the tour stay hosted online?'), 'hosting')
  assert.equal(matchTourAssistantIntent('Do you cover hospitals?'), 'coverage')
  assert.equal(matchTourAssistantIntent('I want to talk to sales'), 'contact')
})

test('uses an honest fallback for an unknown or empty question', () => {
  assert.equal(matchTourAssistantIntent('What is the weather tomorrow?'), 'fallback')
  assert.equal(matchTourAssistantIntent('   '), 'fallback')
  assert.match(tourAssistantAnswer('fallback').body, /confirmed answer/)
})

test('prefers the strongest matching intent when a question spans topics', () => {
  assert.equal(matchTourAssistantIntent('What is the price and how much do vehicle spins cost?'), 'pricing')
  assert.equal(matchTourAssistantIntent('Can you enhance the resolution, colour and lighting quality?'), 'quality')
})
