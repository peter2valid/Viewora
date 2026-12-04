import test from 'node:test'
import assert from 'node:assert/strict'
import { compileJourney, journeyMinutes, tourJourneys, tourAreas, type JourneyDoc } from '../shared/utils/journey'
import { canPublish, checkJourney } from '../shared/utils/journeyCheck'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const OTHER = '44444444-4444-4444-8444-444444444444'
const SPACE = '55555555-5555-4555-8555-555555555555'
const VIDEO = `https://media.viewora.software/spaces/${SPACE}/journey-videos/66666666-6666-4666-8666-666666666666.mp4`
const scenes = new Set([A, B, C])

const visit = (): JourneyDoc => ({
  id: 'j1',
  title: 'Outpatient',
  steps: [
    { id: 's1', title: 'Arrival', scene_id: A, sentences: [{ id: 'l1', text: 'Welcome.' }] },
    {
      id: 's2', title: 'Consultation', scene_id: B,
      sentences: [{ id: 'l2', text: 'The doctor sees you here.', video: { url: VIDEO, title: 'A consultation', duration_ms: 90000 } }],
      choice: {
        prompt: 'Where to next?',
        options: [
          { id: 'o1', label: 'Pharmacy', step_id: 's3' },
          { id: 'o2', label: 'Lab test visit', journey_id: OTHER },
          { id: 'o3', label: 'Nowhere', step_id: 'gone' },
        ],
      },
    },
    { id: 's3', title: 'Pharmacy', scene_id: C, sentences: [{ id: 'l3', text: 'Collect your medicine.' }] },
  ],
})

test('a line with a video: the line, then the video (photo → video → photo)', () => {
  const j = compileJourney(visit(), scenes, { journeyIds: new Set([OTHER]) })!
  const acts = j.chapters[1]!.actions
  assert.deepEqual(acts.map(a => Object.keys(a)[0]), ['walk', 'say', 'video'])
  assert.deepEqual(acts[2], { video: VIDEO, title: 'A consultation', ms: 90000 })
})

test('a video counts its own length in the running time', () => {
  const without = visit()
  delete without.steps[1]!.sentences[0]!.video
  const a = journeyMinutes(compileJourney(visit(), scenes)!)
  const b = journeyMinutes(compileJourney(without, scenes)!)
  assert.ok(a - b >= 1, `${a} vs ${b}`)
})

test('a question keeps only answers that lead somewhere', () => {
  const j = compileJourney(visit(), scenes, { journeyIds: new Set([OTHER]) })!
  assert.deepEqual(j.chapters[1]!.choice, {
    prompt: 'Where to next?',
    options: [{ label: 'Pharmacy', chapter: 2 }, { label: 'Lab test visit', journey: OTHER }],
  })
  // The other visit isn't in this tour: only the step answer is left.
  const alone = compileJourney(visit(), scenes, { journeyIds: new Set() })!
  assert.deepEqual(alone.chapters[1]!.choice!.options, [{ label: 'Pharmacy', chapter: 2 }])
})

test('answers count steps the visit keeps (a step without a photo is skipped)', () => {
  const d = visit()
  d.steps.splice(2, 0, { id: 'gap', title: 'No photo yet', scene_id: null, sentences: [] })
  const j = compileJourney(d, scenes)!
  assert.equal(j.chapters.length, 3)
  assert.equal(j.chapters[1]!.choice!.options[0]!.chapter, 2) // still the Pharmacy chapter
})

test('no answers left = no question', () => {
  const d = visit()
  d.steps[1]!.choice = { prompt: 'Where?', options: [{ id: 'x', label: 'Gone', step_id: 'nope' }] }
  assert.equal(compileJourney(d, scenes)!.chapters[1]!.choice, undefined)
})

test('tourJourneys: answers may start only visits the tour has', () => {
  const other = { id: OTHER, title: 'Lab test', steps: [{ id: 'x', title: 'Lab', scene_id: C, sentences: [{ id: 'y', text: 'Here.' }] }] }
  const js = tourJourneys({ journeys: [visit(), other] }, scenes)
  assert.equal(js.length, 2)
  assert.deepEqual(js[0]!.chapters[1]!.choice!.options.map(o => o.label), ['Pharmacy', 'Lab test visit'])
})

test('area guides keep a video-only line, and never ask questions', () => {
  const d = visit()
  d.steps[1]!.sentences = [{ id: 'v', text: '', video: { url: VIDEO } }]
  const areas = tourAreas({ journeys: [d] }, [{ id: A }, { id: B }, { id: C }])
  const consult = areas.find(a => a.sceneId === B)!
  assert.ok(consult.guide)
  assert.ok(consult.guide!.chapters[0]!.actions.some(a => 'video' in a))
  assert.equal(consult.guide!.chapters[0]!.choice, undefined)
})

test('checks: a broken answer stops publishing; a missing voice only warns', () => {
  const issues = checkJourney(visit(), { sceneIds: scenes, journeys: new Map([['j1', 'Outpatient'], [OTHER, 'Lab test']]) })
  const errors = issues.filter(i => i.level === 'error')
  assert.equal(errors.length, 1)
  assert.match(errors[0]!.message, /"Nowhere" goes to a step that was deleted/)
  assert.equal(errors[0]!.stepNo, 2)
  assert.ok(issues.some(i => i.level === 'warning' && /no line has a voice/i.test(i.message)))
  assert.equal(canPublish(issues), false)
})

test('checks: other people’s videos, empty questions, answers that go nowhere', () => {
  const d = visit()
  d.steps[0]!.sentences[0]!.video = { url: 'https://example.com/clip.mp4' }
  d.steps[2]!.choice = { prompt: ' ', options: [{ id: 'z', label: 'Back to the start' }] }
  const msgs = checkJourney(d, { sceneIds: scenes }).filter(i => i.level === 'error').map(i => i.message)
  assert.ok(msgs.some(m => /isn't one uploaded to this tour/.test(m)))
  assert.ok(msgs.some(m => /question has no wording/.test(m)))
  assert.ok(msgs.some(m => /doesn't lead anywhere/.test(m)))
})

test('checks: a step without a photo is skipped, not an error; no photos at all is', () => {
  const d = visit()
  d.steps[0]!.scene_id = null
  d.steps[1]!.choice = null
  const issues = checkJourney(d, { sceneIds: scenes })
  assert.ok(issues.some(i => i.level === 'warning' && /no photo yet/.test(i.message)))
  assert.equal(canPublish(issues), true)
  const none = { ...d, steps: d.steps.map(s => ({ ...s, scene_id: null })) }
  assert.equal(canPublish(checkJourney(none, { sceneIds: scenes })), false)
})

test('checks: answering with the same step warns about asking again', () => {
  const d = visit()
  d.steps[1]!.choice!.options = [{ id: 'o', label: 'Again', step_id: 's2' }]
  const issues = checkJourney(d, { sceneIds: scenes })
  assert.ok(issues.some(i => i.level === 'warning' && /asks the same question/.test(i.message)))
})
