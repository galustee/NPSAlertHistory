import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound, permanentRedirect } from 'next/navigation'
import CauseMark from '@/app/components/CauseMark'
import Section from '@/app/components/Section'
import TitleBand from '@/app/components/TitleBand'
import Wordings from '@/app/components/Wordings'
import { categoryName } from '@/lib/categories'
import { causeLabel, causeOf } from '@/lib/causes'
import { alertPath, alertSlug, parkPath } from '@/lib/paths'
import { getAlert } from '@/lib/queries'
import { dayKey, formatInstantDay, formatNpsDate } from '@/lib/time'
import { firstNpsDay, postedDay, RECORD_START_DAY } from '@/lib/timeline'
import { alertIdSchema, parkCodeSchema, safeExternalUrl } from '@/lib/validation'

// Rendered per request; data comes from the five-minute cache in lib/queries.ts.
export const dynamic = 'force-dynamic'

type Params = { params: Promise<{ code: string; id: string }> }

async function load(code: string, rawId: string) {
  const id = decodeURIComponent(rawId)
  if (!parkCodeSchema.safeParse(code).success || !alertIdSchema.safeParse(id).success) return null
  return getAlert(code, id)
}

function excerpt(text: string, max = 180): string {
  const t = text.replace(/\s+/g, ' ').trim()
  return t.length <= max ? t : t.slice(0, max - 1).replace(/\s+\S*$/, '') + '…'
}

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { code, id } = await params
  const data = await load(code, id)
  if (!data) return { title: 'Alert not found', robots: { index: false } }
  const { park, alert } = data
  const title = `${alert.current.title}: ${park.name}`
  const n = alert.versions.length
  const description =
    excerpt(alert.current.description || alert.current.title) +
    (n > 1 ? ` ${n} versions recorded.` : '')
  const url = alertPath(park.park_code, alert.npsAlertId, alert.current.title)
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, type: 'article' },
  }
}

export default async function AlertPage({ params }: Params) {
  const { code, id } = await params
  const data = await load(code, id)
  if (!data) notFound()
  const { park, alert } = data
  const canonicalSlug = alertSlug(alert.npsAlertId, alert.current.title)
  if (decodeURIComponent(id) !== canonicalSlug) {
    permanentRedirect(alertPath(park.park_code, alert.npsAlertId, alert.current.title))
  }

  const { current, versions } = alert
  const oldest = versions[versions.length - 1]
  const cause = causeOf(oldest.title, oldest.description)
  const sourceUrl = safeExternalUrl(current.url)
  const day = postedDay(alert.firstSeenAt, firstNpsDay(alert))
  const down = alert.isActive ? null : alert.removedAt

  return (
    <>
      <TitleBand
        long
        title={current.title}
        lines={[
          <Link key="park" href={parkPath(park.park_code)} className="text-white">
            {park.name}
          </Link>,
          categoryName(current.category),
          <>
            Posted{' '}
            {day >= RECORD_START_DAY ? (
              <Link href={`/?day=${day}`} className="text-white">
                {formatNpsDate(day)}
              </Link>
            ) : (
              formatNpsDate(day)
            )}
          </>,
          alert.isActive ? (
            'Still posted'
          ) : down ? (
            <>
              Taken down{' '}
              <Link href={`/?day=${dayKey(down)}`} className="text-white">
                {formatInstantDay(down)}
              </Link>
            </>
          ) : (
            `Taken down some time after ${formatInstantDay(current.seenAt)}`
          ),
        ]}
      />

      <main id="main" className="mx-auto max-w-[100rem] px-5 pb-6 pt-8 sm:px-8">
        <div className="mb-12 max-w-[46rem]">
          <h2 className="sr-only">{alert.isActive ? 'What it says' : 'What it said last'}</h2>
          <p className="whitespace-pre-line break-words text-xl leading-[1.45] sm:text-2xl sm:leading-[1.4]">
            {current.description || current.title}
          </p>
          {(cause !== 'other' || sourceUrl) && (
            <p className="mt-5 flex flex-wrap items-baseline gap-x-6 gap-y-1 text-sm">
              {cause !== 'other' && (
                <span className="flex items-baseline gap-2">
                  <CauseMark cause={cause} />
                  <span aria-hidden="true">{causeLabel(cause)}</span>
                </span>
              )}
              {sourceUrl && (
                <a href={sourceUrl} rel="noopener noreferrer">
                  Page the park linked to
                </a>
              )}
            </p>
          )}
        </div>

        {versions.length > 1 && (
          <Section id="history-heading" title={versions.length === 2 ? 'Reworded once' : `Reworded ${versions.length - 1} times`}>
            <Wordings versions={versions} />
          </Section>
        )}
      </main>
    </>
  )
}
