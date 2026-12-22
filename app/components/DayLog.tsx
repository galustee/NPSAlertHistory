import Link from 'next/link'
import type { ReactNode } from 'react'
import DiffText from '@/app/components/DiffText'
import { Body, COLUMNS, Entry, EntryHeading, Foot, ParkLinks, TitleLink } from '@/app/components/Notice'
import { categoryName } from '@/lib/categories'
import { arrangePostings, arrangeRewordings, type PostingGroup } from '@/lib/day'
import { alertPath } from '@/lib/paths'
import type { DayLog as Log } from '@/lib/queries'

function Notice({ notice }: { notice: PostingGroup }) {
  const { parks, title, description, category, cause } = notice
  return (
    <Entry>
      <EntryHeading as="h4" cause={cause}>
        <ParkLinks parks={parks} />
      </EntryHeading>
      <TitleLink href={alertPath(parks[0].code, parks[0].npsAlertId, title)}>{title}</TitleLink>
      {description && <Body>{description}</Body>}
      <Foot category={category} />
    </Entry>
  )
}

/** One line per alert: the place, then the alert's own title. */
function TitleList({ heading, items }: { heading: string; items: { park: ReactNode; href: string; title: string; key: string }[] }) {
  return (
    <Entry>
      <h4 className="font-bold">{heading}</h4>
      <ul className="text-sm leading-snug">
        {items.map((it) => (
          <li key={it.key} className="mt-1.5">
            <b>{it.park}</b>{' '}
            <Link href={it.href} className="no-underline hover:underline">
              {it.title}
            </Link>
          </li>
        ))}
      </ul>
    </Entry>
  )
}

/** Everything parks posted, reworded and took down on one day, in their words. */
export default function DayLog({ log }: { log: Log }) {
  const { notices, holidays } = arrangePostings(log.posted)
  const { changed, dates } = arrangeRewordings(log.reworded)

  return (
    <>
      {log.posted.length > 0 && (
        <ul className={COLUMNS}>
          {notices.map((n) => (
            <Notice key={n.parks[0].npsAlertId} notice={n} />
          ))}
          {holidays.length > 0 && (
            <TitleList
              heading="Holiday closures"
              items={holidays.map((h) => ({
                key: h.parks[0].npsAlertId,
                park: <ParkLinks parks={h.parks} />,
                href: alertPath(h.parks[0].code, h.parks[0].npsAlertId, h.title),
                title: h.title,
              }))}
            />
          )}
        </ul>
      )}

      {(changed.length > 0 || dates.length > 0) && (
        <>
          <h3 className="mb-5 mt-4 border-t border-black pt-3 text-2xl font-bold tracking-[-0.02em]">
            Reworded the same day
          </h3>
          <ul className={COLUMNS}>
            {changed.map((r) => (
              <Entry key={r.npsAlertId}>
                <EntryHeading as="h4">
                  <ParkLinks parks={[r.park]} />
                </EntryHeading>
                <TitleLink href={alertPath(r.park.code, r.npsAlertId, r.after.title)}>
                  <DiffText segments={r.title} />
                </TitleLink>
                <Body>
                  <DiffText segments={r.text} />
                </Body>
                {r.before.category !== r.after.category && (
                  <p className="text-sm">
                    <del className="diff-del">{categoryName(r.before.category)}</del>{' '}
                    <ins className="diff-add">{categoryName(r.after.category)}</ins>
                  </p>
                )}
              </Entry>
            ))}
            {dates.length > 0 && (
              <TitleList
                heading="Only a date or time changed"
                items={dates.map((r) => ({
                  key: r.npsAlertId,
                  park: <ParkLinks parks={[r.park]} />,
                  href: alertPath(r.park.code, r.npsAlertId, r.after.title),
                  title: r.after.title,
                }))}
              />
            )}
          </ul>
        </>
      )}

      {log.removed.length > 0 && (
        <>
          <h3 className="mb-4 mt-4 border-t border-black pt-3 text-2xl font-bold tracking-[-0.02em]">
            Taken down
          </h3>
          <ul className={`text-sm leading-snug ${COLUMNS}`}>
            {log.removed.map((r) => (
              <li key={r.npsAlertId} className="mb-2 break-inside-avoid">
                <b>
                  <ParkLinks parks={[r.park]} />
                </b>{' '}
                <Link href={alertPath(r.park.code, r.npsAlertId, r.title)} className="no-underline hover:underline">
                  {r.title}
                </Link>
              </li>
            ))}
          </ul>
        </>
      )}
    </>
  )
}
