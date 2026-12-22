import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import DateLookupForm from '@/app/components/DateLookupForm'
import { Body, COLUMNS, Entry, EntryHeading, Foot } from '@/app/components/Notice'
import Section from '@/app/components/Section'
import TitleBand from '@/app/components/TitleBand'
import { causeOf } from '@/lib/causes'
import { alertPath, parkPath } from '@/lib/paths'
import { getPark } from '@/lib/queries'
import { formatDayKey } from '@/lib/time'
import { inEffectDuring, isValidDay, RECORD_START_DAY, shiftYears, type InEffect } from '@/lib/timeline'
import { parkCodeSchema } from '@/lib/validation'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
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
  const results = inEffectDuring([...current, ...past], from, to, nowIso())
  const certain = results.filter((r) => r.certain)
  const possible = results.filter((r) => !r.certain)

  const lastYear = { from: shiftYears(from, -1), to: shiftYears(to, -1) }
  const nextYear = { from: shiftYears(from, 1), to: shiftYears(to, 1) }
  const href = (f: string, t: string) => `/parks/${code}/on/${f}${t !== f ? `?until=${t}` : ''}`

  return (
    <>
      <TitleBand
        title={label(from, to)}
        lines={[
          <Link key="park" href={parkPath(code)} className="text-white">
            {park.name}
          </Link>,
          lastYear.to >= RECORD_START_DAY ? (
            <Link key="last" href={href(lastYear.from, lastYear.to)} className="text-white">
              Same dates in {lastYear.from.slice(0, 4)}
            </Link>
          ) : null,
          nextYear.from <= today ? (
            <Link key="next" href={href(nextYear.from, nextYear.to)} className="text-white">
              Same dates in {nextYear.from.slice(0, 4)}
            </Link>
          ) : null,
        ].filter((l) => l !== null)}
      />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-6 sm:px-8">
        <div className="mb-8">
          <DateLookupForm parkCode={code} from={from} to={to !== from ? to : ''} />
        </div>

        {to < RECORD_START_DAY ? (
          <p>The record begins on {short(RECORD_START_DAY)}.</p>
        ) : from > today ? (
          <p>These dates are in the future.</p>
        ) : (
          <>
            <Section id="posted" title={certain.length === 0 ? 'Nothing recorded as posted' : 'Posted'}>
              <Results items={certain} code={code} />
            </Section>
            {possible.length > 0 && (
              <Section
                id="possible"
                title="Possibly still posted"
                note="These went up earlier and have since come down. Landlog began recording removals on December 14, 2026, so it can't say whether they were still up."
              >
                <Results items={possible} code={code} />
              </Section>
            )}
          </>
        )}
      </main>
    </>
  )
}

function Results({ items, code }: { items: InEffect[]; code: string }) {
  if (items.length === 0) return null
  return (
    <ul className={COLUMNS}>
      {items.map(({ alert, wording }) => (
        <Entry key={alert.npsAlertId}>
          <EntryHeading cause={causeOf(wording.title, wording.description)}>
            <Link href={alertPath(code, alert.npsAlertId, alert.current.title)} className="no-underline hover:underline">
              {wording.title}
            </Link>
          </EntryHeading>
          {wording.description && <Body>{wording.description}</Body>}
          <Foot category={wording.category}>{alert.isActive ? 'still posted' : null}</Foot>
        </Entry>
      ))}
    </ul>
  )
}
