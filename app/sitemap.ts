import type { MetadataRoute } from 'next'
import { supabase } from '@/lib/supabase'
import { fetchAllRows } from '@/lib/supabase-paging'
import { parkCodeSchema } from '@/lib/validation'
import { SITE_URL } from '@/lib/site'

// Rendered per request so builds (CI included) never need database access.
// Crawlers fetch it rarely, so the cost is negligible.
export const dynamic = 'force-dynamic'

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const parks = await fetchAllRows<{ park_code: string }>((from, to) =>
    supabase.from('parks').select('park_code').order('park_code').range(from, to)
  )

  return [
    { url: `${SITE_URL}/`, changeFrequency: 'hourly', priority: 1 },
    { url: `${SITE_URL}/feed`, changeFrequency: 'hourly', priority: 0.8 },
    ...parks
      .filter(park => parkCodeSchema.safeParse(park.park_code).success)
      .map(park => ({
        url: `${SITE_URL}/parks/${park.park_code}`,
        changeFrequency: 'daily' as const,
        priority: 0.6,
      })),
  ]
}
