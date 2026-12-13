import type { Metadata } from 'next'

const title = 'Latest National Park alerts'
const description = 'A live feed of alerts posted and changed across U.S. National Park Service sites.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/feed' },
  openGraph: { title, description, url: '/feed', type: 'website' },
}

export default function FeedLayout({ children }: { children: React.ReactNode }) {
  return children
}
