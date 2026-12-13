import type { Metadata } from 'next'
import { supabase } from '@/lib/supabase'
import { parkCodeSchema } from '@/lib/validation'

// Server-side metadata for the (client-rendered) park page, so each park has
// its own title, description and canonical URL instead of the site default.
export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>
}): Promise<Metadata> {
  const { code } = await params
  if (!parkCodeSchema.safeParse(code).success) {
    return { title: 'Park not found', robots: { index: false } }
  }

  const { data: park } = await supabase
    .from('parks')
    .select('name, designation')
    .eq('park_code', code)
    .maybeSingle()

  const name = park?.name ?? code.toUpperCase()
  const title = `${name} alert history`
  const description = `Every National Park Service alert posted for ${name}: closures, cautions and conditions, with the full history of how each alert changed.`

  return {
    title,
    description,
    alternates: { canonical: `/parks/${code}` },
    openGraph: { title, description, url: `/parks/${code}`, type: 'website' },
  }
}

export default function ParkLayout({ children }: { children: React.ReactNode }) {
  return children
}
