import type { MetadataRoute } from 'next'
import { getSiteIndex } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { alertIdSchema, parkCodeSchema } from '@/lib/validation'
import { SITE_URL } from '@/lib/site'

// Rendered per request so builds (CI included) never need database access.
// Crawlers fetch it rarely, and the data behind it is the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { parks, alerts } = await getSiteIndex()

  return [
    { url: `${SITE_URL}/`, changeFrequency: 'hourly', priority: 1 },
    { url: `${SITE_URL}/changes`, changeFrequency: 'hourly', priority: 0.8 },
    { url: `${SITE_URL}/parks`, changeFrequency: 'daily', priority: 0.8 },
    { url: `${SITE_URL}/trends`, changeFrequency: 'daily', priority: 0.7 },
    { url: `${SITE_URL}/data`, changeFrequency: 'monthly', priority: 0.5 },
    ...parks
      .filter((park) => parkCodeSchema.safeParse(park.code).success)
      .map((park) => ({
        url: SITE_URL + parkPath(park.code),
        changeFrequency: 'daily' as const,
        priority: 0.6,
      })),
    ...alerts
      .filter((a) => parkCodeSchema.safeParse(a.parkCode).success && alertIdSchema.safeParse(a.npsAlertId).success)
      .map((a) => ({
        url: SITE_URL + alertPath(a.parkCode, a.npsAlertId, a.title),
        lastModified: a.latestSeenAt,
        changeFrequency: (a.isActive ? 'daily' : 'yearly') as 'daily' | 'yearly',
        priority: 0.5,
      })),
  ]
}
