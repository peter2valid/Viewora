// Player license check, against licenses signed the way the API signs them.
// Run: node --test player/tests/license.test.ts   (Node 22.6+ strips the types)

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { generateKeyPairSync, sign } from 'node:crypto'
import { checkLicense, hostAllowed } from '../src/license.ts'

const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const spki = publicKey.export({ format: 'der', type: 'spki' }) as Buffer
const KEYS = { k1: spki.subarray(spki.length - 32).toString('base64url') }
const SPACE = '33333333-3333-4333-8333-333333333333'

function licenseFile(over: Record<string, unknown> = {}, kid = 'k1') {
  const payload = { v: 1, license: 'VO-SH-000001', customer: 'Acme', tier: 'static', domains: ['acme.co.ke'], tours: [SPACE], white_label: true, updates_until: '2027-12-31', issued_at: '2026-12-09T00:00:00Z', ...over }
  const bytes = Buffer.from(JSON.stringify(payload))
  return { format: 'viewora-license', v: 1, kid, payload: bytes.toString('base64url'), sig: sign(null, bytes, privateKey).toString('base64url') }
}

const input = (over: Record<string, unknown> = {}) => ({ file: licenseFile(), spaceId: SPACE, hostname: 'tours.acme.co.ke', playerBuiltOn: '2026-12-09', keys: KEYS, ...over })

test('hosts: the domain, its subdomains and local testing hosts match; look-alikes do not', () => {
  assert.equal(hostAllowed('acme.co.ke', ['acme.co.ke']), true)
  assert.equal(hostAllowed('tours.acme.co.ke', ['acme.co.ke']), true)
  assert.equal(hostAllowed('TOURS.ACME.CO.KE.', ['acme.co.ke']), true)
  assert.equal(hostAllowed('localhost', []), true)
  assert.equal(hostAllowed('127.0.0.1', []), true)
  assert.equal(hostAllowed('notacme.co.ke', ['acme.co.ke']), false)
  assert.equal(hostAllowed('acme.co.ke.evil.com', ['acme.co.ke']), false)
})

test('a genuine license for this tour and domain applies (built-in Ed25519)', async () => {
  const r = await checkLicense(input())
  assert.equal(r.valid, true, r.reason)
  assert.equal(r.payload?.white_label, true)
})

test('the bundled fallback gives the same answers as the built-in check', async () => {
  const ed = await import('../vendor/noble-ed25519.js')
  const verify = (pub: Uint8Array, sig: Uint8Array, data: Uint8Array) => ed.verifyAsync(sig, data, pub)
  assert.equal((await checkLicense({ ...input(), verify })).valid, true)
  const forged = licenseFile()
  forged.payload = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(forged.payload, 'base64url').toString()), domains: ['evil.example'] })).toString('base64url')
  assert.equal((await checkLicense({ ...input({ file: forged }), verify })).valid, false)
})

test('every way a license can fail keeps the tour working and says why', async () => {
  const cases: Array<[string, Record<string, unknown>, RegExp]> = [
    ['missing', { file: null }, /missing/],
    ['not ours', { file: { hello: 1 } }, /not a Viewora license/],
    ['unknown key', { file: licenseFile({}, 'k9') }, /not known/],
    ['other tour', { spaceId: '99999999-9999-4999-8999-999999999999' }, /not listed/],
    ['other site', { hostname: 'someone-else.com' }, /not one of the licensed domains/],
    ['newer player than the updates cover', { playerBuiltOn: '2028-01-01' }, /after the license's updates ended/],
  ]
  for (const [name, over, why] of cases) {
    const r = await checkLicense(input(over))
    assert.equal(r.valid, false, name)
    assert.match(r.reason ?? '', why, name)
  }
  const tampered = licenseFile()
  tampered.sig = tampered.sig.slice(0, -4) + 'AAAA'
  assert.match((await checkLicense(input({ file: tampered }))).reason ?? '', /does not match/)
})

test('an expired update period keeps rights on players released before it ended', async () => {
  const r = await checkLicense(input({ file: licenseFile({ updates_until: '2027-01-01' }), playerBuiltOn: '2026-12-09' }))
  assert.equal(r.valid, true)
  assert.equal(r.payload?.white_label, true)
})
