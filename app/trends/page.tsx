import type { Metadata } from 'next'
import Link from 'next/link'
import { CATEGORY_LABEL } from '@/app/components/AlertRow'
import PostedChart from '@/app/components/PostedChart'
import SeasonMaps from '@/app/components/SeasonMaps'
import ShareChart from '@/app/components/ShareChart'
import TitleBand from '@/app/components/TitleBand'
import TopicExplorer, { type Topic } from '@/app/components/TopicExplorer'
import { categoryKey } from '@/lib/categories'
import { getParkGeo } from '@/lib/park-locations'
import { projectPark } from '@/lib/park-map'
import { alertPath, NON_GEOGRAPHIC_PARK_CODES, parkPath } from '@/lib/paths'
import { getChanges, getSiteIndex } from '@/lib/queries'
import { formatShortDay } from '@/lib/time'
import { activeAges, AGE_BUCKETS, busiestDays, parkShares, postedWeeks, SHADES } from '@/lib/trends'

// Rendered per request; data comes from the shared copy in lib/archive.ts.
export const dynamic = 'force-dynamic'

const title = 'National Park alert trends'
const description =
  'National Park Service alerts since January 2026: new alerts by week, what they mention by month and park, the busiest days, and how long alerts stay up.'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/trends' },
  openGraph: { title, description, url: '/trends', type: 'website' },
}

function nowIso() {
  return new Date().toISOString()
}

const day = (key: string) => formatShortDay(key + 'T17:00:00Z')

export default async function TrendsPage() {
  const now = nowIso()
  const [{ alerts, parks, hazardGeo }, { changes }, geo] = await Promise.all([
    getSiteIndex(),
    getChanges({ kind: 'posted' }, Infinity),
    getParkGeo(),
  ])
  const topics: Topic[] = hazardGeo.rows.map((row) => ({
    label: row.label,
    search: row.search,
    total: row.totalAlerts,
    byMonth: row.byMonth,
    parks: row.parks.map((p) => {
      const at = NON_GEOGRAPHIC_PARK_CODES.has(p.code) ? undefined : geo.get(p.code)
      const xy = at ? projectPark(at) : null
      return { ...p, x: xy && xy[0], y: xy && xy[1] }
    }),
  }))
  const busiest = busiestDays(
    changes.map(({ row, park, day }) => ({
      day,
      parkCode: park.code,
      parkName: park.name,
      npsAlertId: row.nps_alert_id,
      title: row.title,
      category: row.category,
    }))
  )
  const ages = activeAges(alerts, now, 6)
  const shares = parkShares(parks.filter((p) => !NON_GEOGRAPHIC_PARK_CODES.has(p.code)))
  const old = ages.all[ages.all.length - 1]

  return (
    <>
      <TitleBand title="Trends" />

      <main id="main" className="mx-auto max-w-7xl space-y-20 px-5 py-7 sm:px-8">
        <Section id="posted" heading="New alerts">
          <PostedChart weeks={postedWeeks(alerts, now)} peaks={busiest.slice(0, 3)} />
        </Section>

        <Section id="daily" heading="Busiest days">
          <ol className="-mt-4 divide-y divide-rule border-b border-rule">
            {busiest.map((d) => (
              <li key={d.day} className="gap-x-8 py-4 md:grid md:grid-cols-[17rem_1fr]">
                <p className="mb-2 md:mb-0">
                  <Link href={`/changes?from=${d.day}&to=${d.day}`} className="font-semibold no-underline hover:underline">
                    {day(d.day)}
                  </Link>
                  <span className="block text-sm text-ink-muted">
                    {d.alerts} alerts from {d.parks} parks
                  </span>
                </p>
                <ul className="space-y-1">
                  {d.examples.map((e) => (
                    <li key={e.npsAlertId} className="sm:flex sm:items-baseline sm:gap-3">
                      <Dot category={e.category} />
                      <Link href={alertPath(e.parkCode, e.npsAlertId, e.title)} className="no-underline hover:underline">
                        {e.title}
                      </Link>{' '}
                      <span className="text-sm text-ink-muted">{e.parkName}</span>
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </Section>

        <Section id="topics" heading="What alerts mention">
          <TopicExplorer topics={topics} months={hazardGeo.months} />
        </Section>

        <Section id="season" heading="Weather by season">
          <SeasonMaps topics={topics} months={hazardGeo.months} />
        </Section>

        {ages.total > 0 && (
          <Section id="age" heading="How long today’s alerts have been up">
            <p className="text-ink-muted">
              {old} of the {ages.total} alerts posted now went up more than six months ago.
            </p>
            <div className="mt-5 grid gap-x-14 gap-y-10 lg:grid-cols-2 lg:items-start">
              <div>
                <ul className="mb-3 flex flex-wrap gap-x-3.5 gap-y-1 text-sm">
                  {AGE_BUCKETS.map((b, i) => (
                    <li key={b.label} className="inline-flex items-center gap-1.5">
                      <span aria-hidden="true" className="h-3 w-3" style={{ background: SHADES[i].background }} />
                      {b.label}
                    </li>
                  ))}
                </ul>
                <AgeBar label="All" counts={ages.all} />
                {(['closure', 'danger', 'caution', 'info'] as const).map((c) => (
                  <AgeBar key={c} label={CATEGORY_LABEL[c]} counts={ages.byCategory[c]} />
                ))}
              </div>
              <div>
                <h3 className="border-b border-rule-strong pb-2 text-lg font-semibold leading-tight">Up the longest</h3>
                <ol className="divide-y divide-rule border-b border-rule">
                  {ages.oldest.map((a) => (
                    <li key={a.npsAlertId} className="flex items-baseline gap-3 py-2">
                      <Dot category={a.category} />
                      <span className="min-w-0 flex-1">
                        <Link href={alertPath(a.parkCode, a.npsAlertId, a.title)} className="block leading-snug no-underline hover:underline">
                          {a.title}
                        </Link>
                        <Link href={parkPath(a.parkCode)} className="text-sm text-ink-muted no-underline hover:underline">
                          {a.parkName}
                        </Link>
                      </span>
                      <span className="shrink-0 text-sm text-ink-muted">since {day(a.day)}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </Section>
        )}

        {shares.parks.length > 1 && (
          <Section id="parks" heading="Share of alerts that are closures or danger, by park">
            <ShareChart {...shares} />
          </Section>
        )}
      </main>
    </>
  )
}

function Section({ id, heading, children }: { id: string; heading: string; children: React.ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-heading`} className="scroll-mt-6">
      <h2 id={`${id}-heading`} className="mb-4 border-b border-rule-strong pb-2 text-xl font-semibold leading-tight">
        {heading}
      </h2>
      {children}
    </section>
  )
}

function Dot({ category }: { category: string | null }) {
  const key = categoryKey(category)
  return (
    <span
      role="img"
      aria-label={CATEGORY_LABEL[key] ?? 'Other'}
      className="mr-2 inline-block h-2 w-2 shrink-0 self-center rounded-full sm:mr-0"
      style={{ background: `var(--cat-${key})` }}
    />
  )
}

function AgeBar({ label, counts }: { label: string; counts: number[] }) {
  const total = counts.reduce((a, b) => a + b, 0)
  if (total === 0) return null
  return (
    <div className="mb-2 grid grid-cols-[4.5rem_1fr_2.5rem] items-center gap-3">
      <span>{label}</span>
      <span className="flex h-8 gap-0.5" role="img" aria-label={counts.map((c, i) => `${AGE_BUCKETS[i].label}: ${c}`).join(', ')}>
        {counts.map((c, i) =>
          c > 0 ? (
            <span
              key={i}
              className="flex items-center justify-center overflow-hidden text-sm"
              style={{ width: `${(c / total) * 100}%`, ...SHADES[i] }}
            >
              {c / total >= 0.06 && c}
            </span>
          ) : null
        )}
      </span>
      <span className="text-right text-ink-muted">{total}</span>
    </div>
  )
}
