import Link from 'next/link'

import NavLinks from '@/app/components/NavLinks'

/** The site header and navigation, then the page title. */
export default function TitleBand({
  title,
  kicker,
  aside,
  children,
  size = 'sm',
}: {
  title?: string
  kicker?: React.ReactNode
  aside?: React.ReactNode
  children?: React.ReactNode
  /** 'md' for long alert headlines; 'sm' for standard page headings. */
  size?: 'lg' | 'md' | 'sm'
}) {
  return (
    <header>
      <div className="border-b border-rule">
        <div className="mx-auto max-w-6xl px-5 sm:px-8">
          <SiteNav />
        </div>
      </div>
      {title && (
        <div className="mx-auto max-w-6xl px-5 pt-7 sm:px-8 sm:pt-10">
          {kicker && (
            <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
              {kicker}
            </div>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h1
              className={`font-semibold leading-[1.15] text-ink ${
                size === 'md' ? 'max-w-4xl text-2xl sm:text-3xl' : 'text-3xl sm:text-4xl'
              }`}
            >
              {title}
            </h1>
            {aside && <div className="shrink-0">{aside}</div>}
          </div>
          {children && <div className="mt-2.5 max-w-3xl text-sm text-ink-muted">{children}</div>}
        </div>
      )}
    </header>
  )
}

function SiteNav() {
  return (
    <nav aria-label="Main" className="flex min-h-14 flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1.5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 py-1 text-lg font-bold text-ink no-underline"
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
