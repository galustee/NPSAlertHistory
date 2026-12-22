import Link from 'next/link'

import NavLinks from '@/app/components/NavLinks'

/** The site bar, then the page's heading with an optional line under it and something beside it. */
export default function TitleBand({
  title,
  kicker,
  aside,
  children,
}: {
  title: string
  kicker?: React.ReactNode
  aside?: React.ReactNode
  children?: React.ReactNode
}) {
  return (
    <header>
      <div className="border-b border-t-2 border-b-rule border-t-chart">
        <div className="mx-auto max-w-7xl px-5 sm:px-8">
          <SiteNav />
        </div>
      </div>
      <div className="mx-auto flex max-w-7xl flex-wrap items-end justify-between gap-x-10 gap-y-4 px-5 pt-7 sm:px-8 sm:pt-8">
        <div>
          {kicker && <p className="mb-1.5 text-sm text-ink-muted">{kicker}</p>}
          <h1 className="max-w-4xl text-balance text-[1.75rem] font-semibold leading-[1.12] sm:text-[2.125rem]">{title}</h1>
          {children && <div className="mt-1.5 text-ink-muted">{children}</div>}
        </div>
        {aside}
      </div>
    </header>
  )
}

function SiteNav() {
  return (
    <nav aria-label="Main" className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1.5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 py-1 text-lg font-semibold tracking-[-0.02em] text-ink no-underline"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-[18px] w-[14px] shrink-0">
          <rect x="4" y="2" width="16" height="20" fill="var(--chart)" />
          <rect x="4" y="15" width="16" height="2.6" fill="var(--paper)" />
        </svg>
        <span>Landlog</span>
      </Link>
      <NavLinks />
    </nav>
  )
}
