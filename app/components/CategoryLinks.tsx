import Link from 'next/link'
import { CATEGORY_LABEL } from '@/app/components/AlertRow'

export type CategoryFilter = 'closure' | 'danger' | 'caution' | 'info'
const KEYS: CategoryFilter[] = ['closure', 'danger', 'caution', 'info']

/** Category filter as links, so each view has its own address. */
export default function CategoryLinks({
  active,
  hrefFor,
  counts,
}: {
  active: CategoryFilter | null
  hrefFor: (category: CategoryFilter | null) => string
  counts?: Record<string, number>
}) {
  const cls = (on: boolean) =>
    `inline-flex items-center gap-2 border-b-2 py-1 no-underline ${
      on ? 'border-band-accent font-semibold text-ink' : 'border-transparent text-ink-muted hover:text-ink'
    }`
  return (
    <nav aria-label="Category" className="flex flex-wrap items-center gap-x-5 gap-y-1">
      <Link href={hrefFor(null)} aria-current={active === null ? 'true' : undefined} className={cls(active === null)}>
        All
      </Link>
      {KEYS.filter((k) => !counts || counts[k] > 0 || active === k).map((k) => (
        <Link key={k} href={hrefFor(k)} aria-current={active === k ? 'true' : undefined} className={cls(active === k)}>
          <span aria-hidden="true" className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: `var(--cat-${k})` }} />
          {CATEGORY_LABEL[k]}
          {counts && <span className="font-normal text-ink-muted">{counts[k]}</span>}
        </Link>
      ))}
    </nav>
  )
}
