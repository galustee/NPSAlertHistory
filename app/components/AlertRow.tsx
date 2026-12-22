import Link from 'next/link'
import { categoryStyle } from '@/lib/categories'

export const CATEGORY_LABEL: Record<string, string> = {
  closure: 'Closure',
  danger: 'Danger',
  caution: 'Caution',
  info: 'Info',
}

/** One alert in a long list: where and what kind on the left, NPS's words on the right. */
export default function AlertRow({
  category,
  place,
  note,
  href,
  title,
  children,
}: {
  category: string | null
  place?: React.ReactNode
  note?: React.ReactNode
  href: string
  title: string
  children?: React.ReactNode
}) {
  const style = categoryStyle(category)
  return (
    <li className="gap-x-8 py-4 md:grid md:grid-cols-[17rem_1fr]">
      <div className="mb-1 flex gap-2 text-sm text-ink-muted md:mb-0 md:block">
        {place && <div className="text-ink">{place}</div>}
        <div className="ml-auto flex shrink-0 items-center gap-2 md:mt-0.5">
          <span aria-hidden="true" className="h-2 w-2 shrink-0 rounded-full" style={{ background: `var(--cat-${style.key})` }} />
          {CATEGORY_LABEL[style.key] ?? style.label}
          {note && <span className="ml-1">{note}</span>}
        </div>
      </div>
      <div className="max-w-3xl">
        <Link href={href} className="text-[1.0625rem] font-semibold leading-snug no-underline hover:underline">
          {title}
        </Link>
        {children}
      </div>
    </li>
  )
}
