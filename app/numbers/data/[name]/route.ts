import { INSIGHT_FILES, insightCsv, type InsightFile } from '@/lib/insights-data'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  const { name } = await params
  const file = name.replace(/\.csv$/, '') as InsightFile
  if (!INSIGHT_FILES.includes(file)) return new Response('Not found', { status: 404 })
  const body = await insightCsv(file, new Date().toISOString())
  return new Response(body, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `inline; filename="landlog-${file}.csv"`,
      'Cache-Control': 'public, s-maxage=300, stale-while-revalidate=600',
      'Access-Control-Allow-Origin': '*',
    },
  })
}
