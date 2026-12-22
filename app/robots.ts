import type { MetadataRoute } from 'next'
import { SITE_URL } from '@/lib/site'

export default function robots(): MetadataRoute.Robots {
  return {
    // Filtered, paged and by-date views are already noindex, and there are
    // practically endless combinations of them for a crawler to walk through.
    rules: [{ userAgent: '*', allow: '/', disallow: ['/api/', '/changes?', '/search?', '/parks/*/on/'] }],
    sitemap: `${SITE_URL}/sitemap.xml`,
    host: SITE_URL,
  }
}
