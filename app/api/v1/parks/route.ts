import { getSiteIndex } from '@/lib/queries'
import { handle, ok } from '@/lib/api-v1'

export const dynamic = 'force-dynamic'

export function GET() {
  return handle(async () => {
    const { parks } = await getSiteIndex()
    return ok({
      parks: parks.map((p) => ({
        park_code: p.code,
        name: p.name,
        designation: p.designation,
        designation_group: p.group,
        current_alerts: p.activeAlerts,
        last_change_seen_at: p.lastChangeAt,
      })),
    })
  })
}
