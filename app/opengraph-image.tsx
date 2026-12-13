import { ogCard, OG_SIZE } from '@/lib/og'

export const alt = 'Landlog: National Park alerts, every version recorded'
export const size = OG_SIZE
export const contentType = 'image/png'

export default function Image() {
  return ogCard({ title: 'National Park alerts', facts: 'Every version recorded since Jan 3, 2026' })
}
