'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const NAV = [
  { href: '/parks', label: 'Parks' },
  { href: '/changes', label: 'Changes' },
  { href: '/numbers', label: 'Numbers' },
  { href: '/search', label: 'Search' },
]

/** Main navigation; the current section is marked for sight and for screen readers. */
export default function NavLinks() {
  const path = usePathname() ?? ''
  return (
    <ul className="-mx-2 flex flex-wrap gap-x-1 sm:mx-0 sm:gap-2">
      {NAV.map((item) => {
        const current = path === item.href || path.startsWith(item.href + '/')
        return (
          <li key={item.href}>
            <Link
              href={item.href}
              aria-current={current ? 'page' : undefined}
              className={`block px-2 py-2.5 text-sm no-underline sm:py-1.5 ${
                current
                  ? 'font-semibold text-band-ink underline decoration-[var(--band-accent)] decoration-2 underline-offset-[7px]'
                  : 'text-band-ink/75 hover:text-band-ink hover:underline hover:decoration-white/40 hover:underline-offset-[7px]'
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
