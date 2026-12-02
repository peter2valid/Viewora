import test from 'node:test'
import assert from 'node:assert/strict'
import { captionChunks, chunkAt } from '../shared/utils/captionChunks.ts'

const script = 'Welcome to Halcyon Hospital. This is where your visit begins. The main entrance is straight ahead of you, past the parking bays on your right, and the reception desk is just inside the sliding doors.'

test('a short line stays whole', () => {
  assert.deepEqual(captionChunks('Welcome in.', 60), ['Welcome in.'])
  assert.deepEqual(captionChunks('   ', 60), [])
})

test('sentences become separate pieces', () => {
  const out = captionChunks(script, 80)
  assert.equal(out[0], 'Welcome to Halcyon Hospital.')
  assert.equal(out[1], 'This is where your visit begins.')
})

test('every piece fits and nothing is lost', () => {
  for (const max of [20, 34, 50, 80]) {
    const out = captionChunks(script, max)
    for (const c of out) assert.ok(c.length <= max, `${c} > ${max}`)
    assert.equal(out.join(' '), script)
  }
})

test('long sentences break at commas before words', () => {
  const out = captionChunks('The main entrance is straight ahead of you, past the parking bays on your right.', 50)
  assert.deepEqual(out, ['The main entrance is straight ahead of you,', 'past the parking bays on your right.'])
})

test('a single long word is never cut', () => {
  const out = captionChunks('Pneumonoultramicroscopicsilicovolcanoconiosis clinic', 12)
  assert.equal(out[0], 'Pneumonoultramicroscopicsilicovolcanoconiosis')
})

test('the piece being said follows the line', () => {
  const chunks = captionChunks(script, 40)
  assert.equal(chunkAt(chunks, 0), 0)
  assert.equal(chunkAt(chunks, 1), chunks.length - 1)
  let last = 0
  for (let f = 0; f <= 1; f += 0.01) {
    const i = chunkAt(chunks, f)
    assert.ok(i >= last, 'never goes back')
    last = i
  }
  assert.equal(chunkAt(['one'], 0.7), 0)
})
