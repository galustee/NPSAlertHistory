import { ogCard, OG_SIZE } from '@/lib/og'
import { placeName, unitKind } from '@/lib/park-names'
import { getPark } from '@/lib/queries'
import { parkCodeSchema } from '@/lib/validation'

export const alt = 'Park alert history on Landlog'
export const size = OG_SIZE
export const contentType = 'image/png'

export default async function Image({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const data = parkCodeSchema.safeParse(code).success ? await getPark(code) : null
  if (!data) return ogCard({ title: 'Park not found' })
  const { park, current, past } = data
  return ogCard({
    title: placeName(park.name),
    lines: [unitKind(park.name, park.designation) ?? '', `${current.length} alerts up now, ${current.length + past.length} since January 2, 2026`].filter(Boolean),
  })
}
