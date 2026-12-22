import type { Metadata } from 'next'
import Link from 'next/link'
import SeasonMaps from '@/app/components/SeasonMaps'
import Section from '@/app/components/Section'
import TitleBand from '@/app/components/TitleBand'
import { getParkGeo } from '@/lib/park-locations'
import { placeName } from '@/lib/park-names'
import { alertPath, parkPath } from '@/lib/paths'
import { getSiteIndex, type AlertSummary, type RewordedAlert } from '@/lib/queries'
import { dayKey, formatNpsDate } from '@/lib/time'
import { RECORD_START_DAY } from '@/lib/timeline'
import { headlines, oldestPosted, seasonMaps } from '@/lib/trends'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

const title = 'Trends in National Park alerts'
const description = 'Which alerts have been posted longest, which get rewritten most, and where each kind goes up through the seasons.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/trends' },
  openGraph: { title, description, url: '/trends', type: 'website' },
}

const monthYear = (day: string) =>
  new Date(day + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })

export default async function TrendsPage() {
  const [{ alerts, mostReworded }, geo] = await Promise.all([getSiteIndex(), getParkGeo()])
  const today = dayKey(new Date())
  const oldest = oldestPosted(alerts)
  const inRecord = alerts.filter((a) => a.postedDay >= RECORD_START_DAY).length

  return (
    <>
      <TitleBand
        title="Trends"
        lines={[`${inRecord.toLocaleString('en-US')} alerts`, 'January 2, 2026,', `to ${formatNpsDate(today).replace(/^\w+/, monthYear(today).split(' ')[0])}`]}
      />
      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-8 sm:px-8">
        {geo.size > 0 && (
          <Section
            id="seasons"
            title="Where and when each kind of alert goes up"
            note="Each dot is a park, and a bigger dot is more alerts. The number is every alert posted, including Puerto Rico and the Pacific islands, which the maps leave off."
          >
            <SeasonMaps rows={seasonMaps(alerts, geo)} />
          </Section>
        )}

        {oldest.length > 0 && (
          <Section
            id="oldest"
            title={`The oldest alert still up has been there since ${monthYear(oldest[0].postedDay)}`}
            note="Dates are the ones NPS gives. An alert edited before Landlog began in January 2026 may be older than it says."
          >
            <Oldest alerts={oldest} today={today} />
          </Section>
        )}

        {mostReworded && <MostReworded alert={mostReworded} />}
      </main>
    </>
  )
}

function Oldest({ alerts, today }: { alerts: AlertSummary[]; today: string }) {
  const start = Number(alerts[0].postedDay.slice(0, 4))
  const year = (day: string) => (Date.parse(day) - Date.parse(`${day.slice(0, 4)}-01-01`)) / 31_557_600_000 + Number(day.slice(0, 4))
  const end = year(today)
  const pct = (y: number) => `${((y - start) / (end - start)) * 100}%`
  const years = Array.from({ length: Math.floor(end) - start + 1 }, (_, i) => start + i)
  const grid = 'sm:grid sm:grid-cols-[minmax(0,19rem)_minmax(0,1fr)] sm:gap-x-6 lg:grid-cols-[minmax(0,30rem)_minmax(0,1fr)]'
  return (
    <div>
      <div aria-hidden="true" className={`hidden text-xs ${grid}`}>
        <span />
        <div className="relative h-6">
          {years.map((y, i) => (
            <span key={y} className={`absolute ${i % 2 === 1 ? 'hidden lg:inline' : ''}`} style={{ left: pct(y) }}>
              {y}
            </span>
          ))}
        </div>
      </div>
      <ol>
        {alerts.map((a) => (
          <li key={a.parkCode + a.npsAlertId} className={`relative py-2 sm:py-0 ${grid}`}>
            <p className="leading-snug sm:py-1.5">
              <Link href={alertPath(a.parkCode, a.npsAlertId, a.title)} className="font-bold no-underline hover:underline">
                {a.title}
              </Link>{' '}
              <Link href={parkPath(a.parkCode)} className="text-sm no-underline hover:underline">
                {placeName(a.parkName)}
              </Link>
            </p>
            <div className="relative h-5 sm:h-auto">
              {years.slice(1).map((y) => (
                <span key={y} aria-hidden="true" className="absolute inset-y-0 hidden w-px bg-black/10 sm:block" style={{ left: pct(y) }} />
              ))}
              <span
                className="absolute top-1/2 flex h-5 -translate-y-1/2 items-center bg-black pl-1.5 text-xs leading-none text-white"
                style={{ left: pct(year(a.postedDay)), right: 0 }}
              >
                <time dateTime={a.postedDay} className="whitespace-nowrap">
                  {formatNpsDate(a.postedDay)}
                </time>
              </span>
            </div>
          </li>
        ))}
      </ol>
    </div>
  )
}

function MostReworded({ alert }: { alert: RewordedAlert }) {
  const { shared, changes } = headlines(alert)
  const lead = shared.replace(/[\s:–—-]+$/, '')
  return (
    <Section
      id="reworded"
      title={`${placeName(alert.parkName)} has rewritten one alert ${alert.wordings.length - 1} times`}
      note={
        <>
          <Link href={alertPath(alert.parkCode, alert.npsAlertId, alert.title)}>{lead || alert.title}</Link>, each time its headline changed:
        </>
      }
    >
      <ol className="gap-x-10 text-[0.9375rem] leading-snug sm:columns-2 lg:columns-3 2xl:columns-4">
        {changes.map((c, i) => (
          <li key={i} className="flex break-inside-avoid gap-3 pb-2">
            <time dateTime={c.day} className="w-14 shrink-0 font-bold">
              {formatNpsDate(c.day).replace(/, \d{4}$/, '')}
            </time>
            <span>{c.title}</span>
          </li>
        ))}
      </ol>
    </Section>
  )
}
