import { notFound, redirect } from 'next/navigation'
import { isValidDay } from '@/lib/timeline'
import { parkCodeSchema } from '@/lib/validation'

/** Turns the date lookup form (?from=&to=) into a linkable date URL. */
export default async function DateLookupRedirect({
  params,
  searchParams,
}: {
  params: Promise<{ code: string }>
  searchParams: Promise<{ from?: string; to?: string }>
}) {
  const [{ code }, { from, to }] = await Promise.all([params, searchParams])
  if (!parkCodeSchema.safeParse(code).success) notFound()
  if (!from || !isValidDay(from)) redirect(`/parks/${code}#lookup-heading`)
  const until = to && isValidDay(to) && to > from ? `?until=${to}` : ''
  redirect(`/parks/${code}/on/${from}${until}`)
}
