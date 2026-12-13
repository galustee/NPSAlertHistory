import { getChanges } from '@/lib/queries'
import { changeJson, handle, ok } from '@/lib/api-v1'
import { filtersToQuery, parseChangeFilters } from '@/lib/filters'
import { SITE_URL } from '@/lib/site'

export const dynamic = 'force-dynamic'

export function GET(request: Request) {
  return handle(async () => {
    const params = new URL(request.url).searchParams
    const filters = parseChangeFilters(params)
    const limit = Math.min(Math.max(Number.parseInt(params.get('limit') ?? '50', 10) || 50, 1), 200)
    const { changes, nextBefore } = await getChanges(filters, limit)
    return ok({
      changes: changes.map(changeJson),
      next: nextBefore ? `${SITE_URL}/api/v1/changes${filtersToQuery({ ...filters, before: nextBefore })}&limit=${limit}` : null,
    })
  })
}
