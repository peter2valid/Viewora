// Loads Kiswahili for the quote pages before they render, on the server and
// again on the phone before hydration, so both show the same words. Other
// pages never touch it.
export default defineNuxtPlugin(async () => {
  const path = useRequestURL().pathname
  if (!/^\/(quote|q|deliver)(\/|$)/.test(path)) return
  const { lang } = useQuoteLang()
  if (lang.value === 'sw') await loadQuoteSw()
})
