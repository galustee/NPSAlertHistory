import { ogCard, OG_SIZE } from '@/lib/og'
import { getPark } from '@/lib/queries'
import { parkCodeSchema } from '@/lib/validation'

export const alt = 'Park alert history on Landlog'
export const size = OG_SIZE
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const data = parkCodeSchema.safeParse(code).success ? await getPark(code) : null
  if (!data) return ogCard({ title: 'Park not found' })
  return ogCard({
    kicker: data.park.designation ?? undefined,
    title: data.park.name,
    facts: `${data.current.length} posted now · ${data.stats.recorded} recorded`,
  })
}
