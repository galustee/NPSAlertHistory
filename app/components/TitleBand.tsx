import Link from 'next/link'

import NavLinks from '@/app/components/NavLinks'

/**
 * The Park Service entrance-sign band at the top of every page: the site
 * emblem, wordmark and navigation, grounded by a 2px brass trim rule.
 */
export default function TitleBand({
  title,
  kicker,
  children,
  size = 'lg',
}: {
  title: string
  kicker?: React.ReactNode
  children?: React.ReactNode
  /** 'md' for long titles such as alert headlines; 'sm' for utility pages, where the title sits below the band. */
  size?: 'lg' | 'md' | 'sm'
}) {
  if (size === 'sm') {
    return (
      <header>
        <div className="border-b-2 border-band-accent bg-band text-band-ink">
          <div className="mx-auto max-w-5xl px-5 sm:px-8">
            <SiteNav />
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-5 pt-8 sm:px-8">
          {kicker && <div className="mb-1 text-xs font-semibold uppercase tracking-[0.08em] text-ink-muted">{kicker}</div>}
          <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
          {children && <div className="mt-2 max-w-3xl text-ink-muted">{children}</div>}
        </div>
      </header>
    )
  }
  return (
    <header className="border-b-[3px] border-band-accent bg-band text-band-ink">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <SiteNav />
        <div className="pb-8 pt-7 sm:pb-10 sm:pt-11">
          {kicker && <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-band-ink/75">{kicker}</div>}
          <h1 className={`font-bold leading-[1.06] tracking-tight ${size === 'lg' ? 'text-4xl sm:text-6xl' : 'max-w-4xl text-[1.75rem] sm:text-4xl'}`}>
            {title}
          </h1>
          {children && <div className="mt-4 max-w-3xl text-base text-band-ink/85 sm:text-lg">{children}</div>}
        </div>
      </div>
    </header>
  )
}

function SiteNav() {
  return (
    <nav aria-label="Main" className="flex flex-col border-b border-white/15 text-sm sm:flex-row sm:items-center sm:justify-between sm:py-2.5">
      <Link
        href="/"
        className="inline-flex items-center gap-2.5 py-3 font-display text-lg font-bold uppercase tracking-[0.1em] text-band-ink no-underline sm:py-1"
      >
        <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
          <rect width="24" height="24" fill="#f7f5f0" fillOpacity="0.12" />
          <path d="M4 4h3.5v11.5H16V19H4V4z" fill="#f7f5f0" />
          <rect x="11.5" y="4" width="8.5" height="2.75" fill="#f7f5f0" fillOpacity="0.8" />
          <rect x="11.5" y="9" width="6.5" height="2.75" fill="#c5963e" />
        </svg>
        Landlog
      </Link>
      <NavLinks />
    </nav>
  )
}
