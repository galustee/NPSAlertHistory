import type { Metadata } from 'next'
import Link from '@/app/components/Link'
import { notFound } from 'next/navigation'
import TitleBand from '@/app/components/TitleBand'
import Timestamp from '@/app/components/Timestamp'
import DateLookupForm from '@/app/components/DateLookupForm'
import { categoryStyle } from '@/lib/categories'
import { getPark } from '@/lib/queries'
import { alertPath, parkPath } from '@/lib/paths'
import { formatDayKey } from '@/lib/time'
import { inEffectDuring, isValidDay, RECORD_START_DAY, shiftYears, type InEffect } from '@/lib/timeline'
import { parkCodeSchema } from '@/lib/validation'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const MAX_RANGE_DAYS = 366

const SHORT: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
  other: 'Other',
}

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
          <Link href={parkPath(code)} className="text-ink-muted no-underline hover:text-ink hover:underline">
            ← {park.name}
          </Link>
        }
      />

      <main id="main" className="mx-auto max-w-5xl px-5 py-6 sm:px-8">
        <div className="mb-8 border-b border-rule pb-5">
          <DateLookupForm parkCode={code} from={from} to={range ? to : ''} />
          {(lastYear.to >= RECORD_START_DAY || nextYear.from <= today) && (
            <nav aria-label="Other dates" className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {lastYear.to >= RECORD_START_DAY && (
                <Link href={href(lastYear.from, lastYear.to)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                  Same dates in {lastYear.from.slice(0, 4)} →
                </Link>
              )}
              {nextYear.from <= today && (
                <Link href={href(nextYear.from, nextYear.to)} className="text-ink-muted no-underline hover:text-ink hover:underline">
                  Same dates in {nextYear.from.slice(0, 4)} →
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
          <>
            <Results heading={`Posted (${certain.length})`} items={certain} code={code} empty="None recorded." />
            {possible.length > 0 && (
              <Results
                heading={`Possibly still posted (${possible.length})`}
                note="Posted before these dates and since taken down. Landlog began recording removals on Dec 14, 2026, so it can't say whether these were still up."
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
    <section className="mb-10">
      <h2 className="mb-1 border-b border-rule-strong pb-2 text-lg font-semibold">{heading}</h2>
      {note && <p className="mb-3 mt-2 max-w-3xl font-mono text-xs text-ink-muted">{note}</p>}
      {items.length === 0 && empty && <p className="py-6 text-sm text-ink-muted">{empty}</p>}
      {items.length > 0 && (
        <ol className="divide-y divide-rule border-b border-rule">
          {items.map(({ alert, wording }) => {
            const style = categoryStyle(wording.category)
            return (
              <li
                key={alert.npsAlertId}
                className="py-5 pl-4"
                style={{ borderLeft: `3px solid var(--cat-${style.key})` }}
              >
                <p className="flex flex-wrap items-center gap-x-2 font-mono text-xs text-ink-muted tabular">
                  <span className="inline-flex items-center gap-1.5 font-semibold uppercase tracking-wide text-ink">
                    <span
                      aria-hidden="true"
                      className="h-2 w-2 shrink-0 rounded-full"
                      style={{ background: `var(--cat-${style.key})` }}
                    />
                    {SHORT[style.key] ?? style.label}
                  </span>
                  <span aria-hidden="true">·</span>
                  <Timestamp kind="seen" value={wording.seenAt} label="Seen" />
                  <span aria-hidden="true">·</span>
                  <span>{alert.isActive ? 'still posted' : 'no longer posted'}</span>
                </p>
                <h3 className="mt-1.5 max-w-3xl text-lg font-semibold leading-snug">
                  <Link href={alertPath(code, alert.npsAlertId, alert.current.title)} className="no-underline hover:underline">
                    {wording.title}
                  </Link>
                </h3>
                <p className="mt-2 max-w-3xl whitespace-pre-line font-serif leading-relaxed">{wording.description}</p>
              </li>
            )
          })}
        </ol>
      )}
    </section>
  )
}
