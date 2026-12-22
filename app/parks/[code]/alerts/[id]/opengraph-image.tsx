import { ogCard, OG_SIZE } from '@/lib/og'
import { getAlert } from '@/lib/queries'
import { formatNpsDate } from '@/lib/time'
import { firstNpsDay, postedDay } from '@/lib/timeline'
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
  const edits = alert.versions.length - 1
  return ogCard({
    title: alert.current.title,
    lines: [
      park.name,
      `Posted ${formatNpsDate(postedDay(alert.firstSeenAt, firstNpsDay(alert)))}${edits > 0 ? `, reworded ${edits === 1 ? 'once' : `${edits} times`}` : ''}`,
    ],
  })
}
