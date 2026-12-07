// Strings for the quote engine. One JSON file per locale, no i18n dependency
// for one feature. English is bundled; Kiswahili is a separate chunk that is
// only downloaded when someone picks it, so the English form stays small on
// slow mobile data.
//
// The language comes from ?lang=sw (links in Swahili posts), then the
// visitor's earlier choice (a cookie), else English. plugins/quote-lang.ts
// loads Kiswahili before the page renders, so server and phone agree.
import { computed, shallowRef } from 'vue'
import en from '~/locales/quote.en.json'

export type QuoteLang = 'en' | 'sw'
export const QUOTE_LANGS: readonly QuoteLang[] = ['en', 'sw']
const COOKIE = 'vo_quote_lang'

// The same text for every visitor, so one copy per process is fine
const sw = shallowRef<unknown>(null)
// Price line names by rate item key, with the English each one replaces
const swItems = shallowRef<Record<string, { en: string; sw: string }> | null>(null)

export async function loadQuoteSw(): Promise<void> {
  if (sw.value && swItems.value) return
  const [strings, items] = await Promise.all([import('~/locales/quote.sw.json'), import('~/locales/quote-items.sw.json')])
  sw.value = strings.default
  swItems.value = items.default as Record<string, { en: string; sw: string }>
}
const swByEnglish = computed(() => swItems.value ? new Map(Object.values(swItems.value).map(i => [i.en, i.sw])) : null)

const isLang = (v: unknown): v is QuoteLang => typeof v === 'string' && (QUOTE_LANGS as readonly string[]).includes(v)

/** The quote pages' language, shared by every page and component. */
export function useQuoteLang() {
  const cookie = useCookie<string | null>(COOKIE, { maxAge: 60 * 60 * 24 * 365, sameSite: 'lax', path: '/' })
  const lang = useState<QuoteLang>('quote-lang', () => {
    const fromLink = useRequestURL().searchParams.get('lang')
    if (isLang(fromLink)) return fromLink
    return isLang(cookie.value) ? cookie.value : 'en'
  })
  async function setLang(next: QuoteLang) {
    if (next === 'sw') await loadQuoteSw()
    lang.value = next
    cookie.value = next
  }
  return { lang, setLang }
}

function lookup(tree: unknown, path: string): string | undefined {
  const value = path.split('.').reduce<any>((node, part) => node?.[part], tree)
  return typeof value === 'string' ? value : undefined
}

export function useQuoteStrings() {
  const { lang } = useQuoteLang()
  // Reads lang inside t(), so text re-renders when the visitor switches
  const t = (key: string, params: Record<string, string | number> = {}) => {
    const tree = lang.value === 'sw' ? sw.value : en
    const template = lookup(tree, key) ?? lookup(en, key) ?? key
    return template.replace(/\{(\w+)\}/g, (_, name) => String(params[name] ?? `{${name}}`))
  }
  // Dates follow the language: "7 Desemba 2026" in Kiswahili
  const dateLocale = () => (lang.value === 'sw' ? 'sw-KE' : 'en-KE')
  // A price line in the visitor's language, but only while it still has the
  // rate table's standard wording: a line staff typed or edited, or one whose
  // English has since changed, shows exactly as written.
  // The client's quote page has no rate keys (kept private), so it matches the standard English wording.
  const lineLabel = (line: { key?: string | null; label: string }) => {
    if (lang.value !== 'sw' || !swItems.value) return line.label
    const hit = line.key ? swItems.value[line.key] : undefined
    if (hit) return hit.en === line.label ? hit.sw : line.label
    return swByEnglish.value?.get(line.label) ?? line.label
  }
  return { t, lang, dateLocale, lineLabel }
}

// Money arrives as integers: whole KES, or USD cents.
export function formatMoney(amount: number, currency: 'KES' | 'USD' = 'KES'): string {
  if (amount < 0) return `−${formatMoney(-amount, currency)}`   // discounts: −KES 7,020
  if (currency === 'USD') {
    return `USD\u00a0${(amount / 100).toLocaleString('en-KE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  }
  // A no-break space keeps "KES" with its number when a line wraps
  return `KES\u00a0${amount.toLocaleString('en-KE', { maximumFractionDigits: 0 })}`
}
