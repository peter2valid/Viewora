#!/usr/bin/env node
// Builds a self-hosted player release into public/self-host/player/<version>/.
//
//   node player/build.mjs 1.0.0
//
// A release is immutable: exports pin the version they were made with, and a license whose
// update period has ended keeps getting the last release made before that date. So never
// rebuild an existing version; bump the number instead.
//
// Needs VO_LICENSE_KEYS (JSON: { "<kid>": "<base64url raw Ed25519 public key>" }) or
// player/license-keys.json. Public keys only: the private key lives on the API server.

import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const version = process.argv[2]
if (!/^\d+\.\d+\.\d+$/.test(version || '')) {
  console.error('Usage: node player/build.mjs <major.minor.patch>')
  process.exit(1)
}

const releasesDir = path.join(root, 'public/self-host/player')
const out = path.join(releasesDir, version)
if (fs.existsSync(out) && !process.argv.includes('--force')) {
  console.error(`Release ${version} already exists. Releases never change: use a new version number.`)
  process.exit(1)
}

const keysFile = path.join(here, 'license-keys.json')
const keys = process.env.VO_LICENSE_KEYS || (fs.existsSync(keysFile) ? fs.readFileSync(keysFile, 'utf8') : '')
const parsedKeys = JSON.parse(keys || '{}')
if (!Object.keys(parsedKeys).length) {
  console.error('No license public keys: set VO_LICENSE_KEYS or write player/license-keys.json (see docs).')
  process.exit(1)
}

// The app's tsconfig extends .nuxt/tsconfig.json, which only exists after `nuxi prepare`.
const nuxtTsconfig = path.join(root, '.nuxt/tsconfig.json')
if (!fs.existsSync(nuxtTsconfig)) {
  fs.mkdirSync(path.dirname(nuxtTsconfig), { recursive: true })
  fs.writeFileSync(nuxtTsconfig, JSON.stringify({ compilerOptions: { strict: false } }))
}

const builtOn = process.env.VO_PLAYER_BUILT_ON || new Date().toISOString().slice(0, 10)
const viteBin = path.join(root, 'node_modules/vite/bin/vite.js')
const res = spawnSync(process.execPath, [viteBin, 'build', '-c', path.join(here, 'vite.config.ts')], {
  stdio: 'inherit',
  env: { ...process.env, VO_PLAYER_VERSION: version, VO_PLAYER_BUILT_ON: builtOn, VO_LICENSE_KEYS: JSON.stringify(parsedKeys), VO_PLAYER_OUT: out },
})
if (res.status !== 0) process.exit(res.status ?? 1)

// The starter files every export carries, next to the player.
for (const f of fs.readdirSync(path.join(here, 'template'))) {
  fs.copyFileSync(path.join(here, 'template', f), path.join(out, `template.${f}`))
}
fs.copyFileSync(path.join(here, 'vendor/noble-ed25519.LICENSE'), path.join(out, 'THIRD-PARTY-noble-ed25519.txt'))

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name)
    return e.isDirectory() ? walk(p) : [p]
  })
}
const files = walk(out)
  .map((p) => {
    const buf = fs.readFileSync(p)
    return { path: path.relative(out, p).split(path.sep).join('/'), size: buf.length, sha256: createHash('sha256').update(buf).digest('hex') }
  })
  .filter((f) => f.path !== 'release.json')
  .sort((a, b) => a.path.localeCompare(b.path))

const release = { version, built_on: builtOn, key_ids: Object.keys(parsedKeys), files }
fs.writeFileSync(path.join(out, 'release.json'), JSON.stringify(release, null, 2) + '\n')

// releases.json: every release, newest first. The API picks one per license from this list.
const indexFile = path.join(releasesDir, 'releases.json')
const index = fs.existsSync(indexFile) ? JSON.parse(fs.readFileSync(indexFile, 'utf8')) : { releases: [] }
index.releases = [{ version, built_on: builtOn }, ...index.releases.filter((r) => r.version !== version)]
  .sort((a, b) => b.version.localeCompare(a.version, undefined, { numeric: true }))
fs.writeFileSync(indexFile, JSON.stringify(index, null, 2) + '\n')

const total = files.reduce((n, f) => n + f.size, 0)
console.log(`Player ${version} (${builtOn}): ${files.length} files, ${(total / 1024 / 1024).toFixed(2)} MB → ${path.relative(root, out)}`)
