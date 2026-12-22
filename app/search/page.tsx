import type { Metadata } from 'next'
import Link from 'next/link'
import MonthCounts from '@/app/components/MonthCounts'
import { COLUMNS, Entry, EntryHeading, Foot, ParkLinks, TitleLink } from '@/app/components/Notice'
import Section from '@/app/components/Section'
import TitleBand from '@/app/components/TitleBand'
import { causeOf } from '@/lib/causes'
import { alertPath } from '@/lib/paths'
import { searchAlerts, type SearchHit } from '@/lib/queries'
import { snippet } from '@/lib/snippet'
import { dayKey, formatNpsDate } from '@/lib/time'
import { firstNpsDay, monthsBetween, postedDay, RECORD_START_DAY } from '@/lib/timeline'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type RawParam = string | string[] | undefined
type Props = { searchParams: Promise<{ q?: RawParam; status?: RawParam; month?: RawParam }> }

function first(raw: RawParam): string {
  return (Array.isArray(raw) ? raw[0] : raw) ?? ''
}

function readQuery(raw: RawParam): string {
  return first(raw).replace(/\s+/g, ' ').trim().slice(0, 100)
}

function readMonth(raw: RawParam): string | null {
  const v = first(raw).trim()
  return /^\d{4}-\d{2}$/.test(v) ? v : null
}

function monthLabel(ym: string): string {
  return new Date(ym + '-15T12:00:00Z').toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' })
}

function searchHref({ q, now, month }: { q: string; now: boolean; month: string | null }): string {
  const sp = new URLSearchParams({ q })
  if (now) sp.set('status', 'active')
  if (month) sp.set('month', month)
  return `/search?${sp}`
}

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const q = readQuery((await searchParams).q)
  return {
    title: q ? `“${q}” in park alerts` : 'Search park alerts',
    description: 'Search every National Park Service alert recorded in Landlog since January 2026.',
    alternates: { canonical: '/search' },
    robots: q ? { index: false, follow: true } : undefined,
  }
}

/** Words that really turn up in alerts. */
const EXAMPLES = ['quicksand', 'bees', 'shipwreck', 'bird flu', 'staffing']
const MOST_SHOWN = 200

const posted = (h: SearchHit) => postedDay(h.alert.firstSeenAt, firstNpsDay(h.alert))

export default async function SearchPage({ searchParams }: Props) {
  const sp = await searchParams
  const q = readQuery(sp.q)
  const onlyNow = first(sp.status).toLowerCase() === 'active'
  const month = readMonth(sp.month)

  const hits = q.length >= 2 ? await searchAlerts(q) : null
  const upNow = hits?.filter((h) => h.alert.isActive) ?? []
  const pool = onlyNow ? upNow : (hits ?? [])

  const months = monthsBetween(RECORD_START_DAY.slice(0, 7), dayKey(new Date()).slice(0, 7))
  const byMonth = months.map((m) => pool.filter((h) => posted(h).startsWith(m)).length)
  const found = (month ? pool.filter((h) => posted(h).startsWith(month)) : pool).sort((a, b) => posted(b).localeCompare(posted(a)))
  const shown = found.slice(0, MOST_SHOWN)

  return (
    <>
      <TitleBand title="Search" lines={['Every alert since', 'January 2, 2026,', 'and every rewording']} />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-6 sm:px-8">
        <form action="/search" role="search" className="flex max-w-[46rem] gap-3">
          <label htmlFor="q" className="sr-only">
            Words or phrase
          </label>
          <input id="q" name="q" type="search" defaultValue={q} minLength={2} maxLength={100} className="field-control !text-xl" />
          <button type="submit" className="btn-primary shrink-0 px-6">
            Search
          </button>
        </form>
        <ul className="mb-10 mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm">
          {EXAMPLES.map((ex) => (
            <li key={ex}>
              <Link href={`/search?q=${encodeURIComponent(ex)}`}>{ex}</Link>
            </li>
          ))}
        </ul>

        {hits && (
          <Section
            id="results-heading"
            title={
              found.length === 0
                ? `No alert says “${q}”`
                : `${found.length.toLocaleString('en-US')} ${found.length === 1 ? 'alert says' : 'alerts say'} “${q}”`
            }
            note={found.length > shown.length ? `The newest ${MOST_SHOWN} are shown.` : undefined}
            aside={
              <p className="flex flex-wrap gap-x-5 text-sm">
                {onlyNow ? (
                  <Link href={searchHref({ q, now: false, month })}>Include alerts taken down</Link>
                ) : (
                  upNow.length > 0 && upNow.length < hits.length && <Link href={searchHref({ q, now: true, month })}>Only the {upNow.length} still posted</Link>
                )}
                {month && <Link href={searchHref({ q, now: onlyNow, month: null })}>All months, not only {monthLabel(month)}</Link>}
              </p>
            }
          >
            {pool.length >= 5 && (
              <div className="mb-10 max-w-[46rem]">
                <MonthCounts
                  months={months}
                  counts={byMonth}
                  activeMonth={month}
                  hrefForMonth={(m) => searchHref({ q, now: onlyNow, month: month === m ? null : m })}
                  label="Posted by month"
                />
              </div>
            )}
            <ul className={COLUMNS}>
              {shown.map((hit) => (
                <Result key={hit.parkCode + hit.alert.npsAlertId} hit={hit} q={q} />
              ))}
            </ul>
          </Section>
        )}
      </main>
    </>
  )
}

function Result({ hit, q }: { hit: SearchHit; q: string }) {
  const { alert } = hit
  const source = alert.versions.find((v) => snippet(`${v.title} ${v.description}`, q)) ?? alert.current
  const parts = snippet(source.description, q)
  const oldest = alert.versions[alert.versions.length - 1]
  return (
    <Entry>
      <EntryHeading cause={causeOf(oldest.title, oldest.description)}>
        <ParkLinks parks={[{ code: hit.parkCode, name: hit.parkName }]} />
      </EntryHeading>
      <TitleLink href={alertPath(hit.parkCode, alert.npsAlertId, alert.current.title)}>{alert.current.title}</TitleLink>
      {parts && (
        <p className="leading-[1.42]">
          {parts.map((p, i) =>
            p.match ? (
              <mark key={i} className="bg-[var(--mark)] text-ink">
                {p.text}
              </mark>
            ) : (
              <span key={i}>{p.text}</span>
            )
          )}
        </p>
      )}
      <Foot>
        {formatNpsDate(posted(hit))}
        {alert.isActive && ', still posted'}
      </Foot>
    </Entry>
  )
}
