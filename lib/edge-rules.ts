// Rules Vercel applies before any page code runs, used by next.config.ts.
//
// The free plan allows 4 hours of function CPU per 30 days, and Vercel pauses
// the whole site when it runs out (it did on Dec 22, 2026). Crawlers send most
// of the traffic, so these keep them from running page code more than needed.

/** Pages whose HTML is the same for every visitor. */
const CACHED_PAGES = ['/', '/changes', '/parks', '/parks/:path*', '/search', '/trends', '/sitemap.xml']

/** Fresh for 15 minutes (the poll interval), then refreshed in the background for up to an hour. */
export const PAGE_CACHE = 'max-age=900, stale-while-revalidate=3600'

export const cacheHeaders = CACHED_PAGES.map((source) => ({
  source,
  headers: [{ key: 'Vercel-CDN-Cache-Control', value: PAGE_CACHE }],
}))

/** Matched against the whole User-Agent header. */
export const CRAWLER_UA = '.*(?:[Bb]ot\\b|[Cc]rawler|[Ss]pider|meta-externalagent).*'
/** Fetch one page to draw a link preview when a person shares it. */
export const LINK_PREVIEW_UA = '.*(?:Twitterbot|Slackbot|Discordbot|LinkedInBot|TelegramBot|facebookexternalhit).*'

const FILTERED_VIEWS: { source: string; params: string[] }[] = [
  { source: '/changes', params: ['category', 'type', 'park', 'kind', 'q', 'from', 'to', 'before'] },
  { source: '/search', params: ['q', 'status', 'category', 'month'] },
]

const crawlersOnly = (source: string, query?: string) => ({
  source,
  has: [
    { type: 'header' as const, key: 'user-agent', value: CRAWLER_UA },
    ...(query ? [{ type: 'query' as const, key: query }] : []),
  ],
  missing: [{ type: 'header' as const, key: 'user-agent', value: LINK_PREVIEW_UA }],
  destination: '/robots.txt',
  permanent: false,
})

/**
 * Filtered and by-date views have practically endless URLs. robots.txt already
 * disallows them and they are noindex; crawlers that ask anyway are sent to
 * robots.txt, which is a static file.
 */
export const crawlerRedirects = [
  ...FILTERED_VIEWS.flatMap(({ source, params }) => params.map((p) => crawlersOnly(source, p))),
  crawlersOnly('/parks/:code/on/:rest*'),
]
