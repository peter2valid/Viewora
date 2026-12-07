// GET /api/quote/config: the quote form's questions and prices, kept here for
// 60 seconds (per language) instead of asking the API on every visit. The
// form page renders on this server and used to wait about a second for the
// API before sending anything to the phone.
//
// Prices change only when staff publish a new rate table, so a minute's delay
// is fine. Stale-while-revalidate: a visitor after the minute still gets the
// kept copy at once while a fresh one is fetched. Errors are never kept, so a
// failed fetch is retried on the next visit. Everything else under /api still
// goes through the plain proxy in ../[...].ts.
export default defineCachedEventHandler(async (event) => {
  const config = useRuntimeConfig()
  const target = ((config.apiBaseUrl as string) || (config.public.apiBaseUrl as string) || '').replace(/\/$/, '')
  if (!target) {
    throw createError({ statusCode: 500, statusMessage: 'API base URL not configured. Set NUXT_API_BASE_URL or NUXT_PUBLIC_API_BASE_URL.' })
  }
  const lang = getQuery(event).lang === 'sw' ? 'sw' : null
  try {
    return await $fetch(`${target}/quote/config`, { query: lang ? { lang } : {}, headers: { accept: 'application/json' } })
  } catch (error: any) {
    throw createError({
      statusCode: error.response?.status || 502,
      statusMessage: error.response?._data?.statusMessage || error.response?._data?.message || 'Could not load the quote form',
      data: error.response?._data,
    })
  }
}, {
  name: 'quote-config',
  maxAge: 60,
  swr: true,
  // Only the language changes the answer; other query strings never split the cache
  getKey: event => (getQuery(event).lang === 'sw' ? 'sw' : 'en'),
})
