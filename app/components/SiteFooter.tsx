import Link from '@/app/components/Link'

export default function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-rule">
      <div className="mx-auto flex max-w-5xl flex-col gap-2 px-5 py-6 text-xs text-ink-muted sm:flex-row sm:items-center sm:justify-between sm:px-8">
        <p>
          Data from the{' '}
          <a href="https://www.nps.gov/subjects/developer/index.htm" rel="noopener noreferrer">
            National Park Service API
          </a>
          . Independent archive, not affiliated with NPS.
        </p>
        <nav aria-label="Footer" className="flex items-center gap-x-4 shrink-0">
          <Link href="/data" className="no-underline hover:text-ink hover:underline">
            About
          </Link>
        </nav>
      </div>
    </footer>
  )
}
