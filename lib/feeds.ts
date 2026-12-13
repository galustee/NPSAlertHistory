// RSS 2.0 and JSON Feed 1.1 renderings of the change feed.

import type { ChangeWithPark } from '@/lib/queries'
import { alertPath } from '@/lib/paths'
import { SITE_NAME, SITE_URL } from '@/lib/site'

export const FEED_HEADERS = {
  'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
  'Access-Control-Allow-Origin': '*',
}

function xml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;')
    // Strip characters XML 1.0 does not allow.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
}

function itemTitle(c: ChangeWithPark): string {
  return `${c.kind === 'posted' ? 'Posted' : 'Edited'}: ${c.row.title} (${c.park.name})`
}

function itemUrl(c: ChangeWithPark): string {
  return SITE_URL + alertPath(c.park.code, c.row.nps_alert_id)
}

export function feedTitle(label?: string): string {
  return label ? `${SITE_NAME}: ${label} alert changes` : `${SITE_NAME}: National Park alert changes`
}

export function renderRss(changes: ChangeWithPark[], opts: { title: string; selfUrl: string; pageUrl: string }): string {
  const items = changes
    .map(
      (c) => `    <item>
      <title>${xml(itemTitle(c))}</title>
      <link>${xml(itemUrl(c))}</link>
      <guid isPermaLink="false">landlog-change-${xml(c.row.id)}</guid>
      <pubDate>${new Date(c.row.fetched_at).toUTCString()}</pubDate>
      ${c.row.category ? `<category>${xml(c.row.category)}</category>` : ''}
      <description>${xml(c.row.description ?? '')}</description>
    </item>`
    )
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${xml(opts.title)}</title>
    <link>${xml(opts.pageUrl)}</link>
    <atom:link href="${xml(opts.selfUrl)}" rel="self" type="application/rss+xml"/>
    <description>National Park Service alerts posted or edited, as recorded by Landlog. Not affiliated with NPS.</description>
    <language>en-us</language>
    <ttl>15</ttl>
${items}
  </channel>
</rss>
`
}

export function renderJsonFeed(changes: ChangeWithPark[], opts: { title: string; selfUrl: string; pageUrl: string }) {
  return {
    version: 'https://jsonfeed.org/version/1.1',
    title: opts.title,
    home_page_url: opts.pageUrl,
    feed_url: opts.selfUrl,
    description: 'National Park Service alerts posted or edited, as recorded by Landlog. Not affiliated with NPS.',
    language: 'en-US',
    items: changes.map((c) => ({
      id: `landlog-change-${c.row.id}`,
      url: itemUrl(c),
      title: itemTitle(c),
      content_text: c.row.description ?? '',
      date_published: new Date(c.row.fetched_at).toISOString(),
      tags: [c.kind, c.row.category, c.park.code].filter(Boolean),
      _landlog: {
        kind: c.kind,
        park_code: c.park.code,
        park_name: c.park.name,
        nps_alert_id: c.row.nps_alert_id,
        category: c.row.category,
        nps_date: c.row.last_updated_by_nps ? c.row.last_updated_by_nps.slice(0, 10) : null,
      },
    })),
  }
}
