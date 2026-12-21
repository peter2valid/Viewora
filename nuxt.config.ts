import { defineNuxtConfig } from 'nuxt/config'
import { fileURLToPath } from 'node:url'

// Vercel preview deployments use a `*.vercel.app` host but still set
// NODE_ENV=production. A `.viewora.software` cookie cannot be created on that
// host, which prevents Supabase from retaining the PKCE verifier required to
// exchange a confirmation or OAuth code. Share cookies only on the real
// production deployment; previews and local development keep host-only cookies.
const useSharedVieworaAuthCookie =
  process.env.NODE_ENV !== 'development' && process.env.VERCEL_ENV !== 'preview'

// Screens in tours (shared/screens): YouTube, Vimeo and Google Maps frames,
// their stills, and Vimeo's oEmbed (for its still). The API only saves these hosts.
const SCREEN_FRAME_SRC = 'https://www.youtube.com https://youtube.com https://www.youtube-nocookie.com https://player.vimeo.com https://www.google.com https://maps.google.com'
const SCREEN_IMG_SRC = 'https://i.ytimg.com https://i.vimeocdn.com'
const SCREEN_CONNECT_SRC = 'https://vimeo.com'

export default defineNuxtConfig({
  css: ['@/assets/css/main.css'],

  modules: [
    '@nuxt/image',
    '@nuxtjs/google-fonts',
    '@nuxtjs/supabase',
    '@pinia/nuxt',
    '@nuxtjs/tailwindcss',
  ],

  image: {
    // Resize through Cloudflare Images transformations on the media zone (free
    // allowance, see providers/mediaCdn.ts). Vercel's optimizer is not used: its
    // Hobby quota ran out (402 OPTIMIZED_IMAGE_REQUEST_PAYMENT_REQUIRED) and every
    // uncached image — e.g. each thumbnail moved by a re-tile — failed, leaving
    // the 360 viewer black. NUXT_IMAGE_PROVIDER=none serves originals unresized.
    provider: process.env.NUXT_IMAGE_PROVIDER || 'mediaCdn',
    providers: {
      mediaCdn: {
        provider: '~/providers/mediaCdn.ts',
        options: { baseURL: 'https://media.viewora.software' },
      },
    },
    // Allow Nuxt IPX to fetch and resize images from Cloudflare R2.
    // The public bucket domain is either the custom MEDIA_DOMAIN or the default
    // r2.dev subdomain. Wildcard subdomains are matched by the *.r2.dev entry.
    domains: ['r2.dev', '*.r2.dev', 'media.viewora.software'],
    // Raise the default IPX size limit — panorama thumbnails are 2048×1024
    ipx: { maxAge: 3600 },
    // Allowed output widths. On Vercel this list is the optimizer's whitelist
    // (any other width → 400) and the provider rounds requests up to it, so
    // small images (logo 80px, dock 108px) get small files instead of 640px.
    screens: {
      thumb: 160,
      xs: 320,
      sm: 640,
      md: 768,
      lg: 1024,
      xl: 1280,
      '2xl': 1536,
    },
  },

  runtimeConfig: {
    // Server-only API base URL used by Nitro proxy route /api/**
    apiBaseUrl: process.env.NUXT_API_BASE_URL || process.env.NUXT_PUBLIC_API_BASE_URL || '',
    public: {
      // Empty string = same-origin Nitro routes (/api/*).
      // Set NUXT_PUBLIC_API_BASE_URL to an external Fastify URL only when
      // a dedicated backend is deployed (e.g. https://api.viewora.software).
      apiBaseUrl: process.env.NUXT_PUBLIC_API_BASE_URL || '',
      appUrl: process.env.NUXT_PUBLIC_APP_URL || 'https://app.viewora.software',
      marketingUrl: process.env.NUXT_PUBLIC_MARKETING_URL || 'https://viewora.software',
      // Staff WhatsApp the quote form links to for help and booking (digits only)
      quoteWhatsapp: process.env.NUXT_PUBLIC_QUOTE_WHATSAPP || '254117537025',
      posthogKey: process.env.NUXT_PUBLIC_POSTHOG_KEY || '',
      sentryDsn: process.env.NUXT_PUBLIC_SENTRY_DSN || '',
      gaMeasurementId: process.env.NUXT_PUBLIC_GA_MEASUREMENT_ID || '',
      // Quote engine feature flag: off unless NUXT_PUBLIC_QUOTE_ENGINE=1
      quoteEngine: process.env.NUXT_PUBLIC_QUOTE_ENGINE === '1',
      // A/B test: ask for WhatsApp first (control) or after the extras. Off unless set
      quoteAbContact: process.env.NUXT_PUBLIC_QUOTE_AB_CONTACT === '1',
      // Self-hosted tour downloads (pages/app/self-hosting.vue): off unless NUXT_PUBLIC_SELF_HOST=1
      selfHost: process.env.NUXT_PUBLIC_SELF_HOST === '1',
      // 3D floor map (editor tab + viewer button): off unless NUXT_PUBLIC_MAP3D=1.
      // The backend also needs FEATURE_MAP3D=1 to put the map in public tours.
      map3d: process.env.NUXT_PUBLIC_MAP3D === '1',
    },
  },

  supabase: {
    url: process.env.SUPABASE_URL,
    key: process.env.SUPABASE_KEY,
    types: '~/types/database.types.ts',
    // The module's own global "auth-redirect" middleware checks
    // useSupabaseSession() synchronously with no fallback, and — because
    // it's global — runs before our per-page `middleware: 'auth'`
    // (middleware/auth.ts), which does the same check but falls back to
    // an async getSession() read from cookies when the reactive state
    // hasn't hydrated yet. Every /app/** page already declares
    // `middleware: 'auth'`, so the module's redirect is redundant, and
    // it was the one winning that race — sending logged-in users to
    // /login on client-side navigation shortly after page load, before
    // onAuthStateChange had fired. Disabling it here leaves auth.ts as
    // the sole (and more reliable) guard.
    redirect: false,
    redirectOptions: {
      login: '/login',
      callback: '/confirm',
      include: ['/app/**'],
      exclude: [],
      cookieRedirect: false,
    },
    // Without an explicit domain, the auth cookie the module already sets
    // (useSsrCookies defaults to true) is scoped to whichever single host
    // set it — sign in on app.viewora.software and view.viewora.software
    // never sees the session, appearing "signed out" there (isOwner checks,
    // the Edit button, etc. all silently fail). A leading dot shares the
    // cookie across every viewora.software subdomain. Guarded to production
    // only. Vercel preview hosts also cannot set that domain, so they use a
    // secure host-only cookie. Localhost keeps its non-secure variant.
    cookieOptions: useSharedVieworaAuthCookie
      ? { domain: '.viewora.software', maxAge: 60 * 60 * 8, sameSite: 'lax', secure: true }
      : { maxAge: 60 * 60 * 8, sameSite: 'lax', secure: process.env.NODE_ENV !== 'development' },
  },

  googleFonts: {
    families: {
      Inter: [400, 500, 600, 700],
      Outfit: [600, 700],
    },
    display: 'swap',
    prefetch: true,
    preconnect: true,
    download: true,
  },

  routeRules: {
    // Quote engine (behind NUXT_PUBLIC_QUOTE_ENGINE) — never indexed while in build
    '/quote/**': { headers: { 'X-Robots-Tag': 'noindex, nofollow' } },
    // Auth pages
    '/login': { ssr: false },
    '/register': { ssr: false },
    '/reset-password': { ssr: false },
    '/confirm': { ssr: false },
    // Public tour pages — SSR for fast first paint + Vercel edge caching.
    // Kept short: the tour data is baked into this HTML, so an owner's edits
    // (scenes, hotspots) show at most ~1 min late. Listing details are also
    // refreshed client-side on load (pages/p/[slug].vue).
    '/p/**': { ssr: true, headers: {
      'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=30',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com https://extension-cdn.getdirecto.com https://app.viewora.software ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co https://*.r2.cloudflarestorage.com ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // Buyer-facing browse surface (view.viewora.software — not yet DNS-wired,
    // see VIEWORA_2_PRODUCT_SPEC.md). SSR + edge caching, same posture as
    // /p/** and /demo/** below since it's public, unauthenticated content.
    '/view/**': { ssr: true, headers: {
      'Cache-Control': 'public, s-maxage=60, stale-while-revalidate=120',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // Public demo/marketing pages (e.g. tst.viewora.software) — SSR + edge caching
    '/demo/**': { ssr: true, headers: {
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com https://app.viewora.software ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co https://*.r2.cloudflarestorage.com ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // Embed pages — intentionally cross-origin embeddable, no X-Frame-Options
    // Host-site helper script (fullscreen for iframes). Short cache so fixes roll out within a day.
    '/embed.js': { headers: {
      'Cache-Control': 'public, max-age=3600, s-maxage=86400',
      'Content-Type': 'application/javascript; charset=utf-8',
      'X-Content-Type-Options': 'nosniff',
    }},
    '/embed/**': { ssr: true, headers: {
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://api.viewora.software https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com https://app.viewora.software ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co https://*.r2.cloudflarestorage.com ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // /spin/<slug> is the embed page under another address (Share > Spin only): same rules.
    '/spin/**': { ssr: true, headers: {
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=60',
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://api.viewora.software https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com https://app.viewora.software ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co https://*.r2.cloudflarestorage.com ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // App dashboard — client-side only (auth-protected, user-specific data)
    // NOTE: connect-src below includes open.er-api.com for the display-only
    // currency conversion on /app/billing (useCurrencyDisplay.ts) — it
    // degrades gracefully to a static rate table if this is ever removed,
    // but the live rate fetch would otherwise be silently CSP-blocked.
    '/app/**': { ssr: false, headers: {
      'Cache-Control': 'no-store',
      'X-Frame-Options': 'DENY',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'strict-origin-when-cross-origin',
      'Content-Security-Policy': [
        "default-src 'self' https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software",
        "script-src 'self' 'unsafe-inline' 'unsafe-eval' https://www.googletagmanager.com https://app.posthog.com https://us.posthog.com",
        "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
        "font-src 'self' https://fonts.gstatic.com",
        `img-src 'self' data: blob: https://media.viewora.software https://*.r2.dev https://r2.dev https://www.google-analytics.com https://www.googletagmanager.com https://*.supabase.co https://*.googleusercontent.com https://extension-cdn.getdirecto.com https://app.viewora.software ${SCREEN_IMG_SRC}`,
        `connect-src 'self' blob: https://jtezuupnjncguzrpacap.supabase.co https://api.viewora.software https://media.viewora.software https://www.google-analytics.com https://app.posthog.com https://us.posthog.com wss://jtezuupnjncguzrpacap.supabase.co https://*.r2.cloudflarestorage.com https://open.er-api.com ${SCREEN_CONNECT_SRC}`,
        `frame-src 'self' ${SCREEN_FRAME_SRC}`,
        "media-src 'self' blob: https://media.viewora.software https://*.r2.dev", // recorded journey voices (▶ in the editor)
        "worker-src 'self' blob:",
        "upgrade-insecure-requests",
      ].join('; '),
    }},
    // API — no caching for authenticated data
    '/api/**': { headers: { 'Cache-Control': 'private, no-store, must-revalidate' } },
    // PostHog proxy — never cache, always pass through to Nitro server handler
    '/ingest/**': { cache: false },
    // The car finder for video spins (MediaPipe WebAssembly + model). File names carry the version,
    // so a year's cache is safe: an owner downloads it once.
    '/mediapipe/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
    // Object Spotlight data (shared/spotlight), fetched only when its scene opens.
    // Same names on every deploy, so an hour in the browser; Vercel's edge copy
    // is replaced on each deploy. The voices carry a content hash: kept for good.
    '/spotlight/**': { headers: { 'Cache-Control': 'public, max-age=3600, s-maxage=86400' } },
    '/spotlight/voice/**': { headers: { 'Cache-Control': 'public, max-age=31536000, immutable' } },
  },

  nitro: {
    prerender: {
      failOnError: false,
    },
    // Served from our own site (not a third-party CDN): copied from the installed package at build
    // time, so the WebAssembly always matches the JS that loads it. See shared/utils/carDetector.ts.
    publicAssets: [{
      dir: fileURLToPath(new URL('./node_modules/@mediapipe/tasks-vision/wasm', import.meta.url)),
      baseURL: '/mediapipe/wasm-0.10.14',
      maxAge: 60 * 60 * 24 * 365,
    }],
  },

  experimental: {
    payloadExtraction: true,
    renderJsonPayloads: true,
  },

  build: {
    transpile: [
      '@photo-sphere-viewer/core',
      '@photo-sphere-viewer/markers-plugin',
      '@photo-sphere-viewer/compass-plugin',
      '@photo-sphere-viewer/gyroscope-plugin',
      '@photo-sphere-viewer/equirectangular-tiles-adapter',
    ],
  },

  components: [
    { path: '~/components', pathPrefix: true },
    { path: '~/features/tour/components', pathPrefix: false },
    { path: '~/features/editor/components', pathPrefix: false },
    { path: '~/features/viewer/panorama', pathPrefix: false },
    { path: '~/features/viewer/car', pathPrefix: false },
    { path: '~/features/viewer/overlay', pathPrefix: false },
  ],

  imports: {
    dirs: [
      'composables',
      'stores',
      'features/tour/composables',
      'features/tour/store',
      'features/editor/composables',
      'features/editor/store',
      'features/viewer/composables',
      'features/hotspot/composables',
      'features/hotspot/store',
    ],
  },

  vite: {
    build: {
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks: {
            'vendor-supabase': ['@supabase/supabase-js'],
            'vendor-psv': [
              '@photo-sphere-viewer/core',
              '@photo-sphere-viewer/markers-plugin',
              '@photo-sphere-viewer/compass-plugin',
              '@photo-sphere-viewer/gyroscope-plugin',
              '@photo-sphere-viewer/equirectangular-tiles-adapter',
            ],
          },
        },
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: 'en' },
      title: 'Dashboard | Viewora',
      meta: [
        { charset: 'utf-8' },
        {
          name: 'viewport',
          // viewport-fit=cover: iOS/Android extend viewport into safe areas (notch, home bar)
          // interactive-widget=resizes-visual: Android Chrome 108+ — virtual keyboard
          //   overlays content instead of resizing the viewport, preventing layout jumps
          //   when the keyboard appears inside the panorama viewer
          content: 'width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-visual',
        },
        { name: 'robots', content: 'noindex' },
        { name: 'google-site-verification', content: 'f0go63OSeXW0jaswGI3YnyY8PPfrqKsXcumk-bqfqCk' },
      ],
      link: [
        { rel: 'dns-prefetch', href: 'https://fonts.googleapis.com' },
        { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
        // Favicons: same set as viewora.software, swapped for light/dark browser themes
        { rel: 'icon', type: 'image/x-icon', href: '/favicon-light.ico', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-light-32.png', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', type: 'image/png', sizes: '512x512', href: '/favicon-light-512.png', media: '(prefers-color-scheme: light)' },
        { rel: 'icon', type: 'image/x-icon', href: '/favicon-dark.ico', media: '(prefers-color-scheme: dark)' },
        { rel: 'icon', type: 'image/png', sizes: '32x32', href: '/favicon-dark-32.png', media: '(prefers-color-scheme: dark)' },
        { rel: 'icon', type: 'image/png', sizes: '512x512', href: '/favicon-dark-512.png', media: '(prefers-color-scheme: dark)' },
        { rel: 'icon', type: 'image/x-icon', href: '/favicon-light.ico' },
        { rel: 'apple-touch-icon', sizes: '180x180', href: '/favicon-light-180.png' },
      ],
    },
  },
})
