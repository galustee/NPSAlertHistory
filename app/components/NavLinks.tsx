'use client'

import Link from '@/app/components/Link'
import { usePathname } from 'next/navigation'

const NAV = [
  { href: '/parks', label: 'Parks' },
  { href: '/changes', label: 'Alerts' },
  { href: '/trends', label: 'Trends' },
  { href: '/search', label: 'Search' },
]

/** Main navigation; the current section is marked for sight and for screen readers. */
export default function NavLinks() {
  const path = usePathname() ?? ''
  return (
    <ul className="-mx-2 flex flex-wrap items-center gap-x-1 sm:mx-0 sm:gap-2">
      {NAV.map((item) => {
        const current = path === item.href || path.startsWith(item.href + '/')
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? 'page' : undefined}
              className={`block px-2 py-2 text-sm no-underline transition-colors sm:py-1.5 ${
                current
                  ? 'font-semibold text-ink underline decoration-[var(--chart)] decoration-2 underline-offset-[6px]'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              {item.label}
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
