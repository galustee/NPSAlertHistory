import Link from 'next/link'

import NavLinks from '@/app/components/NavLinks'

/**
 * The black band at the top of every page: the site name and navigation,
 * then the page name set large.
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
        <div className="bg-band text-band-ink">
          <div className="mx-auto max-w-5xl px-5 sm:px-8">
            <SiteNav />
          </div>
        </div>
        <div className="mx-auto max-w-5xl px-5 pt-8 sm:px-8">
          {kicker && <div className="mb-1 text-sm text-ink-muted">{kicker}</div>}
          <h1 className="text-3xl font-bold tracking-tight">{title}</h1>
          {children && <div className="mt-2 max-w-3xl text-ink-muted">{children}</div>}
        </div>
      </header>
    )
  }
  return (
    <header className="bg-band text-band-ink">
      <div className="mx-auto max-w-5xl px-5 sm:px-8">
        <SiteNav />
        <div className="pb-7 pt-8 sm:pb-9 sm:pt-12">
          {kicker && <div className="mb-2 text-base text-band-ink/70">{kicker}</div>}
          <h1 className={`font-bold leading-[1.08] tracking-tight ${size === 'lg' ? 'text-4xl sm:text-6xl' : 'max-w-4xl text-[1.75rem] sm:text-4xl'}`}>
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
    <nav aria-label="Main" className="flex flex-col border-b border-white/20 text-sm sm:flex-row sm:items-center sm:justify-between sm:py-2">
      <Link href="/" className="py-3 font-display text-xl font-bold uppercase tracking-[0.06em] text-band-ink no-underline sm:py-1.5">
        Landlog
      </Link>
      <NavLinks />
    </nav>
  )
}
