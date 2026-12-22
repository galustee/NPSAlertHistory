'use client'

import Link from 'next/link'
import { usePathname } from 'next/navigation'

const NAV = [
  { href: '/', label: 'Landlog' },
  { href: '/parks', label: 'Parks' },
  { href: '/changes', label: 'Alerts' },
  { href: '/trends', label: 'Trends' },
  { href: '/search', label: 'Search' },
]

/** Main navigation; the current section is marked for sight and for screen readers. */
export default function NavLinks() {
  const path = usePathname() ?? ''
  return (
    <nav aria-label="Main" className="lg:w-28 lg:shrink-0">
      <ul className="-my-1 flex flex-wrap gap-x-4 text-[0.9375rem] font-bold leading-[1.35] lg:my-0 lg:block">
        {NAV.map((item) => {
          const current = path === item.href || (item.href !== '/' && path.startsWith(item.href + '/'))
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={current ? 'page' : undefined}
                className={`block py-1.5 text-white lg:py-0 ${
                  current ? 'underline decoration-2 underline-offset-4' : 'no-underline hover:underline'
                }`}
              >
                {item.label}
              </Link>
            </li>
          )
        })}
      </ul>
    </nav>
  )
}
