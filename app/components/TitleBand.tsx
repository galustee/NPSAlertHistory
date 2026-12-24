import Link from '@/app/components/Link'

import NavLinks from '@/app/components/NavLinks'

/**
 * Slim warm-paper top bar (~52px) with a 2px forest-green top accent and
 * crisp 1px rule. When `title` is omitted (e.g. homepage), data starts
 * immediately above the fold.
 */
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
      <div className="border-t-2 border-t-chart border-b border-b-rule bg-paper">
        <div className="mx-auto max-w-5xl px-5 sm:px-8">
          <SiteNav />
        </div>
      </div>
      {title && (
        <div className="mx-auto max-w-5xl px-5 pt-5 sm:px-8 sm:pt-6">
          {kicker && (
            <div className="mb-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 font-mono text-xs text-ink-muted">
              {kicker}
            </div>
          )}
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
            <h1
              className={`font-semibold leading-[1.15] tracking-[-0.02em] text-ink ${
                size === 'md' ? 'max-w-4xl text-2xl sm:text-3xl' : 'text-2xl sm:text-[1.75rem]'
              }`}
            >
              {title}
            </h1>
            {aside && <div className="shrink-0">{aside}</div>}
          </div>
          {children && <div className="mt-1.5 max-w-3xl text-sm text-ink-muted">{children}</div>}
        </div>
      )}
    </header>
  )
}

function SiteNav() {
  return (
    <nav aria-label="Main" className="flex min-h-[52px] flex-wrap items-center justify-between gap-x-6 gap-y-1 py-1.5">
      <Link
        href="/"
        className="inline-flex items-center gap-2 py-1 text-[0.95rem] font-semibold tracking-[-0.02em] text-ink no-underline"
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
