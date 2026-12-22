import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import DateLookupForm from '@/app/components/DateLookupForm'
import { Body, COLUMNS, Entry, EntryHeading, Foot } from '@/app/components/Notice'
import ParkYear from '@/app/components/ParkYear'
import Section from '@/app/components/Section'
import TitleBand from '@/app/components/TitleBand'
import { causeOf } from '@/lib/causes'
import { getParkGeo } from '@/lib/park-locations'
import { placeName, stateNames, unitKind } from '@/lib/park-names'
import { alertPath } from '@/lib/paths'
import { getPark } from '@/lib/queries'
import { formatNpsDate } from '@/lib/time'
import { firstNpsDay, postedDay } from '@/lib/timeline'
import { parkCodeSchema } from '@/lib/validation'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string }> }

async function load(code: string) {
  if (!parkCodeSchema.safeParse(code).success) return null
  return getPark(code)
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code } = await params
  const data = await load(code)
  if (!data) return { title: 'Park not found', robots: { index: false } }
  const name = data.park.name
  const title = `${name} alert history`
  const description = `National Park Service alert history for ${name}.`
  return {
    title,
    description,
    alternates: { canonical: `/parks/${code}` },
    openGraph: { title, description, url: `/parks/${code}`, type: 'website' },
  }
}

export default async function ParkPage({ params }: Params) {
  const { code } = await params
  const [data, geo] = await Promise.all([load(code), getParkGeo()])
  if (!data) notFound()
  const { park, current, past } = data
  const recorded = current.length + past.length
  const now = nowIso()

  return (
    <>
      <TitleBand
        title={placeName(park.name)}
        lines={[
          unitKind(park.name, park.designation),
          stateNames(geo.get(park.park_code)?.states),
          <a key="nps" href={`https://www.nps.gov/${park.park_code}/planyourvisit/conditions.htm`} rel="noopener noreferrer" className="text-white">
            nps.gov/{park.park_code}
          </a>,
        ].filter((l) => l !== null)}
      />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-8 sm:px-8">
        <Section id="current-heading" title={current.length === 0 ? 'Nothing posted now' : 'Posted now'}>
          {current.length > 0 && (
            <ul className={COLUMNS}>
              {current.map((a) => {
                const oldest = a.versions[a.versions.length - 1]
                return (
                  <Entry key={a.npsAlertId}>
                    <EntryHeading cause={causeOf(oldest.title, oldest.description)}>
                      <Link href={alertPath(park.park_code, a.npsAlertId, a.current.title)} className="no-underline hover:underline">
                        {a.current.title}
                      </Link>
                    </EntryHeading>
                    {a.current.description && <Body>{a.current.description}</Body>}
                    <Foot category={a.current.category}>since {formatNpsDate(postedDay(a.firstSeenAt, firstNpsDay(a)))}</Foot>
                  </Entry>
                )
              })}
            </ul>
          )}
        </Section>

        {recorded > 0 && (
          <Section
            id="year-heading"
            title={`${recorded} ${recorded === 1 ? 'alert' : 'alerts'} since January 2, 2026`}
            note="Each bar runs from the day an alert went up to the day it came down. A broken end means it came down later, but Landlog doesn’t know which day."
          >
            <ParkYear records={[...current, ...past]} parkCode={park.park_code} now={now} />
          </Section>
        )}

        <Section id="lookup-heading" title="What was posted on a date">
          <DateLookupForm parkCode={park.park_code} />
        </Section>
      </main>
    </>
  )
}

function nowIso(): string {
  return new Date().toISOString()
}
