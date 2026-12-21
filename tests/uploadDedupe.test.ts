// Run with: tsx --test tests/uploadDedupe.test.ts
import test from 'node:test'
import assert from 'node:assert/strict'
import { alreadyUploaded, fingerprintFile } from '../shared/utils/uploadDedupe.ts'

const H1 = '1'.repeat(64)
const H2 = '2'.repeat(64)

test('a photo already in the tour is skipped; a new one goes up', () => {
  const known = [{ source_hash: H1, file_size: 5_000_000, status: 'ready' }]
  assert.deepEqual(alreadyUploaded([{ hash: H1, size: 5_000_000 }, { hash: H2, size: 6_000_000 }], known), [true, false])
})

test('older scenes without a fingerprint match by exact size', () => {
  const known = [{ source_hash: null, file_size: 7_340_112, status: 'ready' }]
  assert.deepEqual(alreadyUploaded([{ hash: H1, size: 7_340_112 }, { hash: H2, size: 7_340_113 }], known), [true, false])
})

test('a scene with a fingerprint never matches another photo by size', () => {
  const known = [{ source_hash: H1, file_size: 5_000_000, status: 'ready' }]
  assert.deepEqual(alreadyUploaded([{ hash: H2, size: 5_000_000 }], known), [false])
})

test('a scene that failed processing does not count: its photo goes up again', () => {
  const known = [{ source_hash: H1, file_size: 5_000_000, status: 'failed' }]
  assert.deepEqual(alreadyUploaded([{ hash: H1, size: 5_000_000 }], known), [false])
})

test('the same photo twice in one pick goes up once', () => {
  assert.deepEqual(alreadyUploaded([{ hash: H1, size: 1 }, { hash: H1, size: 1 }], []), [false, true])
})

test('no fingerprint and no size match: uploads', () => {
  assert.deepEqual(alreadyUploaded([{ hash: null, size: 10 }], [{ source_hash: H1, file_size: 99 }]), [false])
})

test('fingerprint is the SHA-256 hex of the bytes', async () => {
  const hash = await fingerprintFile(new Blob(['abc']))
  assert.equal(hash, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
})
