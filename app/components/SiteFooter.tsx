import Link from 'next/link'

export default function SiteFooter() {
  return (
    <footer className="mt-20 border-t border-rule bg-paper-raised/60">
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-5 py-8 text-sm text-ink-muted sm:flex-row sm:items-baseline sm:justify-between sm:px-8">
        <div>
          <p className="font-display text-xs font-bold uppercase tracking-[0.1em] text-ink">Landlog</p>
          <p className="mt-1">
            Verbatim alert text from the{' '}
            <a href="https://www.nps.gov/subjects/developer/index.htm" rel="noopener noreferrer">
              National Park Service API
            </a>
            . Independent archive; not affiliated with NPS.
          </p>
        </div>
        <nav aria-label="Footer" className="flex flex-wrap gap-x-4 gap-y-1 shrink-0">
          <Link href="/data" className="no-underline hover:underline">
            Data &amp; methods
          </Link>
          {/* Route handler, not a Next page. */}
          {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
          <a href="/api/v1/parks" className="no-underline hover:underline">
            API
          </a>
          <a href="/feeds/changes.xml" className="no-underline hover:underline">
            RSS
          </a>
          <a href="https://github.com/galustee/NPSAlertHistory" rel="noopener noreferrer" className="no-underline hover:underline">
            Source code
          </a>
        </nav>
      </div>
    </footer>
  )
}
