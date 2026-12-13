import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import CategoryBadge from '@/app/components/CategoryBadge'
import Timestamp from '@/app/components/Timestamp'
import DateLookupForm from '@/app/components/DateLookupForm'
import { getPark } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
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
    description: `Every National Park Service alert posted at ${data.park.name} on ${label(data.from, data.to)}, with the wording as it stood then.`,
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
  const beforeRecord = to < RECORD_START_DAY
  const range = to !== from

  const lastYear = { from: shiftYears(from, -1), to: shiftYears(to, -1) }
  const nextYear = { from: shiftYears(from, 1), to: shiftYears(to, 1) }
  const href = (f: string, t: string) => `/parks/${code}/on/${f}${t !== f ? `?until=${t}` : ''}`

  return (
    <>
      <TitleBand
        size="md"
        title={label(from, to)}
        kicker={
          <Link href={parkPath(code)} className="text-band-ink/80 no-underline hover:underline">
            {park.name}
          </Link>
        }
      >
        <p>Alerts posted {range ? 'during these dates' : 'on this day'}, as worded then.</p>
      </TitleBand>

      <main id="main" className="mx-auto max-w-5xl px-5 py-10 sm:px-8">
        <nav aria-label="Other dates" className="mb-6 flex flex-wrap gap-x-5 gap-y-2 text-sm">
          <Link href={href(lastYear.from, lastYear.to)}>Same dates in {lastYear.from.slice(0, 4)}</Link>
          {nextYear.from <= today && <Link href={href(nextYear.from, nextYear.to)}>Same dates in {nextYear.from.slice(0, 4)}</Link>}
          <Link href={parkPath(code)}>Back to {park.name}</Link>
        </nav>

        <div className="mb-10 border-y-2 border-rule-strong py-4">
          <DateLookupForm parkCode={code} from={from} to={range ? to : ''} />
        </div>

        {beforeRecord ? (
          <p className="max-w-3xl">
            Landlog&rsquo;s record begins {short(RECORD_START_DAY)}.{' '}
            <Link href={href(shiftYears(from, 1), shiftYears(to, 1))}>Same dates a year later</Link>
          </p>
        ) : from > today ? (
          <p>These dates are in the future.</p>
        ) : (
          <>
            <Results heading={`Posted (${certain.length})`} items={certain} code={code} empty="None recorded." />
            {possible.length > 0 && (
              <Results
                heading={`Possibly still posted (${possible.length})`}
                note="Taken down at an unknown time after their last recorded change."
                items={possible}
                code={code}
              />
            )}
          </>
        )}
      </main>
    </>
  )
}

function Results({ heading, note, items, code, empty }: { heading: string; note?: string; items: InEffect[]; code: string; empty?: string }) {
  return (
    <section className="mb-12">
      <h2 className="mb-1 text-2xl font-bold">{heading}</h2>
      {note && <p className="mb-2 max-w-3xl text-sm text-ink-muted">{note}</p>}
      {items.length === 0 && empty && <p className="border-t-2 border-rule-strong py-6 text-ink-muted">{empty}</p>}
      <ol>
        {items.map(({ alert, wording }) => {
          const n = alert.versions.length - alert.versions.indexOf(wording)
          return (
            <li key={alert.npsAlertId} className="border-b border-rule py-5 first:border-t-2 first:border-t-rule-strong">
              <div className="mb-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink-muted">
                <CategoryBadge category={wording.category} />
                <Timestamp kind="seen" value={wording.seenAt} label="Version first seen" />
                {wording.npsDate && <Timestamp kind="nps" value={wording.npsDate} />}
              </div>
              <h3 className="text-lg font-semibold">
                <Link href={`${alertPath(code, alert.npsAlertId)}#v${n}`} className="no-underline hover:underline">
                  {wording.title}
                </Link>
              </h3>
              <p className="mt-1 max-w-3xl whitespace-pre-line font-serif leading-relaxed">{wording.description}</p>
              <p className="mt-2 text-xs text-ink-muted">
                Version {n} of {alert.versions.length} · {alert.isActive ? 'still posted' : 'no longer posted'}
              </p>
            </li>
          )
        })}
      </ol>
    </section>
  )
}
