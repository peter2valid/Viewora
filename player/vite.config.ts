// Builds the self-hosted player: the app's own public viewer compiled as a plain Vue app.
// Run through player/build.mjs, which also writes the release folder and its file list.

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import path from 'node:path'
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import Unimport from 'unimport/unplugin'
import tailwindcss from 'tailwindcss'
import autoprefixer from 'autoprefixer'
import { createJiti } from 'jiti'

const here = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(here, '..')
const slash = (p: string) => p.split(path.sep).join('/')
const shim = slash(path.join(here, 'shims/imports.ts'))

// Nuxt's component naming (nuxt.config.ts `components`): folder names prefix the file
// name unless the file name already starts with them.
const COMPONENT_DIRS: Array<{ dir: string; pathPrefix: boolean }> = [
  { dir: 'components', pathPrefix: true },
  { dir: 'features/tour/components', pathPrefix: false },
  { dir: 'features/editor/components', pathPrefix: false },
  { dir: 'features/viewer/panorama', pathPrefix: false },
  { dir: 'features/viewer/car', pathPrefix: false },
  { dir: 'features/viewer/overlay', pathPrefix: false },
]
const pascal = (s: string) => s.split(/[-_]/).filter(Boolean).map(p => p[0].toUpperCase() + p.slice(1)).join('')

function componentMap(): Map<string, string> {
  const map = new Map<string, string>()
  for (const { dir, pathPrefix } of COMPONENT_DIRS) {
    const abs = path.join(root, dir)
    if (!fs.existsSync(abs)) continue
    const walk = (d: string, prefix: string[]) => {
      for (const e of fs.readdirSync(d, { withFileTypes: true })) {
        const p = path.join(d, e.name)
        if (e.isDirectory()) { walk(p, [...prefix, pascal(e.name)]); continue }
        if (!e.name.endsWith('.vue')) continue
        const base = pascal(e.name.replace(/\.vue$/, ''))
        let name = base
        if (pathPrefix) {
          const parts = [...prefix]
          // components/viewer/ViewerShell.vue -> ViewerShell, not ViewerViewerShell
          while (parts.length && base.startsWith(parts.join(''))) parts.pop()
          name = base === 'Index' ? parts.join('') : parts.join('') + base
        }
        if (!map.has(name)) map.set(name, p)
      }
    }
    walk(abs, [])
  }
  return map
}

// Turns `_resolveComponent("ViewerDragHint")` in compiled templates into a direct
// import, the way Nuxt's auto-import of components does. `Lazy` names load on demand.
function nuxtComponents(): Plugin {
  const map = componentMap()
  const builtIn = new Set(['NuxtImg', 'NuxtLink', 'ClientOnly', 'NuxtPicture'])
  return {
    name: 'vo-nuxt-components',
    enforce: 'post',
    transform(code, id) {
      if (!/\.vue($|\?)/.test(id) || !code.includes('_resolveComponent(')) return
      let n = 0
      const head: string[] = []
      const out = code.replace(/_resolveComponent\("([A-Za-z0-9]+)"\)/g, (all, raw: string) => {
        if (builtIn.has(raw)) return all
        const lazy = raw.startsWith('Lazy') && !map.has(raw)
        const name = lazy ? raw.slice(4) : raw
        const file = map.get(name)
        if (!file) return all
        const v = `__vo_c${n++}`
        const spec = JSON.stringify(file.replace(/\\/g, '/'))
        head.push(lazy
          ? `import { defineAsyncComponent as __vo_dac } from 'vue'; const ${v} = __vo_dac(() => import(${spec}));`
          : `import ${v} from ${spec};`)
        return v
      })
      if (!n) return
      return { code: head.join('\n') + '\n' + out, map: null }
    },
  }
}

// Root-relative files the viewer asks for at runtime ("/globe-icon-160.png", hotspot
// icons...). On a client's site "/" is their site, so point them at the player folder.
function publicPaths(): Plugin {
  const pub = path.join(root, 'public')
  const used = new Set<string>()
  return {
    name: 'vo-public-paths',
    enforce: 'post',
    renderChunk(code) {
      // Folder prefixes ("/basis/" for the KTX2 decoder, "/images/floor-cursor/"): copy the
      // folder's files and point the prefix at the copy.
      let next = code.replace(/(["'`])\/((?:[A-Za-z0-9_.-]+\/)+)\1/g, (all, q, dir) => {
        const abs = path.join(pub, dir)
        if (!fs.existsSync(abs) || !fs.statSync(abs).isDirectory()) return all
        for (const f of fs.readdirSync(abs)) if (fs.statSync(path.join(abs, f)).isFile()) used.add(dir + f)
        return `${q}player/static/${dir}${q}`
      })
      // The 1 MB full logo is only PSV's fallback loading image: the 6 KB globe does the same job.
      next = next.replace(/(["'`])\/images\/viewora-logo\.png\1/g, '$1/globe-icon-160.png$1')
      const out = next.replace(/(["'`])\/((?:[A-Za-z0-9_.-]+\/)*[A-Za-z0-9_.-]+\.(?:png|jpe?g|webp|svg|gif|ico|ktx2|wasm|glb|mp3|json))\1/g, (all, q, rel) => {
        if (!fs.existsSync(path.join(pub, rel))) return all
        used.add(rel)
        return `${q}player/static/${rel}${q}`
      })
      return out === code ? null : { code: out, map: null }
    },
    generateBundle() {
      for (const rel of used) {
        this.emitFile({ type: 'asset', fileName: `static/${rel}`, source: fs.readFileSync(path.join(pub, rel)) })
      }
    },
  }
}

export default defineConfig(async () => {
  const jiti = createJiti(import.meta.url)
  const twBase: any = await jiti.import(path.join(root, 'tailwind.config.ts'), { default: true })
  const tw = {
    ...twBase,
    content: [
      path.join(root, 'components/viewer/**/*.{vue,ts}'),
      path.join(root, 'components/ui/**/*.{vue,ts}'),
      path.join(root, 'features/viewer/**/*.{vue,ts}'),
      path.join(root, 'shared/**/*.{vue,ts}'),
      path.join(here, 'src/**/*.{vue,ts}'),
    ].map(p => p.replace(/\\/g, '/')),
  }
  const shimNames = [...fs.readFileSync(shim, 'utf8').matchAll(/export (?:async )?(?:function|class|const) ([A-Za-z0-9_$]+)/g)].map(m => m[1])
  const version = process.env.VO_PLAYER_VERSION || '0.0.0-dev'
  const builtOn = process.env.VO_PLAYER_BUILT_ON || new Date().toISOString().slice(0, 10)
  const keys = JSON.parse(process.env.VO_LICENSE_KEYS || '{}')

  return {
    root: here,
    base: './',
    publicDir: false,
    logLevel: 'warn',
    resolve: {
      alias: [
        { find: '#imports', replacement: shim },
        { find: '#app', replacement: shim },
        { find: /^~\//, replacement: root.replace(/\\/g, '/') + '/' },
        { find: /^@\//, replacement: root.replace(/\\/g, '/') + '/' },
        { find: /^~~\//, replacement: root.replace(/\\/g, '/') + '/' },
      ],
      dedupe: ['vue', 'three', '@photo-sphere-viewer/core'],
    },
    define: {
      'import.meta.client': 'true',
      'import.meta.server': 'false',
      'import.meta.dev': 'false',
      'import.meta.browser': 'true',
      'process.client': 'true',
      'process.server': 'false',
      'process.dev': 'false',
      'process.env.NODE_ENV': '"production"',
      __VO_PLAYER_VERSION__: JSON.stringify(version),
      __VO_PLAYER_BUILT_ON__: JSON.stringify(builtOn),
      __VO_LICENSE_KEYS__: JSON.stringify(keys),
    },
    // The app's tsconfig extends the generated .nuxt/tsconfig.json; the player does not need it.
    esbuild: { tsconfigRaw: { compilerOptions: { target: 'es2020', useDefineForClassFields: true, experimentalDecorators: false } } },
    css: { postcss: { plugins: [tailwindcss(tw), autoprefixer()] } },
    plugins: [
      Unimport.vite({
        presets: ['vue'],
        imports: shimNames.map(name => ({ name, from: shim })),
        // Auto-imported composables, minus the ones the shim replaces (useApiFetch, useAnalytics...).
        dirs: [
          'composables', 'stores',
          'features/tour/composables', 'features/tour/store',
          'features/viewer/composables',
          'features/hotspot/composables', 'features/hotspot/store',
        ].flatMap((d) => {
          const abs = path.join(root, d)
          if (!fs.existsSync(abs)) return []
          return fs.readdirSync(abs)
            .filter(f => /\.ts$/.test(f) && !shimNames.includes(f.replace(/\.ts$/, '')))
            .map(f => slash(path.join(abs, f)))
        }),
        addons: { vueTemplate: true },
      } as any),
      vue(),
      nuxtComponents(),
      publicPaths(),
      thirdPartyNotices(version),
    ],
    build: {
      outDir: process.env.VO_PLAYER_OUT || path.join(here, 'dist'),
      emptyOutDir: true,
      target: 'es2020',
      cssCodeSplit: false,
      sourcemap: false,
      reportCompressedSize: false,
      chunkSizeWarningLimit: 4000,
      rollupOptions: {
        input: path.join(here, 'src/main.ts'),
        output: {
          entryFileNames: 'viewora-player.js',
          chunkFileNames: 'chunks/[name]-[hash].js',
          assetFileNames: (a: any) => (a.names?.[0] || a.name || '').endsWith('.css') ? 'viewora-player.css' : 'assets/[name]-[hash][extname]',
        },
      },
    },
  }
})

// THIRD-PARTY-NOTICES.txt: every npm package that ends up in the bundle, with its license text,
// plus the vendored and static files (Ed25519 check, fonts, Basis decoder). Clients receive
// copies of this code, and MIT, Apache-2.0 and OFL all ask for their notices to travel with it.
function thirdPartyNotices(version: string): Plugin {
  const read = (f: string) => fs.readFileSync(f, 'utf8').trim()
  const LICENSE_FILES = ['LICENSE', 'LICENSE.md', 'LICENSE.txt', 'LICENCE', 'LICENCE.md', 'license', 'license.md', 'LICENSE-MIT']
  return {
    name: 'vo-third-party-notices',
    apply: 'build',
    generateBundle() {
      const pkgs = new Map<string, { name: string; version: string; license: string; text: string }>()
      for (const id of this.getModuleIds()) {
        const norm = slash(id).split('?')[0]
        const at = norm.lastIndexOf('/node_modules/')
        if (at < 0) continue
        const rest = norm.slice(at + 14).split('/')
        const name = rest[0].startsWith('@') ? `${rest[0]}/${rest[1]}` : rest[0]
        const dir = `${norm.slice(0, at + 14)}${name}`
        if (pkgs.has(dir) || !fs.existsSync(`${dir}/package.json`)) continue
        const pkg = JSON.parse(read(`${dir}/package.json`))
        const file = LICENSE_FILES.map(f => `${dir}/${f}`).find(f => fs.existsSync(f))
        pkgs.set(dir, {
          name: pkg.name ?? name,
          version: pkg.version ?? '',
          license: typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'see package'),
          text: file ? read(file) : `No license file in the package. Declared license: ${pkg.license ?? 'unknown'}.`,
        })
      }
      const list = [...pkgs.values()].sort((a, b) => a.name.localeCompare(b.name))
      const lic = (f: string) => read(path.join(here, 'vendor/licenses', f))
      const NL = String.fromCharCode(10)
      const sections = [
        ...list.map(p => `${p.name} ${p.version} (${p.license})${NL}${NL}${p.text}`),
        `@noble/ed25519 2.3.0 (MIT), vendored in player/vendor${NL}${NL}${read(path.join(here, 'vendor/noble-ed25519.LICENSE'))}`,
        `Inter font (SIL Open Font License 1.1), files assets/Inter-*.woff2${NL}${NL}${lic('Inter-OFL.txt')}`,
        `Outfit font (SIL Open Font License 1.1), files assets/Outfit-*.woff2${NL}${NL}${lic('Outfit-OFL.txt')}`,
        `Basis Universal transcoder (Apache-2.0), files static/basis/*, by Binomial LLC, https://github.com/BinomialLLC/basis_universal${NL}${NL}${lic('Apache-2.0.txt')}`,
      ]
      const head = [
        `Third-party software in the Viewora tour player ${version}`,
        'The Viewora player itself is licensed to you under your Viewora self-hosting license.',
        'The components below keep their own licenses.',
        '',
        `Components: ${list.map(p => p.name).join(', ')}, @noble/ed25519, Inter, Outfit, Basis Universal.`,
      ].join(NL)
      const rule = NL + NL + '='.repeat(78) + NL + NL
      this.emitFile({ type: 'asset', fileName: 'THIRD-PARTY-NOTICES.txt', source: [head, ...sections].join(rule) + NL })
    },
  }
}
