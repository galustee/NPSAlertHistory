import { ogCard, OG_SIZE } from '@/lib/og'
import { getAlert } from '@/lib/queries'
import { formatInstantDay } from '@/lib/time'
import { alertIdSchema, parkCodeSchema } from '@/lib/validation'

export const alt = 'NPS alert and its versions on Landlog'
export const size = OG_SIZE
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ code: string; id: string }> }) {
  const { code, id } = await params
  const ok = parkCodeSchema.safeParse(code).success && alertIdSchema.safeParse(id).success
  const data = ok ? await getAlert(code, id) : null
  if (!data) return ogCard({ title: 'Alert not found' })
  const { park, alert } = data
  const n = alert.versions.length
  return ogCard({
    kicker: park.name,
    title: alert.current.title,
    facts: `${n} ${n === 1 ? 'version' : 'versions'} · first seen ${formatInstantDay(alert.firstSeenAt)}${alert.isActive ? '' : ' · no longer posted'}`,
  })
}
