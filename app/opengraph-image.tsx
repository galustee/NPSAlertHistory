import { ogCard, OG_SIZE } from '@/lib/og'

export const alt = 'Landlog: Historical archive of National Park Service alerts'
export const size = OG_SIZE
export const contentType = 'image/png'

export default function Image() {
  return ogCard({ title: 'Landlog', lines: ['Alerts posted by the', 'National Park Service', 'since January 2, 2026'] })
}
