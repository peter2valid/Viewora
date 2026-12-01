// Run with: tsx --test tests/journeyVocab.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { journeyVocab, journeysAvailable, journeyPrompt } from '../shared/utils/journeyVocab.ts'

test('guided tours for every kind of place except a single car or a group of tours', () => {
  for (const t of ['hospital', 'commercial', 'education', 'hospitality', 'residential', 'land']) assert.equal(journeysAvailable(t), true, t)
  for (const t of ['automotive', 'other', null, undefined, '']) assert.equal(journeysAvailable(t as any), false, String(t))
})

test('hospitals keep "Patient journeys"; other places get neutral words', () => {
  assert.equal(journeyVocab('hospital').tab, 'Patient journeys')
  assert.equal(journeyVocab('hospital').starters[0].title, 'Outpatient visit')
  const site = journeyVocab('commercial')
  assert.equal(site.tab, 'Guided tours')
  assert.equal(site.starters[0].title, 'Visitor safety induction')
  assert.ok(site.starters.every(s => !/patient|triage|pharmacy|outpatient/i.test(s.title + s.steps.join(' '))))
  assert.ok(!site.nameIdeas.some(n => /triage|pharmacy|ward/i.test(n)))
})

test('no hospital words leak into non-hospital prompts', () => {
  for (const type of ['commercial', 'education', 'hospitality', 'residential', 'land']) {
    const v = journeyVocab(type)
    for (const s of v.starters.flatMap(x => x.steps)) assert.ok(!/patient|nurse|medicine/i.test(journeyPrompt(s, v)), `${type}: ${s}`)
  }
})

test('industrial steps get safety questions', () => {
  const v = journeyVocab('commercial')
  assert.match(journeyPrompt('Protective gear (PPE)', v), /wear/)
  assert.match(journeyPrompt('Emergency assembly point', v), /alarm/)
  assert.match(journeyPrompt('Gate & security check-in', v), /ID/)
})

test('hospital prompts are unchanged', () => {
  const v = journeyVocab('hospital')
  assert.equal(journeyPrompt('Laboratory', v), 'What tests happen here? Any preparation, like fasting?')
  assert.equal(journeyPrompt('Maternity ward', v), 'What is this room like, and who looks after them here?')
  assert.equal(journeyPrompt('Arrival', v), 'Where do patients come in? Where can they park?')
})
