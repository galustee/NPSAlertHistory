import { getChanges, getSiteIndex } from '@/lib/queries'
import { filtersToQuery, parseChangeFilters, CATEGORY_NAMES } from '@/lib/filters'
import { FEED_HEADERS, feedTitle, renderRss } from '@/lib/feeds'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  const filters = { ...parseChangeFilters(new URL(request.url).searchParams), before: undefined }
  const [{ changes }, { parks }] = await Promise.all([getChanges(filters, 50), getSiteIndex()])
  const label = filters.park
    ? parks.find((p) => p.code === filters.park)?.name
    : filters.category
      ? CATEGORY_NAMES[filters.category]
      : undefined
  const query = filtersToQuery(filters)
  const body = renderRss(changes, {
    title: feedTitle(label),
    selfUrl: `${SITE_URL}/feeds/changes.xml${query}`,
    pageUrl: `${SITE_URL}/changes${query}`,
  })
  return new Response(body, { headers: { ...FEED_HEADERS, 'Content-Type': 'application/rss+xml; charset=utf-8' } })
}
