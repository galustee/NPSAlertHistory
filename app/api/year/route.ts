import { NextResponse } from 'next/server'
import { placeName } from '@/lib/park-names'
import { getSiteIndex } from '@/lib/queries'
import { postedByDay, type YearTitles } from '@/lib/year'

export const dynamic = 'force-dynamic'

/** Park and title of every alert on the year chart, fetched only when someone points at it. */
export async function GET() {
  const { alerts } = await getSiteIndex()
  const titles: YearTitles = {}
  for (const [day, list] of postedByDay(alerts)) titles[day] = list.map((a) => [placeName(a.parkName), a.title])
  return NextResponse.json(titles, { headers: { 'Cache-Control': 'public, max-age=300, s-maxage=300' } })
}
