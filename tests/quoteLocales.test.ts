// The Kiswahili strings must match the English ones key for key, with the
// same {placeholders}: a missing key falls back to English (fine), but a
// misspelt placeholder would show "{amount}" to a client.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (f: string) => JSON.parse(readFileSync(new URL(`../locales/${f}`, import.meta.url), 'utf8'))
const en = read('quote.en.json')
const sw = read('quote.sw.json')

function flatten(tree: any, prefix = ''): Map<string, string> {
  const out = new Map<string, string>()
  for (const [k, v] of Object.entries(tree)) {
    const key = prefix ? `${prefix}.${k}` : k
    if (typeof v === 'string') out.set(key, v)
    else for (const [kk, vv] of flatten(v, key)) out.set(kk, vv)
  }
  return out
}
const E = flatten(en)
const S = flatten(sw)
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map(m => m[1]).sort().join(',')

test('every English string has a Kiswahili one, and nothing extra', () => {
  assert.deepEqual([...E.keys()].filter(k => !S.has(k)), [])
  assert.deepEqual([...S.keys()].filter(k => !E.has(k)), [])
})

test('placeholders match, so no client sees {amount}', () => {
  const wrong = [...E].filter(([k, v]) => S.has(k) && holes(v) !== holes(S.get(k)!)).map(([k]) => k)
  assert.deepEqual(wrong, [])
})

test('consent wording stays the recorded English until a lawyer approves a Kiswahili one', () => {
  assert.equal(S.get('contact.consent'), E.get('contact.consent'))
})
