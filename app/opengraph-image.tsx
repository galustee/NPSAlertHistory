import { ogCard, OG_SIZE } from '@/lib/og'

export const alt = 'Landlog: Historical archive of National Park Service alerts'
export const size = OG_SIZE
export const contentType = 'image/png'

export default function Image() {
  return ogCard({ title: 'National Park alerts', facts: 'Historical archive recorded since Jan 2, 2026' })
}
