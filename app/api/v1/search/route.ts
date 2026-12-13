import { searchAlerts } from '@/lib/queries'
import { alertJson, fail, handle, ok } from '@/lib/api-v1'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  return handle(async () => {
    const q = (new URL(request.url).searchParams.get('q') ?? '').replace(/\s+/g, ' ').trim()
    if (q.length < 2 || q.length > 100) return fail(400, 'q must be 2 to 100 characters')
    const hits = await searchAlerts(q)
    return ok({
      query: q,
      total: hits.length,
      results: hits.slice(0, 200).map((h) => ({ ...alertJson(h.parkCode, h.alert, false), park_name: h.parkName, matching_versions: h.matching })),
    })
  })
}
