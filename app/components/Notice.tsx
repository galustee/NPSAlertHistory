import Link from 'next/link'
import type { ReactNode } from 'react'
import CauseMark from '@/app/components/CauseMark'
import { categoryKey, categoryName } from '@/lib/categories'
import type { CauseKey } from '@/lib/causes'
import { placeName } from '@/lib/park-names'
import { parkPath } from '@/lib/paths'

/** Alerts run in newspaper columns, so a day's worth can be read without a long scroll. */
export const COLUMNS = 'gap-x-10 sm:columns-2 lg:columns-3 2xl:columns-4'

export function Entry({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <li id={id} className="mb-7 break-inside-avoid">
      {children}
    </li>
  )
}

export function EntryHeading({ as: H = 'h3', cause, children }: { as?: 'h2' | 'h3' | 'h4'; cause?: CauseKey; children: ReactNode }) {
  return (
    <H className="text-xl font-bold leading-tight tracking-[-0.015em]">
      {cause && cause !== 'other' && <CauseMark cause={cause} className="mr-[0.4em]" />}
      {children}
    </H>
  )
}

export function ParkLinks({ parks }: { parks: { code: string; name: string }[] }) {
  return parks.map((p, i) => (
    <span key={p.code}>
      {i > 0 && ', '}
      <Link href={parkPath(p.code)} className="no-underline hover:underline" title={p.name}>
        {placeName(p.name)}
      </Link>
    </span>
  ))
}

export function TitleLink({ href, children }: { href: string; children: ReactNode }) {
  return (
    <p className="mt-1 leading-[1.42]">
      <Link href={href} className="font-bold no-underline hover:underline">
        {children}
      </Link>
    </p>
  )
}

export function Body({ children }: { children: ReactNode }) {
  return <p className="whitespace-pre-line break-words leading-[1.42]">{children}</p>
}

/** NPS's category and any dates, small and grey under the text. Plain information needs no label. */
export function Foot({ category, children }: { category?: string | null; children?: ReactNode }) {
  const label = category && categoryKey(category) !== 'info' ? categoryName(category) : null
  if (!label && !children) return null
  return (
    <p className="text-sm text-ink-muted">
      {label}
      {label && children ? ', ' : ''}
      {children}
    </p>
  )
}
