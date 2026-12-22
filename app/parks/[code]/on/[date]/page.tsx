import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import AlertCard from '@/app/components/AlertCard'
import DateLookupForm from '@/app/components/DateLookupForm'
import { getPark } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { formatDayKey, formatShortDay } from '@/lib/time'
import { firstNpsDay, inEffectDuring, isValidDay, postedDay, RECORD_START_DAY, shiftYears, type InEffect } from '@/lib/timeline'
import { parkCodeSchema } from '@/lib/validation'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const MAX_RANGE_DAYS = 366

type Props = {
  params: Promise<{ code: string; date: string }>
  searchParams: Promise<{ until?: string | string[] }>
}

async function load({ params, searchParams }: Props) {
  const [{ code, date }, sp] = await Promise.all([params, searchParams])
  const untilRaw = Array.isArray(sp.until) ? sp.until[0] : sp.until
  if (!parkCodeSchema.safeParse(code).success || !isValidDay(date)) return null
  let until = untilRaw && isValidDay(untilRaw) && untilRaw > date ? untilRaw : date
  if ((Date.parse(until) - Date.parse(date)) / 86_400_000 > MAX_RANGE_DAYS) until = shiftYears(date, 1)
  const data = await getPark(code)
  return data ? { ...data, from: date, to: until } : null
}

function short(day: string) {
  return formatDayKey(day).replace(/^\w+, /, '')
}

function label(from: string, to: string) {
  return from === to ? short(from) : `${short(from)} to ${short(to)}`
}

export async function generateMetadata(props: Props): Promise<Metadata> {
  const data = await load(props)
  if (!data) return { title: 'Not found', robots: { index: false } }
  const title = `${data.park.name} alerts on ${label(data.from, data.to)}`
  return {
    title,
    description: `Every National Park Service alert posted at ${data.park.name} on ${label(data.from, data.to)}.`,
    alternates: { canonical: `/parks/${data.park.park_code}/on/${data.from}${data.to !== data.from ? `?until=${data.to}` : ''}` },
    robots: { index: false, follow: true },
  }
}

function nowIso() {
  return new Date().toISOString()
}

export default async function DatePage(props: Props) {
  const data = await load(props)
  if (!data) notFound()
  const { park, current, past, from, to } = data
  const code = park.park_code
  const today = nowIso().slice(0, 10)
  const results = inEffectDuring([...current, ...past], from, to, nowIso()).sort((a, b) => start(b.alert).localeCompare(start(a.alert)))
  const certain = results.filter((r) => r.certain)
  const possible = results.filter((r) => !r.certain)
  const beforeRecord = to < RECORD_START_DAY
  const range = to !== from

  const lastYear = { from: shiftYears(from, -1), to: shiftYears(to, -1) }
  const nextYear = { from: shiftYears(from, 1), to: shiftYears(to, 1) }
  const href = (f: string, t: string) => `/parks/${code}/on/${f}${t !== f ? `?until=${t}` : ''}`

  return (
    <>
      <TitleBand
        title={label(from, to)}
        kicker={
          <Link href={parkPath(code)} className="text-ink-muted hover:text-ink">
            {park.name}
          </Link>
        }
      />

      <main id="main" className="mx-auto max-w-7xl px-5 py-6 sm:px-8">
        <div className="mb-8 border-b border-rule pb-5">
          <DateLookupForm parkCode={code} from={from} to={range ? to : ''} />
          {(lastYear.to >= RECORD_START_DAY || nextYear.from <= today) && (
            <nav aria-label="Other dates" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {lastYear.to >= RECORD_START_DAY && (
                <Link href={href(lastYear.from, lastYear.to)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                  Same dates in {lastYear.from.slice(0, 4)}
                </Link>
              )}
              {nextYear.from <= today && (
                <Link href={href(nextYear.from, nextYear.to)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                  Same dates in {nextYear.from.slice(0, 4)}
                </Link>
              )}
            </nav>
          )}
        </div>

        {beforeRecord ? (
          <p className="py-4 text-sm text-ink-muted">
            Record begins {short(RECORD_START_DAY)}.
          </p>
        ) : from > today ? (
          <p className="py-4 text-sm text-ink-muted">These dates are in the future.</p>
        ) : (
          <div className={possible.length > 0 ? 'grid gap-x-14 gap-y-12 lg:grid-cols-[1.4fr_1fr] lg:items-start' : 'max-w-4xl'}>
            <section aria-labelledby="posted-heading">
              <h2 id="posted-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
                {certain.length} {certain.length === 1 ? 'alert was' : 'alerts were'} posted
              </h2>
              {certain.map(({ alert, wording }) => (
                <AlertCard key={alert.npsAlertId} wording={wording} npsAlertId={alert.npsAlertId} parkCode={code} when={`Posted ${posted(alert)}`} />
              ))}
            </section>
            {possible.length > 0 && (
              <section aria-labelledby="possible-heading">
                <h2 id="possible-heading" className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">
                  {possible.length} more may still have been up
                </h2>
                <p className="mt-3 text-sm text-ink-muted">
                  They were posted earlier and have since come down. Landlog only started recording when alerts come down on December 14, 2026.
                </p>
                <ul className="mt-2 divide-y divide-rule border-b border-rule">
                  {possible.map(({ alert, wording }) => (
                    <li key={alert.npsAlertId} className="flex items-baseline justify-between gap-6 py-2">
                      <Link href={alertPath(code, alert.npsAlertId, wording.title)} className="min-w-0 no-underline hover:underline">
                        {wording.title}
                      </Link>
                      <span className="shrink-0 text-sm text-ink-muted">{posted(alert)}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>
    </>
  )
}

function start(a: InEffect['alert']) {
  return postedDay(a.firstSeenAt, firstNpsDay(a))
}

function posted(a: InEffect['alert']) {
  return formatShortDay(start(a) + 'T17:00:00Z')
}
